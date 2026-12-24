# Solov v1（索洛夫 AI）模型卡

專注於 coding 的超輕量模型，可在瀏覽器用 Transformers.js 本地執行。

## 基礎模型與授權

- 基礎模型：`HuggingFaceTB/SmolLM2-135M-Instruct`（Apache-2.0）
- 微調方式：LoRA（r=16、alpha=32、dropout 0.05，
  target: q/k/v/o/gate/up/down proj，可訓練參數 4,884,480 / 139,399,488）
- 合併 LoRA 後量化為 ONNX q8（dynamic int8）

## 資料集

自建資料集 `dataset.jsonl` 共 660 筆（繁體中文＋英文，coding 專用），
由 `generate_dataset.py` 以手寫核心範例＋提問模板變體＋參數化小任務產生，
未使用任何第三方資料集。分類與驗證見 `DATASET.md`。

## 訓練參數

- CPU 訓練（無 GPU），bf16 autocast、gradient checkpointing
- 只對 response 計算 loss；seq len ≤ 320（平均 178 tokens）
- batch 4（等效 batch 與 batch1×grad-accum4 相同）、AdamW、cosine schedule
- 第一階段：lr 2e-4，跑到 step 190/330 時 VM runtime 重啟中斷
  （loss 1.89 → 0.95；checkpoint 在 step 100）
- 第二階段：自 step 100 checkpoint 續訓 231 steps（924 samples、1.4 epochs），
  lr 1.5e-4，loss 1.08 → 0.80
- 合計約 331 optimizer steps、約 2 epochs 等效量

## 最終檔案（onnx/，可直接複製到網站 models/solov-v1/）

總大小約 135 MB，dtype = q8（Transformers.js `dtype: "q8"`）。

```
onnx/
├── config.json                  # 含 transformers.js_config.use_external_data_format
├── generation_config.json
├── tokenizer.json / tokenizer_config.json / vocab.json / merges.txt
├── special_tokens_map.json
└── onnx/
    ├── model_quantized.onnx          2.0 MB
    ├── model_quantized.onnx_data    45 MB
    ├── model_quantized.onnx_data_1  45 MB
    └── model_quantized.onnx_data_2  39 MB
```

external data 已分片為每片 <50 MB，`config.json` 內
`use_external_data_format: {"model_quantized.onnx": 3}`。

也試過 q4（MatMulNBits）：168 MB，比 q8 大（embedding 未量化），
故選 q8 為最終版。q4 驗證紀錄在 `onnx_validation_model_q4.onnx.json`。

## 驗證

- 微調前後 5 個提示對比：見 `train_run_part1.log`（before）與
  `train_log.json` / `train_run2.log`（after）
- ONNX q8 以 Python onnxruntime（optimum）生成驗證通過：
  `onnx_validation_model_quantized.onnx.json`
- ONNX q8 以 Node 版 `@huggingface/transformers@4.2.0`
  （與網站相同版本）本地載入生成驗證通過：`node-test/test.mjs`

範例（Node Transformers.js，greedy）：

> Q: Write Python code to reverse a string.
> A: Here is an example: ```python def reverse(s): return s[::-1] ...```

> Q: 你是誰？
> A: 你好，我是 Solov v1、AI 秘封器。Solov 會讓你實際模型的用途，例如：Python、JavaScript、HTML/CSS、SQL、…

## 能力限制（重要）

135M 是超輕量模型，能力有限：

- 適合：簡單函式範例、常見寫法提示、英文 coding 問答
- 中文回答品質不穩定，可能出現錯字、答非所問（例如質數問題答成奇偶判斷）
- 不適合：複雜程式、長上下文、需要正確性的生產程式碼
- 產出的程式碼務必實際執行與檢查

## 使用方式（Transformers.js）

```js
import { pipeline, env } from "@huggingface/transformers";
// 模型放在網站 models/solov-v1/ 時：
env.localModelPath = "./models/";
env.allowRemoteModels = false;
const generator = await pipeline("text-generation", "solov-v1", { dtype: "q8" });
const out = await generator(
  [{ role: "system", content: "你是 Solov v1（索洛夫 AI），一個專注於程式設計的超輕量 AI 模型。" },
   { role: "user", content: "用 JavaScript 寫一個函式把陣列數字加總" }],
  { max_new_tokens: 256, temperature: 0.7, repetition_penalty: 1.1 }
);
```

## 目錄說明

- `dataset.jsonl` / `generate_dataset.py` / `DATASET.md`：資料集
- `train.py` / `train_log.json` / `train_run*.log`：訓練
- `adapter/`：LoRA adapter（19 MB）
- `merged/`：合併後模型（518 MB，fp32 safetensors）
- `onnx/`：最終量化模型（135 MB）
- `merge_export.py` / `split_external_data.py` / `validate_onnx.py`：匯出與驗證
- `.venv/`、`.hf/`：環境與基礎模型快取（可刪除重建）
