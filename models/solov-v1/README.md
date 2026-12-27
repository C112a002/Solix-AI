# Solov v1（索洛夫 AI）模型卡

專注於 coding 的輕量模型，可在瀏覽器用 Transformers.js 本地執行。

## 基礎模型與授權

- 基礎模型：`Qwen/Qwen3-0.6B`（Apache-2.0）
- 微調方式：LoRA（r=16、alpha=32、dropout 0.05，
  target: q/k/v/o/gate/up/down proj，可訓練參數約 10.1M / 606M）
- 合併 LoRA 後量化為 ONNX q4（MatMulNBits symmetric int4 block 128；
  embedding 用 GatherBlockQuantized asymmetric int4 block 128）

## 資料集

自建資料集共 660 筆（繁體中文＋英文，coding 專用），未使用任何第三方資料集。

## 訓練參數

- CPU 訓練（無 GPU），bf16 autocast、gradient checkpointing
- 只對 response 計算 loss；seq len ≤ 320
- 有效 batch 4（batch 1 × grad-accum 4）、AdamW、cosine schedule、lr 2e-4
- 第一階段跑到 step 100/330 後中斷；續訓 231 steps（923 samples、1.4 epochs），
  loss first40 0.539 → last40 0.112

## 最終檔案（onnx/）

總大小約 418 MB，dtype = q4（Transformers.js `dtype: "q4"`），需 WebGPU。
external data 分片為 7 片（最大約 77.8 MB），
`config.json` 內 `use_external_data_format: {"model_q4.onnx": 7}`。

本機 ONNX Runtime CPU 驗證（greedy、repetition penalty 1.25）：
英文 print、JS 陣列加總、遞迴說明皆可正常生成；中文說明偶有小瑕疵，
產出程式碼請人工檢查。手機 WebGPU 載入與多輪生成待實機驗證。
