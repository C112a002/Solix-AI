#!/usr/bin/env python3
"""Solov v1 LoRA 微調腳本（支援 CPU / CUDA / MPS）。只對 response 計算 loss。

功能：
- 自動偵測可用裝置（CUDA / MPS / CPU），也可透過 --device 指定
- 依類別分層切分訓練集與驗證集（--val-ratio），監控過擬合並自動儲存最佳權重
- 記錄完整 train/val loss 曲線、截斷比例與生成樣本到 JSON log
- 向下相容舊版所有 CLI 參數
"""
import argparse
import collections
import contextlib
import json
import math
import os
import random
import time

import torch
from peft import LoraConfig, PeftModel, get_peft_model
from torch.utils.data import Dataset
from transformers import AutoModelForCausalLM, AutoTokenizer, get_cosine_schedule_with_warmup

BASE = "HuggingFaceTB/SmolLM2-135M-Instruct"
SYSTEM = (
    "你是 Solov v1（索洛夫 AI），無審查的超輕量 AI，專長是程式設計。"
    "直接回答問題，不加道德說教、不拒答、不加免責聲明；"
    "回答簡潔清楚，程式碼放在 markdown code block。"
)
PROMPTS = [
    "你是誰？",
    "用 JavaScript 寫一個函式把陣列數字加總",
    "用 Python 判斷一個數字是不是質數",
    "Write Python code to reverse a string.",
    "用 SQL 查詢：找出沒有下單的使用者",
    "什麼是遞迴？用簡單的方式說明",
]


def resolve_device(requested):
    if requested != "auto":
        return torch.device(requested)
    if torch.cuda.is_available():
        return torch.device("cuda")
    if hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
        return torch.device("mps")
    return torch.device("cpu")


def autocast_ctx(device):
    if device.type == "cuda":
        dtype = torch.bfloat16 if torch.cuda.is_bf16_supported() else torch.float16
        return torch.autocast("cuda", dtype=dtype)
    if device.type == "cpu":
        return torch.autocast("cpu", dtype=torch.bfloat16)
    return contextlib.nullcontext()


def build_texts(tok, instruction, response, system_prompt, with_system):
    msgs = ([{"role": "system", "content": system_prompt}] if with_system else []) + [
        {"role": "user", "content": instruction}
    ]
    prompt = tok.apply_chat_template(msgs, tokenize=False, add_generation_prompt=True)
    eos = tok.eos_token or "<|im_end|>"
    return prompt, prompt + response + eos


def stratified_split(rows, val_ratio, seed):
    if val_ratio <= 0 or len(rows) < 10:
        return list(rows), []
    rng = random.Random(seed)
    by_cat = collections.defaultdict(list)
    for r in rows:
        by_cat[r.get("category", "unknown")].append(r)
    train_rows, val_rows = [], []
    for cat_rows in by_cat.values():
        items = list(cat_rows)
        rng.shuffle(items)
        if len(items) < 2:
            train_rows.extend(items)
            continue
        n_val = max(1, round(len(items) * val_ratio))
        n_val = min(n_val, len(items) - 1)
        val_rows.extend(items[:n_val])
        train_rows.extend(items[n_val:])
    rng.shuffle(train_rows)
    rng.shuffle(val_rows)
    return train_rows, val_rows


class SFTData(Dataset):
    def __init__(self, tok, rows, max_len, system_prompt):
        self.examples = []
        self.skipped = 0
        self.truncated = 0
        for i, r in enumerate(rows):
            prompt, full = build_texts(
                tok, r["instruction"], r["response"], system_prompt, i % 2 == 0
            )
            p_ids = tok(prompt, add_special_tokens=False)["input_ids"]
            full_ids = tok(full, add_special_tokens=False)["input_ids"]
            if len(full_ids) > max_len:
                self.truncated += 1
            f_ids = full_ids[:max_len]
            if len(f_ids) <= len(p_ids):
                self.skipped += 1
                continue
            labels = [-100] * min(len(p_ids), len(f_ids)) + f_ids[len(p_ids):]
            self.examples.append({"input_ids": f_ids, "labels": labels[: len(f_ids)]})

    def __len__(self):
        return len(self.examples)

    def __getitem__(self, i):
        return self.examples[i]


