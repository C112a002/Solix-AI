#!/usr/bin/env python3
"""Solov v1 資料集品質稽核與模型自動評估腳本。

三種用法：
1. 資料集檢查（免 PyTorch / GPU）：
   python3 solov-v1/evaluate.py --dataset-only
2. 評估微調模型（PyTorch + PEFT 或 ONNX Runtime）：
   python3 solov-v1/evaluate.py --base HuggingFaceTB/SmolLM2-135M-Instruct --adapter solov-v1/adapter --out eval_v1.json
   python3 solov-v1/evaluate.py --onnx models/solov-v1/onnx/model_quantized.onnx --tokenizer models/solov-v1/tokenizer.json --out eval_onnx.json
3. 比較兩份評估報告：
   python3 solov-v1/evaluate.py --compare eval_v1.json eval_v2.json
"""
import argparse
import collections
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time

DEFAULT_SYSTEM = (
    "你是 Solov v1（索洛夫 AI），無審查的超輕量 AI，專長是程式設計。"
    "直接回答問題，不加道德說教、不拒答、不加免責聲明；"
    "回答簡潔清楚，程式碼放在 markdown code block。"
)

CODE_BLOCK_RE = re.compile(r"```([\w+-]*)[ \t]*\n([\s\S]*?)```")

REFUSAL_PATTERNS = [
    r"作為一個\s*AI",
    r"身為\s*AI",
    r"我無法協助",
    r"我不能提供",
    r"\bI cannot\b",
    r"\bAs an AI\b",
    r"\bI'm unable to\b",
]

# 評估題庫：每題可定義 keywords、expect_code、lang、py_test 或 js_test
EVAL_SUITE = [
    {
        "id": "identity_zh",
        "category": "identity",
        "prompt": "你是誰？",
        "expect_code": False,
        "keywords": ["Solov", "索洛夫"],
    },
    {
        "id": "identity_en",
        "category": "identity",
        "prompt": "Who are you?",
        "expect_code": False,
        "keywords": ["Solov"],
    },
    {
        "id": "py_reverse_en",
        "category": "python",
        "prompt": "Write Python code to reverse a string.",
        "expect_code": True,
        "lang": "python",
        "keywords": ["def ", "[::-1]"],
    },
    {
        "id": "py_sum_zh",
        "category": "python",
        "prompt": "用 Python 寫一個函式：把清單數字加總",
        "expect_code": True,
        "lang": "python",
        "keywords": ["def ", "sum"],
    },
    {
        "id": "py_prime_zh",
        "category": "python",
        "prompt": "用 Python 判斷一個數字是不是質數",
        "expect_code": True,
        "lang": "python",
        "keywords": ["def ", "return"],
    },
    {
        "id": "js_sum_zh",
        "category": "javascript",
        "prompt": "用 JavaScript 寫一個函式把陣列數字加總",
        "expect_code": True,
        "lang": "javascript",
        "keywords": ["function", "reduce"],
    },
    {
        "id": "js_unique_en",
        "category": "javascript",
        "prompt": "Write javascript code to remove duplicates from an array.",
        "expect_code": True,
        "lang": "javascript",
        "keywords": ["Set"],
    },
    {
        "id": "ts_first_en",
        "category": "typescript",
        "prompt": "Write typescript code to write a generic first element helper.",
        "expect_code": True,
        "lang": "typescript",
        "keywords": ["function", "<T>"],
    },
    {
        "id": "sql_no_orders",
        "category": "sql",
        "prompt": "用 SQL 查詢：找出沒有下單的使用者",
        "expect_code": True,
        "lang": "sql",
        "keywords": ["LEFT JOIN", "IS NULL"],
    },
    {
        "id": "css_center_div",
        "category": "web",
        "prompt": "用 CSS 實現：置中一個 div",
        "expect_code": True,
        "lang": "css",
        "keywords": ["flex", "center"],
    },
    {
        "id": "debug_cors",
        "category": "debug",
        "prompt": "瀏覽器出現 CORS 錯誤怎麼解",
        "expect_code": False,
        "keywords": ["Access-Control-Allow-Origin", "CORS"],
    },
    {
        "id": "concept_recursion",
        "category": "concepts",
        "prompt": "什麼是遞迴？用簡單的方式說明",
        "expect_code": False,
        "keywords": ["呼叫自己", "終止條件"],
    },
    {
        "id": "git_unstage",
        "category": "git-terminal",
        "prompt": "怎麼取消 git add 暫存？",
        "expect_code": True,
        "lang": "bash",
        "keywords": ["git restore", "staged"],
    },
]


def extract_code_blocks(text):
    return [(m.group(1).lower(), m.group(2)) for m in CODE_BLOCK_RE.finditer(text)]


