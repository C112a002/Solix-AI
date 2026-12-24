# Solov v1 資料集說明

`dataset.jsonl` 為自建資料集（未下載任何第三方資料集），由 `generate_dataset.py` 產生：
手寫核心範例（正確可執行的程式碼）＋多種提問方式模板變體（繁中／英文／解釋／只要程式碼）
＋參數化小任務（變數名與數值變化，答案由模板計算保證正確）。

## 筆數統計（共 660 筆）

| 類別 | 筆數 | 內容 |
| --- | ---: | --- |
| identity | 46 | 索洛夫 AI 身份介紹、能力與邊界 |
| javascript | 217 | 陣列/字串/函式/async/fetch/DOM/演算法等 |
| python | 217 | 清單/字典/檔案/類別/裝飾器/演算法等 |
| web | 60 | HTML 結構、表單、CSS 置中/格線/深色模式等 |
| debug | 40 | 常見錯誤訊息解釋與修法 |
| concepts | 40 | 遞迴、Big O、堆疊/佇列、API、閉包等 |
| git-terminal | 40 | Git 與終端機常用指令 |

每筆格式：`{"instruction": ..., "response": ..., "category": ...}`，
程式碼放在 markdown code block，回答以繁體中文為主、附英文版本。

驗證：資料集中 Python 程式碼片段 182 段全數通過 `compile()` 語法檢查；
JavaScript 唯一片段 67 段全數通過 `node --check`。