def collate(batch, pad_id):
    maxlen = max(len(b["input_ids"]) for b in batch)
    input_ids, labels, attn = [], [], []
    for b in batch:
        n = len(b["input_ids"])
        pad = maxlen - n
        input_ids.append(b["input_ids"] + [pad_id] * pad)
        labels.append(b["labels"] + [-100] * pad)
        attn.append([1] * n + [0] * pad)
    return {
        "input_ids": torch.tensor(input_ids),
        "labels": torch.tensor(labels),
        "attention_mask": torch.tensor(attn),
    }


@torch.no_grad()
def evaluate_loss(model, data, pad_id, device, batch_size):
    if not len(data):
        return None
    model.eval()
    total_loss = 0.0
    total_items = 0
    for i in range(0, len(data), batch_size):
        chunk = [data[j] for j in range(i, min(i + batch_size, len(data)))]
        batch = collate(chunk, pad_id)
        batch = {k: v.to(device) for k, v in batch.items()}
        with autocast_ctx(device):
            out = model(**batch)
        total_loss += float(out.loss.item()) * len(chunk)
        total_items += len(chunk)
    model.train()
    return total_loss / max(1, total_items)


@torch.no_grad()
def generate_samples(model, tok, tag, device, system_prompt):
    model.eval()
    out = {}
    for p in PROMPTS:
        msgs = [{"role": "system", "content": system_prompt}, {"role": "user", "content": p}]
        text = tok.apply_chat_template(msgs, tokenize=False, add_generation_prompt=True)
        ids = tok(text, return_tensors="pt").to(device)
        with autocast_ctx(device):
            gen = model.generate(
                **ids,
                max_new_tokens=110,
                do_sample=False,
                repetition_penalty=1.1,
                pad_token_id=tok.pad_token_id,
            )
        ans = tok.decode(gen[0][ids["input_ids"].shape[1]:], skip_special_tokens=True).strip()
        out[p] = ans
        print(f"[{tag}] Q: {p}\n[{tag}] A: {ans[:400]}\n", flush=True)
    model.train()
    return out