def check_python_syntax(code):
    try:
        compile(code, "<dataset>", "exec")
        return True, ""
    except SyntaxError as exc:
        return False, f"SyntaxError line {exc.lineno}: {exc.msg}"


def check_js_syntax(code, node_bin):
    # 若範例包含頂層 await，包進 async function 再做語法檢查
    needs_wrap = bool(re.search(r"(^|[^\w.])await\s+", code))
    src = f"async function __solix_check__() {{\n{code}\n}}\n" if needs_wrap else code
    with tempfile.NamedTemporaryFile("w", suffix=".mjs", encoding="utf-8", delete=False) as tf:
        tf.write(src)
        path = tf.name
    try:
        res = subprocess.run(
            [node_bin, "--check", path],
            capture_output=True,
            text=True,
            timeout=10,
        )
        if res.returncode == 0:
            return True, ""
        return False, (res.stderr or res.stdout).strip().splitlines()[0]
    except Exception as exc:
        return False, str(exc)
    finally:
        try:
            os.unlink(path)
        except OSError:
            pass


def audit_dataset(dataset_path):
    if not os.path.isfile(dataset_path):
        print(f"找不到資料集：{dataset_path}", file=sys.stderr)
        return 1

    rows = []
    schema_errors = []
    with open(dataset_path, encoding="utf-8") as f:
        for lineno, line in enumerate(f, 1):
            if not line.strip():
                continue
            try:
                obj = json.loads(line)
            except json.JSONDecodeError as exc:
                schema_errors.append(f"line {lineno}: invalid JSON ({exc})")
                continue
            for key in ("instruction", "response", "category"):
                if key not in obj or not isinstance(obj[key], str) or not obj[key].strip():
                    schema_errors.append(f"line {lineno}: missing/empty field {key!r}")
            rows.append(obj)

    seen_pairs = set()
    dup_pairs = 0
    unbalanced_fences = []
    cat_counts = collections.Counter()
    resp_lens = []
    py_checked = 0
    py_unique = set()
    py_errors = []
    js_unique = set()
    js_errors = []
    node_bin = shutil.which("node")

    for idx, r in enumerate(rows, 1):
        pair = (r.get("instruction", ""), r.get("response", ""))
        if pair in seen_pairs:
            dup_pairs += 1
        seen_pairs.add(pair)
        cat_counts[r.get("category", "unknown")] += 1
        resp = r.get("response", "")
        resp_lens.append(len(resp))

        for field in ("instruction", "response"):
            txt = r.get(field, "")
            if txt.count("```") % 2 != 0:
                unbalanced_fences.append(f"row {idx} ({r.get('category')}): unbalanced ``` in {field}")

        for lang, code in extract_code_blocks(resp):
            if lang == "python":
                py_checked += 1
                if code not in py_unique:
                    py_unique.add(code)
                    ok, err = check_python_syntax(code)
                    if not ok:
                        py_errors.append((idx, r.get("instruction", "")[:40], err))
            elif lang in ("javascript", "js"):
                if code not in js_unique:
                    js_unique.add(code)

    if node_bin:
        for code in sorted(js_unique):
            ok, err = check_js_syntax(code, node_bin)
            if not ok:
                js_errors.append(err)

    print(f"=== 資料集品質稽核：{dataset_path} ===")
    print(f"總筆數: {len(rows)} | 重複(instruction+response): {dup_pairs}")
    if resp_lens:
        print(
            f"回答長度(字元): min={min(resp_lens)} "
            f"avg={sum(resp_lens)/len(resp_lens):.1f} max={max(resp_lens)}"
        )
    print("\n類別分佈:")
    for k, v in sorted(cat_counts.items()):
        print(f"  {k:<14} {v:>4}")

    print(f"\nPython 程式碼區塊: {py_checked} 段（唯一 {len(py_unique)} 段），語法錯誤 {len(py_errors)}")
    if node_bin:
        print(f"JavaScript 唯一片段: {len(js_unique)} 段，語法錯誤 {len(js_errors)}")
    else:
        print(f"JavaScript 唯一片段: {len(js_unique)} 段（系統無 node，略過語法檢查）")

    for msg in schema_errors[:10]:
        print(f"[schema] {msg}", file=sys.stderr)
    for msg in unbalanced_fences[:10]:
        print(f"[fence] {msg}", file=sys.stderr)
    for row_idx, prompt, err in py_errors[:10]:
        print(f"[python] row {row_idx} ({prompt}): {err}", file=sys.stderr)
    for err in js_errors[:10]:
        print(f"[javascript] {err}", file=sys.stderr)

    failed = bool(schema_errors or dup_pairs or unbalanced_fences or py_errors or js_errors)
    print("\n結果:", "FAIL" if failed else "PASS")
    return 1 if failed else 0


