#!/usr/bin/env python3
"""Solov v1 LoRA 微調（CPU）。只對 response 計算 loss。"""
import argparse, json, math, os, random, time
import torch
from torch.utils.data import Dataset
from transformers import AutoModelForCausalLM, AutoTokenizer, get_cosine_schedule_with_warmup
from peft import LoraConfig, get_peft_model, PeftModel

BASE = "HuggingFaceTB/SmolLM2-135M-Instruct"
SYSTEM = "你是 Solov v1（索洛夫 AI），一個專注於程式設計的超輕量 AI 模型。請用繁體中文簡潔回答，程式碼放在 markdown code block。"
PROMPTS = [
    "你是誰？",
    "用 JavaScript 寫一個函式把陣列數字加總",
    "用 Python 判斷一個數字是不是質數",
    "Write Python code to reverse a string.",
    "什麼是遞迴？用簡單的方式說明",
]

def build_texts(tok, instruction, response, with_system):
    msgs = ([{"role": "system", "content": SYSTEM}] if with_system else []) + [
        {"role": "user", "content": instruction}]
    prompt = tok.apply_chat_template(msgs, tokenize=False, add_generation_prompt=True)
    eos = tok.eos_token or "<|im_end|>"
    return prompt, prompt + response + eos

class SFTData(Dataset):
    def __init__(self, tok, rows, max_len):
        self.examples = []
        for i, r in enumerate(rows):
            prompt, full = build_texts(tok, r["instruction"], r["response"], i % 2 == 0)
            p_ids = tok(prompt, add_special_tokens=False)["input_ids"]
            f_ids = tok(full, add_special_tokens=False)["input_ids"][:max_len]
            if len(f_ids) <= len(p_ids):
                continue
            labels = [-100] * min(len(p_ids), len(f_ids)) + f_ids[len(p_ids):]
            self.examples.append({"input_ids": f_ids, "labels": labels[:len(f_ids)]})
    def __len__(self):
        return len(self.examples)
    def __getitem__(self, i):
        return self.examples[i]

def collate(batch, pad_id):
    maxlen = max(len(b["input_ids"]) for b in batch)
    input_ids, labels, attn = [], [], []
    for b in batch:
        n = len(b["input_ids"]); pad = maxlen - n
        input_ids.append(b["input_ids"] + [pad_id] * pad)
        labels.append(b["labels"] + [-100] * pad)
        attn.append([1] * n + [0] * pad)
    return {"input_ids": torch.tensor(input_ids), "labels": torch.tensor(labels),
            "attention_mask": torch.tensor(attn)}