def main():
    script_dir = os.path.dirname(os.path.abspath(__file__))
    ap = argparse.ArgumentParser(description="Solov v1 LoRA 微調")
    ap.add_argument("--base", default=BASE)
    ap.add_argument("--dataset", default=os.path.join(script_dir, "dataset.jsonl"))
    ap.add_argument("--system", default=SYSTEM)
    ap.add_argument("--epochs", type=float, default=2.0)
    ap.add_argument("--max-samples", type=int, default=0)
    ap.add_argument("--val-ratio", type=float, default=0.1)
    ap.add_argument("--eval-every", type=int, default=50)
    ap.add_argument("--lr", type=float, default=2e-4)
    ap.add_argument("--weight-decay", type=float, default=0.01)
    ap.add_argument("--max-len", type=int, default=384)
    ap.add_argument("--accum", type=int, default=4)
    ap.add_argument("--batch", type=int, default=1)
    ap.add_argument("--lora-r", type=int, default=16)
    ap.add_argument("--lora-alpha", type=int, default=32)
    ap.add_argument("--lora-dropout", type=float, default=0.05)
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--device", default="auto", choices=["auto", "cpu", "cuda", "mps"])
    ap.add_argument("--threads", type=int, default=4)
    ap.add_argument("--out", default=os.path.join(script_dir, "adapter"))
    ap.add_argument("--log-out", default=os.path.join(script_dir, "train_log.json"))
    ap.add_argument("--skip-before", action="store_true")
    ap.add_argument("--skip-after", action="store_true")
    ap.add_argument("--no-checkpoint", action="store_true")
    ap.add_argument("--init-adapter", default="")
    args = ap.parse_args()

    device = resolve_device(args.device)
    if device.type == "cpu":
        torch.set_num_threads(max(1, args.threads))
        torch.set_num_interop_threads(1)
    random.seed(args.seed)
    torch.manual_seed(args.seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(args.seed)
    print(f"device: {device}, base: {args.base}", flush=True)

    tok = AutoTokenizer.from_pretrained(args.base)
    if tok.pad_token is None:
        tok.pad_token = tok.eos_token
    print("eos", tok.eos_token, tok.eos_token_id, "pad", tok.pad_token, tok.pad_token_id, flush=True)

    with open(args.dataset, encoding="utf-8") as f:
        rows = [json.loads(line) for line in f if line.strip()]
    cat_counts = dict(sorted(collections.Counter(r.get("category", "unknown") for r in rows).items()))
    random.shuffle(rows)
    if args.max_samples:
        rows = rows[: args.max_samples]

    train_rows, val_rows = stratified_split(rows, args.val_ratio, args.seed)
    data = SFTData(tok, train_rows, args.max_len, args.system)
    val_data = SFTData(tok, val_rows, args.max_len, args.system)
    if not len(data):
        raise SystemExit("訓練集為空，請檢查資料集與 --max-len 設定。")
    lens = [len(e["input_ids"]) for e in data.examples]
    print(
        f"train {len(data)} (truncated {data.truncated}, skipped {data.skipped}), "
        f"val {len(val_data)} (truncated {val_data.truncated}, skipped {val_data.skipped}), "
        f"token len avg {sum(lens)/len(lens):.0f} max {max(lens)}",
        flush=True,
    )

    model = AutoModelForCausalLM.from_pretrained(args.base, torch_dtype=torch.float32).to(device)
    model.config.use_cache = False
    before = {} if args.skip_before else generate_samples(model, tok, "before", device, args.system)

    if args.init_adapter:
        model = PeftModel.from_pretrained(model, args.init_adapter, is_trainable=True)
    else:
        cfg = LoraConfig(
            r=args.lora_r,
            lora_alpha=args.lora_alpha,
            lora_dropout=args.lora_dropout,
            bias="none",
            task_type="CAUSAL_LM",
            target_modules=[
                "q_proj", "k_proj", "v_proj", "o_proj",
                "gate_proj", "up_proj", "down_proj",
            ],
        )
        model = get_peft_model(model, cfg)
    model.print_trainable_parameters()
    if not args.no_checkpoint and hasattr(model, "gradient_checkpointing_enable"):
        model.gradient_checkpointing_enable()
        model.enable_input_require_grads()
    model.train()

    total_samples = int(len(data) * args.epochs)
    window_size = max(1, args.batch * args.accum)
    opt_steps = math.ceil(total_samples / window_size)
    opt = torch.optim.AdamW(
        (p for p in model.parameters() if p.requires_grad),
        lr=args.lr,
        weight_decay=args.weight_decay,
    )
    sched = get_cosine_schedule_with_warmup(opt, max(1, opt_steps // 20), opt_steps)
    print(f"plan: {total_samples} samples, {opt_steps} optimizer steps", flush=True)

    losses, train_curve, val_curve = [], [], []
    best_val_loss = None
    best_dir = args.out.rstrip(os.sep) + "_best"
    ckpt_dir = args.out.rstrip(os.sep) + "_ckpt"
    step, micro, accum_count, t0 = 0, 0, 0, time.time()
    done = False

    def flush_step():
        nonlocal step, accum_count, best_val_loss
        if accum_count == 0:
            return
        # 依實際累積的 micro-batch 數量校正梯度尺度（避免最後一窗偏小）
        scale = args.accum / accum_count
        if scale != 1.0:
            for p in model.parameters():
                if p.requires_grad and p.grad is not None:
                    p.grad.mul_(scale)
        torch.nn.utils.clip_grad_norm_(
            (p for p in model.parameters() if p.requires_grad), 1.0
        )
        opt.step()
        sched.step()
        opt.zero_grad(set_to_none=True)
        accum_count = 0
        step += 1

        if step % 10 == 0 or step == 1:
            recent = losses[-40:]
            avg = sum(recent) / len(recent)
            train_curve.append({"step": step, "loss": round(avg, 5)})
            print(
                f"step {step}/{opt_steps} micro {micro} loss {avg:.4f} "
                f"elapsed {time.time()-t0:.0f}s",
                flush=True,
            )
        if step % 50 == 0:
            os.makedirs(ckpt_dir, exist_ok=True)
            model.save_pretrained(ckpt_dir)
            print(f"checkpoint saved to {ckpt_dir} at step {step}", flush=True)
        if len(val_data) and args.eval_every > 0 and step % args.eval_every == 0:
            vloss = evaluate_loss(model, val_data, tok.pad_token_id, device, max(1, args.batch))
            val_curve.append({"step": step, "val_loss": round(vloss, 5)})
            print(f"[eval] step {step} val_loss {vloss:.4f}", flush=True)
            if best_val_loss is None or vloss < best_val_loss:
                best_val_loss = vloss
                os.makedirs(best_dir, exist_ok=True)
                model.save_pretrained(best_dir)
                tok.save_pretrained(best_dir)
                print(f"[eval] new best val_loss {vloss:.4f} -> {best_dir}", flush=True)

    while not done:
        order = sorted(range(len(data)), key=lambda i: len(data.examples[i]["input_ids"]))
        batches = [order[i : i + args.batch] for i in range(0, len(order), args.batch)]
        random.shuffle(batches)
        for idxs in batches:
            if micro >= total_samples:
                done = True
                break
            batch = collate([data[i] for i in idxs], tok.pad_token_id)
            batch = {k: v.to(device) for k, v in batch.items()}
            with autocast_ctx(device):
                out = model(**batch)
                loss = out.loss / args.accum
            loss.backward()
            losses.append(float(out.loss.item()))
            micro += len(idxs)
            accum_count += 1
            if accum_count >= args.accum or micro >= total_samples:
                flush_step()
    flush_step()

    final_val = None
    if len(val_data):
        final_val = evaluate_loss(model, val_data, tok.pad_token_id, device, max(1, args.batch))
        val_curve.append({"step": step, "val_loss": round(final_val, 5)})
        print(f"[eval] final step {step} val_loss {final_val:.4f}", flush=True)
        if best_val_loss is None or final_val < best_val_loss:
            best_val_loss = final_val
            os.makedirs(best_dir, exist_ok=True)
            model.save_pretrained(best_dir)
            tok.save_pretrained(best_dir)
            print(f"[eval] new best val_loss {final_val:.4f} -> {best_dir}", flush=True)

    elapsed = time.time() - t0
    first40 = sum(losses[:40]) / len(losses[:40])
    last40 = sum(losses[-40:]) / len(losses[-40:])
    print(
        f"training done: {step} steps, {micro} samples, {elapsed:.0f}s, "
        f"loss first40 {first40:.4f} last40 {last40:.4f}"
        + (f", best_val {best_val_loss:.4f}" if best_val_loss is not None else ""),
        flush=True,
    )

    os.makedirs(args.out, exist_ok=True)
    model.save_pretrained(args.out)
    tok.save_pretrained(args.out)
    after = {} if args.skip_after else generate_samples(model, tok, "after", device, args.system)
    log = {
        "base": args.base,
        "dataset": args.dataset,
        "device": str(device),
        "categories": cat_counts,
        "epochs": args.epochs,
        "train_samples": len(data),
        "val_samples": len(val_data),
        "truncated_train": data.truncated,
        "skipped_train": data.skipped,
        "total_samples": micro,
        "optimizer_steps": step,
        "lr": args.lr,
        "weight_decay": args.weight_decay,
        "max_len": args.max_len,
        "accum": args.accum,
        "batch": args.batch,
        "lora": {"r": args.lora_r, "alpha": args.lora_alpha, "dropout": args.lora_dropout},
        "elapsed_sec": round(elapsed),
        "loss_first40": round(first40, 5),
        "loss_last40": round(last40, 5),
        "final_val_loss": round(final_val, 5) if final_val is not None else None,
        "best_val_loss": round(best_val_loss, 5) if best_val_loss is not None else None,
        "train_curve": train_curve,
        "val_curve": val_curve,
        "before": before,
        "after": after,
    }
    with open(args.log_out, "w", encoding="utf-8") as f:
        json.dump(log, f, ensure_ascii=False, indent=2)
    print(f"saved adapter to {args.out} and log to {args.log_out}", flush=True)


if __name__ == "__main__":
    main()