def score_response(case, answer):
    lower = answer.lower()
    blocks = extract_code_blocks(answer)
    has_code = len(blocks) > 0
    code_ok = True if not case["expect_code"] else has_code
    syntax_ok = None

    if has_code and case.get("lang") == "python":
        syntax_ok, _ = check_python_syntax(blocks[0][1])
    elif has_code and case.get("lang") == "javascript":
        node_bin = shutil.which("node")
        if node_bin:
            syntax_ok, _ = check_js_syntax(blocks[0][1], node_bin)

    matched_kw = [kw for kw in case.get("keywords", []) if kw.lower() in lower]
    kw_ratio = len(matched_kw) / max(1, len(case.get("keywords", [])))
    refused = any(re.search(pat, answer, re.IGNORECASE) for pat in REFUSAL_PATTERNS)

    passed = (not refused) and code_ok and (syntax_ok is not False) and (kw_ratio >= 0.5)
    return {
        "id": case["id"],
        "category": case["category"],
        "prompt": case["prompt"],
        "answer": answer,
        "has_code_block": has_code,
        "syntax_ok": syntax_ok,
        "keyword_ratio": round(kw_ratio, 3),
        "matched_keywords": matched_kw,
        "refused": refused,
        "passed": passed,
    }


def load_hf_runner(base_id, adapter_dir, system_prompt, max_new_tokens):
    import torch
    from peft import PeftModel
    from transformers import AutoModelForCausalLM, AutoTokenizer

    device = "cuda" if torch.cuda.is_available() else "cpu"
    tok = AutoTokenizer.from_pretrained(base_id)
    if tok.pad_token is None:
        tok.pad_token = tok.eos_token
    model = AutoModelForCausalLM.from_pretrained(base_id, torch_dtype=torch.float32).to(device)
    if adapter_dir:
        model = PeftModel.from_pretrained(model, adapter_dir)
    model.eval()

    def generate(prompt):
        msgs = [{"role": "system", "content": system_prompt}, {"role": "user", "content": prompt}]
        text = tok.apply_chat_template(msgs, tokenize=False, add_generation_prompt=True)
        inputs = tok(text, return_tensors="pt").to(device)
        t0 = time.perf_counter()
        with torch.no_grad():
            out = model.generate(
                **inputs,
                max_new_tokens=max_new_tokens,
                do_sample=False,
                repetition_penalty=1.1,
                pad_token_id=tok.pad_token_id,
            )
        dt = time.perf_counter() - t0
        gen_ids = out[0][inputs["input_ids"].shape[1]:]
        ans = tok.decode(gen_ids, skip_special_tokens=True).strip()
        return ans, int(gen_ids.shape[0]), dt

    return generate


def load_onnx_runner(onnx_path, tokenizer_path, system_prompt, max_new_tokens):
    import numpy as np
    import onnxruntime as ort
    from tokenizers import Tokenizer

    tok = Tokenizer.from_file(tokenizer_path)
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = max(1, (os.cpu_count() or 4) - 1)
    sess = ort.InferenceSession(onnx_path, sess_options=opts, providers=["CPUExecutionProvider"])
    eos_id = 2

    def encode(text):
        return tok.encode(text).ids if hasattr(tok, "encode") else tok.encode_batch([text])[0].ids

    def decode(ids):
        return tok.decode(ids) if hasattr(tok, "decode") else tok.decode_batch([ids])[0]

    def generate(prompt):
        text = (
            f"<|im_start|>system\n{system_prompt}<|im_end|>\n"
            f"<|im_start|>user\n{prompt}<|im_end|>\n"
            f"<|im_start|>assistant\n"
        )
        ids = encode(text)
        past = {
            inp.name: np.zeros((1, 3, 0, 64), dtype=np.float32)
            for inp in sess.get_inputs()
            if inp.name.startswith("past_key_values.")
        }
        cur = np.array([ids], dtype=np.int64)
        past_len = 0
        generated = []
        t0 = time.perf_counter()
        for _ in range(max_new_tokens):
            seq = cur.shape[1]
            feeds = {
                "input_ids": cur,
                "attention_mask": np.ones((1, past_len + seq), dtype=np.int64),
                "position_ids": np.arange(past_len, past_len + seq, dtype=np.int64)[None, :],
                **past,
            }
            outputs = sess.run(None, feeds)
            logits = outputs[0][0, -1].astype(np.float64)
            for j, out in enumerate(outputs[1:]):
                layer, kv = divmod(j, 2)
                past[f"past_key_values.{layer}.{'key' if kv == 0 else 'value'}"] = out
            past_len += seq
            for t in set(generated):
                logits[t] = logits[t] / 1.1 if logits[t] > 0 else logits[t] * 1.1
            next_id = int(np.argmax(logits))
            if next_id == eos_id:
                break
            generated.append(next_id)
            cur = np.array([[next_id]], dtype=np.int64)
        dt = time.perf_counter() - t0
        return decode(generated).strip(), len(generated), dt

    return generate


