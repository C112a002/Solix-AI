# Solov v1 資料集說明

`dataset.jsonl` 為自建資料集（未下載任何第三方資料集），由 `generate_dataset.py` 產生：
手寫核心範例（正確可執行的程式碼）＋多種提問方式模板變體（繁中／英文／解釋／只要程式碼）
＋Bug 修復對照＋參數化小任務（變數名與數值變化，答案由模板計算保證正確）。

## 筆數統計（共 941 筆）

| 類別 | 筆數 | 內容 |
| --- | ---: | --- |
| identity | 43 | 索洛夫 AI 身份介紹、支援語言與能力邊界（已去除重複） |
| javascript | 259 | 陣列/字串/函式/async/fetch 逾時/retry/URL/演算法等 |
| python | 259 | 清單/字典/檔案/dataclass/pathlib/CSV/asyncio/lru_cache/演算法等 |
| web | 84 | HTML 結構、dialog、表單、CSS 置中/格線/aspect-ratio/clamp/深色模式等 |
| debug | 60 | CORS、KeyError、NoneType、Promise pending、non-fast-forward 等錯誤排查 |
| concepts | 60 | 遞迴、Big O、HTTP 狀態碼、JWT vs Session、SQL Injection、Docker、rebase 等 |
| git-terminal | 56 | Git、venv、curl、tar、grep、find 與連接埠排查指令 |
| sql | 48 | WHERE/JOIN/LEFT JOIN/HAVING/CRUD/CTE/ROW_NUMBER/索引 |
| typescript | 48 | interface、泛型、Partial/Omit、type guard、discriminated union、Record |
| bugfix | 24 | 常見 Python / JavaScript Bug 片段與修正說明對照 |

每筆格式：`{"instruction": ..., "response": ..., "category": ...}`，
程式碼放在 markdown code block，回答以繁體中文為主、附英文版本；HTML/CSS/SQL
提問模板已改為自然語句（不再誤問「寫一個函式」）。

## 產生與驗證

```bash
# 重新產生資料集
python3 solov-v1/generate_dataset.py

# 稽核資料集（重複、格式、未閉合 code fence、Python/JS 語法檢查）
python3 solov-v1/evaluate.py --dataset-only
```

最新稽核結果（`PASS`）：

- 總筆數：941，重複（instruction + response）：0
- Python 程式碼區塊：234 段（唯一 78 段），語法錯誤 0
- JavaScript 唯一片段：78 段，語法錯誤 0

## 訓練與模型評估

```bash
# LoRA 微調（自動偵測 CUDA/MPS/CPU，依類別分層切分驗證集並保存最佳權重）
python3 solov-v1/train.py --epochs 2 --val-ratio 0.1

# 評估微調後的模型（支援 PyTorch/PEFT 或 ONNX Runtime）
python3 solov-v1/evaluate.py --base HuggingFaceTB/SmolLM2-135M-Instruct --adapter solov-v1/adapter --out eval_new.json
python3 solov-v1/evaluate.py --onnx models/solov-v1/onnx/model_quantized.onnx --out eval_onnx.json

# 比較兩份評估報告
python3 solov-v1/evaluate.py --compare eval_old.json eval_new.json
```