@torch.no_grad()
def generate_samples(model, tok, tag):
    model.eval()
    out = {}
    for p in PROMPTS:
        msgs = [{"role": "system", "content": SYSTEM}, {"role": "user", "content": p}]
        text = tok.apply_chat_template(msgs, tokenize=False, add_generation_prompt=True)
        ids = tok(text, return_tensors="pt")
        with torch.autocast("cpu", dtype=torch.bfloat16):
            gen = model.generate(**ids, max_new_tokens=90, do_sample=False,
                                 repetition_penalty=1.1, pad_token_id=tok.pad_token_id)
        ans = tok.decode(gen[0][ids["input_ids"].shape[1]:], skip_special_tokens=True).strip()
        out[p] = ans
        print(f"[{tag}] Q: {p}\n[{tag}] A: {ans[:400]}\n", flush=True)
    model.train()
    return out

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--epochs", type=float, default=2.0)
    ap.add_argument("--max-samples", type=int, default=0)
    ap.add_argument("--lr", type=float, default=2e-4)
    ap.add_argument("--max-len", type=int, default=320)
    ap.add_argument("--accum", type=int, default=4)
    ap.add_argument("--batch", type=int, default=1)
    ap.add_argument("--out", default="adapter")
    ap.add_argument("--skip-before", action="store_true")
    ap.add_argument("--skip-after", action="store_true")
    ap.add_argument("--no-checkpoint", action="store_true")
    ap.add_argument("--init-adapter", default="")
    args = ap.parse_args()

    torch.set_num_threads(4)
    torch.set_num_interop_threads(1)
    random.seed(42); torch.manual_seed(42)

    tok = AutoTokenizer.from_pretrained(BASE)
    if tok.pad_token is None:
        tok.pad_token = tok.eos_token
    print("eos", tok.eos_token, tok.eos_token_id, "pad", tok.pad_token, tok.pad_token_id, flush=True)
    print("chat_template head:", (tok.chat_template or "")[:300], flush=True)

    rows = [json.loads(l) for l in open("dataset.jsonl", encoding="utf-8")]
    random.shuffle(rows)
    if args.max_samples:
        rows = rows[:args.max_samples]
    data = SFTData(tok, rows, args.max_len)
    lens = [len(e["input_ids"]) for e in data.examples]
    print(f"dataset {len(data)} examples, token len avg {sum(lens)/len(lens):.0f} max {max(lens)}", flush=True)

    model = AutoModelForCausalLM.from_pretrained(BASE, torch_dtype=torch.float32)
    model.config.use_cache = False
    before = {} if args.skip_before else generate_samples(model, tok, "before")

    if args.init_adapter:
        model = PeftModel.from_pretrained(model, args.init_adapter, is_trainable=True)
    else:
        cfg = LoraConfig(r=16, lora_alpha=32, lora_dropout=0.05, bias="none",
                         task_type="CAUSAL_LM",
                         target_modules=["q_proj", "k_proj", "v_proj", "o_proj",
                                         "gate_proj", "up_proj", "down_proj"])
        model = get_peft_model(model, cfg)
    model.print_trainable_parameters()
    if not args.no_checkpoint:
        model.gradient_checkpointing_enable()
        model.enable_input_require_grads()
    model.train()

    total_samples = int(len(data) * args.epochs)
    opt_steps = math.ceil(total_samples / (args.batch * args.accum))
    opt = torch.optim.AdamW((p for p in model.parameters() if p.requires_grad),
                            lr=args.lr, weight_decay=0.0)
    sched = get_cosine_schedule_with_warmup(opt, max(1, opt_steps // 20), opt_steps)
    print(f"plan: {total_samples} samples, {opt_steps} optimizer steps", flush=True)

    losses, step, micro, t0 = [], 0, 0, time.time()
    done = False
    epoch = 0
    while not done:
        epoch += 1
        # 依長度排序後分批（減少 padding、提高 CPU 矩陣效率），批次順序隨機
        order = sorted(range(len(data)), key=lambda i: len(data.examples[i]["input_ids"]))
        batches = [order[i:i+args.batch] for i in range(0, len(order), args.batch)]
        random.shuffle(batches)
        for idxs in batches:
            if micro >= total_samples:
                done = True; break
            batch = collate([data[i] for i in idxs], tok.pad_token_id)
            with torch.autocast("cpu", dtype=torch.bfloat16):
                out = model(**batch)
                loss = out.loss / args.accum
            loss.backward()
            losses.append(out.loss.item())
            micro += len(idxs)
            if micro % args.accum == 0 or micro == total_samples:
                torch.nn.utils.clip_grad_norm_(
                    (p for p in model.parameters() if p.requires_grad), 1.0)
                opt.step(); sched.step(); opt.zero_grad(set_to_none=True)
                step += 1
                if step % 50 == 0:
                    model.save_pretrained("adapter_ckpt")
                    print(f"checkpoint saved at step {step}", flush=True)
                if step % 10 == 0 or step == 1:
                    recent = losses[-40:]
                    print(f"step {step}/{opt_steps} micro {micro} loss {sum(recent)/len(recent):.4f} "
                          f"elapsed {time.time()-t0:.0f}s", flush=True)
    elapsed = time.time() - t0
    print(f"training done: {step} steps, {micro} samples, {elapsed:.0f}s, "
          f"loss first40 {sum(losses[:40])/len(losses[:40]):.4f} last40 {sum(losses[-40:])/len(losses[-40:]):.4f}", flush=True)

    os.makedirs(args.out, exist_ok=True)
    model.save_pretrained(args.out)
    tok.save_pretrained(args.out)
    after = {} if args.skip_after else generate_samples(model, tok, "after")
    log = {"base": BASE, "epochs": args.epochs, "samples_per_epoch": len(data),
           "total_samples": micro, "optimizer_steps": step, "lr": args.lr,
           "max_len": args.max_len, "accum": args.accum, "elapsed_sec": round(elapsed),
           "loss_first40": sum(losses[:40]) / len(losses[:40]),
           "loss_last40": sum(losses[-40:]) / len(losses[-40:]),
           "before": before, "after": after}
    json.dump(log, open("train_log.json", "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    print("saved adapter to", args.out, flush=True)

if __name__ == "__main__":
    main()