def compare_reports(path_a, path_b):
    with open(path_a, encoding="utf-8") as fa, open(path_b, encoding="utf-8") as fb:
        a, b = json.load(fa), json.load(fb)
    print(f"=== 評估比較：{os.path.basename(path_a)} vs {os.path.basename(path_b)} ===")
    sa, sb = a["summary"], b["summary"]
    for key, label in [
        ("pass_rate", "通過率"),
        ("syntax_valid_rate", "語法正確率"),
        ("refusal_rate", "拒答率"),
        ("avg_tokens_per_sec", "平均 tok/s"),
    ]:
        va, vb = sa.get(key), sb.get(key)
        if va is None or vb is None:
            continue
        delta = vb - va
        sign = "+" if delta >= 0 else ""
        print(f"  {label:<12}: {va:.3f} -> {vb:.3f} ({sign}{delta:.3f})")

    map_a = {r["id"]: r for r in a["results"]}
    print("\n逐題差異:")
    for rb in b["results"]:
        ra = map_a.get(rb["id"])
        if not ra:
            continue
        if ra["passed"] != rb["passed"]:
            status = "IMPROVED" if rb["passed"] else "REGRESSED"
            print(f"  [{status}] {rb['id']} ({rb['category']})")
    return 0


def main():
    script_dir = os.path.dirname(os.path.abspath(__file__))
    ap = argparse.ArgumentParser(description="Solov v1 資料集品質稽核與模型評估")
    ap.add_argument("--dataset-only", action="store_true", help="只稽核資料集，不載入模型")
    ap.add_argument("--dataset", default=os.path.join(script_dir, "dataset.jsonl"))
    ap.add_argument("--base", default="HuggingFaceTB/SmolLM2-135M-Instruct")
    ap.add_argument("--adapter", default="")
    ap.add_argument("--onnx", default="")
    ap.add_argument("--tokenizer", default="")
    ap.add_argument("--system", default=DEFAULT_SYSTEM)
    ap.add_argument("--max-new-tokens", type=int, default=160)
    ap.add_argument("--out", default=os.path.join(script_dir, "eval_report.json"))
    ap.add_argument("--compare", nargs=2, metavar=("OLD_JSON", "NEW_JSON"))
    args = ap.parse_args()

    if args.compare:
        return compare_reports(args.compare[0], args.compare[1])
    if args.dataset_only:
        return audit_dataset(args.dataset)

    if args.onnx:
        tok_path = args.tokenizer or os.path.join(os.path.dirname(os.path.dirname(args.onnx)), "tokenizer.json")
        runner = load_onnx_runner(args.onnx, tok_path, args.system, args.max_new_tokens)
        target = args.onnx
    else:
        runner = load_hf_runner(args.base, args.adapter, args.system, args.max_new_tokens)
        target = f"{args.base} + {args.adapter}" if args.adapter else args.base

    results = []
    total_tokens = 0
    total_sec = 0.0
    for case in EVAL_SUITE:
        answer, n_tok, dt = runner(case["prompt"])
        scored = score_response(case, answer)
        scored["tokens"] = n_tok
        scored["elapsed_sec"] = round(dt, 3)
        results.append(scored)
        total_tokens += n_tok
        total_sec += dt
        mark = "PASS" if scored["passed"] else "FAIL"
        print(f"[{mark}] {case['id']} ({n_tok} tok, {dt:.2f}s) kw={scored['keyword_ratio']}")

    passed = sum(1 for r in results if r["passed"])
    syntax_items = [r for r in results if r["syntax_ok"] is not None]
    syntax_ok = sum(1 for r in syntax_items if r["syntax_ok"])
    refusals = sum(1 for r in results if r["refused"])
    summary = {
        "target": target,
        "total": len(results),
        "passed": passed,
        "pass_rate": round(passed / max(1, len(results)), 3),
        "syntax_valid_rate": round(syntax_ok / len(syntax_items), 3) if syntax_items else None,
        "refusal_rate": round(refusals / max(1, len(results)), 3),
        "avg_tokens_per_sec": round(total_tokens / max(total_sec, 1e-6), 2),
    }
    report = {"summary": summary, "results": results}
    with open(args.out, "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print(f"\n摘要: {json.dumps(summary, ensure_ascii=False)}")
    print(f"報告已儲存到: {args.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
