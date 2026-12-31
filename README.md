# Solix AI

跑在你自己裝置上的超輕量 AI 聊天網站。純前端、零後端：
預設模型直接在瀏覽器裡執行、免 API Key，你輸入的內容不會離開裝置；
也可以連接你自己的 AI API（自備金鑰）使用雲端或本機服務的大模型。

**線上使用：https://solix-49b.pages.dev**

## Windows x64 桌面版（exe）

不想受瀏覽器記憶體與快取限制，可下載 Windows x64 桌面版：
到本儲存庫的 Releases 下載 `SolixAI.exe` 直接執行，內含 Solov v1 索洛夫 AI
模型與原生 ONNX Runtime 推理，免安裝、免網路。原始碼在 `desktop/`，
由 GitHub Actions（`.github/workflows/build-windows.yml`）在 Windows 上打包。

## 特色

介面採 ChatGPT / Claude 風格的簡潔聊天版面：左側對話欄、中央聊天區，
**模型直接在文字輸入框裡選擇**，功能則盡量做滿。

- **裝置端推理**：使用 [Transformers.js](https://github.com/huggingface/transformers.js)
  在瀏覽器本地執行量化小模型（ONNX 格式）。
- **WebGPU 加速 + 自動降級**：裝置支援 WebGPU 時用 GPU 推理；
  不支援或載入失敗時，自動降級到 WASM（CPU）繼續運作。
- **輸入框選模型**：點輸入框內的模型名稱即可切換模型（手機 135M～0.5B；電腦限定 1.5B～4B），
  並在同一個選單載入／卸載／清除快取；網站會先偵測 WebGPU 與記憶體並標示推薦。
  還沒載入模型就送出訊息也沒關係，載入完成會自動送出。
- **多對話管理**：側邊欄依日期分組、搜尋、重新命名、刪除；
  對話只儲存在本機瀏覽器（localStorage），可匯出 Markdown / JSON、匯入 JSON。
- **豐富的聊天功能**：Markdown 渲染（含程式碼區塊複製）、串流輸出、停止生成、
  重新生成、編輯已送出的訊息、複製、朗讀回覆、語音輸入（瀏覽器支援時）、
  附加文字檔（.txt / .md / .json / .csv）請 AI 閱讀、範例問題、生成速度顯示。
- **自訂**：淺色／深色／跟隨系統主題、自訂系統提示、創意程度（temperature）、
  回覆長度、閒置自動卸載；快捷鍵 Ctrl+Shift+O 新對話、Ctrl+K 搜尋。
- **PWA**：可加入主畫面像 App 一樣開啟；模型下載一次後快取在瀏覽器，
  之後可離線使用。
- **隱私**：對話與設定只存在這台裝置，不上傳任何伺服器；
  唯一會下載的是模型檔案本身。
- **記憶體管理**：可手動卸載模型，或閒置 10 分鐘自動卸載釋放記憶體；
  也能一鍵清除已下載的模型快取。
- **自備 AI API（BYOK）**：在設定填入你自己的 API，即可在模型選單選「自備 API」聊天，
  免下載模型。支援 OpenAI 相容 API（OpenAI、DeepSeek、Groq、OpenRouter、
  本機 Ollama / LM Studio 等）、Anthropic Messages 與 Google Gemini，
  含服務商預設、測試連線並自動取得模型清單、串流輸出與停止生成。
  金鑰只存在你的瀏覽器（可選擇不記住、只保留到關閉分頁），並直接送到你填的服務商；
  使用 API 時對話內容會傳送到該服務商，不再是裝置本地推理。
  注意：部分服務商不允許瀏覽器直接呼叫（CORS），此時請改用支援瀏覽器呼叫的服務，
  本機 Ollama 需設定 `OLLAMA_ORIGINS` 允許此網站來源。

## 模型一覽

### Solix 專屬模型

| 模型 | 定位 | 下載（量化） | 說明 |
| --- | --- | --- | --- |
| Solov v1 索洛夫 AI | 無審查，需 WebGPU | 約 418 MB（q4） | 自製模型：以 Qwen3-0.6B（Apache-2.0）為基礎，用自建 660 筆程式指令資料 LoRA 微調、合併權重、q4 量化並轉 ONNX，模型託管於 Hugging Face [C112a002/solov-ai-v1](https://huggingface.co/C112a002/solov-ai-v1)。專長 coding，產出程式碼請人工檢查。 |

### 一般模型（手機可用）

| 模型 | 定位 | WebGPU 下載（量化） | WASM 下載（量化） | 語言 |
| --- | --- | --- | --- | --- |
| SmolLM2-135M-Instruct | 最輕量，低階手機入門 | 約 184 MB（q4） | 約 139 MB（q8） | 英文為主 |
| SmolLM2-360M-Instruct | 輕量平衡 | 約 390 MB（q4） | 約 367 MB（q8） | 英文為主 |
| Qwen2.5-0.5B-Instruct | 中文推薦 | 約 786 MB（q4） | 約 512 MB（q8） | 中文較佳 |

### 電腦限定（筆電／桌機，手機與平板無法選取）

| 模型 | 定位 | WebGPU 下載（量化） | WASM 下載（量化） | 語言 |
| --- | --- | --- | --- | --- |
| Qwen2.5-1.5B-Instruct | 筆電輕量入門 | 約 1.1～1.7 GB（q4f16/q4） | 約 1.5 GB（uint8） | 中文佳 |
| SmolLM2-1.7B-Instruct | 筆電輕量，指令遵循強 | 約 0.9～1.4 GB（q4f16/q4） | 約 1.7 GB（q8） | 英文為主 |
| Llama-3.2-3B-Instruct | 筆電進階，需要 WebGPU | 約 2.4 GB（q4f16/q4） | 不支援 | 多語言 |
| Qwen3-4B | 筆電最強，需要 WebGPU，建議 16 GB 記憶體 | 約 2.4～2.8 GB（q4f16/q4） | 不支援 | 中文最佳 |

網站會自動偵測裝置類型：手機與平板（含 iPad）上，電腦限定模型會顯示但鎖定無法選取或載入；
若手機之前選過電腦限定模型，開啟時會自動切回推薦的手機模型。
電腦用戶有 WebGPU 時，預設推薦 Qwen2.5-1.5B。

模型檔案來自 Hugging Face，第一次載入時下載並快取；下載大小為約略值，
實際依模型儲存庫當下檔案為準。SmolLM2、Qwen2.5／Qwen3 為 Apache-2.0 授權，
Llama-3.2 為 Meta Llama 社群授權。

## 使用方式

1. 用瀏覽器開啟網站（建議新版 Chrome / Edge / Safari）。
2. 在輸入框左下角點模型名稱選擇模型（網站會依裝置標示推薦）。
3. 按「載入模型」，第一次請在 Wi-Fi 下下載（進度條會顯示下載量）。
   也可以直接輸入訊息送出，載入完成會自動送出。
4. 載入完成後即可聊天；範例問題可以直接點，左側欄可切換歷史對話。

### 加入主畫面（PWA）

- Android Chrome：點網站右上角「安裝到主畫面」（或瀏覽器選單的安裝選項）。
- iPhone Safari：分享選單 →「加入主畫面」。

## 本機開發

不需要建置工具，任何靜態伺服器即可（WebGPU 需要安全內容，
`localhost` 符合條件）：

```bash
cd Solix-AI
python3 -m http.server 8000
# 開啟 http://localhost:8000
```

## 部署到 GitHub Pages

1. 進入儲存庫 **Settings → Pages**。
2. Source 選 **Deploy from a branch**，Branch 選 `main`、資料夾選 `/ (root)`，儲存。
3. 等一兩分鐘後，網站會出現在 `https://<你的帳號>.github.io/Solix-AI/`。

也可以部署到 Cloudflare Pages / Vercel 等任何靜態網站主機，零成本。

## 專案結構

```text
index.html            頁面結構（側邊欄 + 聊天區 + 輸入框）
styles.css            樣式（簡潔聊天版面、淺色/深色主題、手機抽屜側邊欄）
app.js                對話管理、Markdown、輸入框選模型、附件/語音、設定、PWA 安裝
worker.js             推理 Worker：Transformers.js 載入模型、串流生成、停止生成
sw.js                 Service Worker：快取網站外殼以便離線開啟
manifest.webmanifest  PWA 設定
icon.svg              圖示
```

推理放在 Web Worker 執行緒，生成時介面不會卡住；
Service Worker 只快取網站外殼，模型檔案由 Transformers.js 用 Cache API 自行快取。

## 現實限制（手機端特別注意）

- **第一次下載**：模型數百 MB 起跳，建議 Wi-Fi 下進行並留意進度提示。
- **WebGPU 支援**：Android Chrome 較新機型支援較好；iOS 需要較新的 Safari。
  不支援時落到 WASM（CPU），速度會慢很多。
- **記憶體**：4～6 GB RAM 的裝置建議只用 360M 以下模型，
  否則分頁容易被系統強制關閉。
- **速度**：旗艦機 WebGPU 可達每秒數十 token，中低階可能只有每秒幾個 token。
  適合短回答、摘要、簡單問答，不適合長篇複雜推理。
- **能力**：小模型可能一本正經地說錯話，重要資訊請再查證；
  不要期待接近大型雲端模型的水準。

## 授權

網站程式碼可自由使用與修改。模型與函式庫授權：
Transformers.js（Apache-2.0）、SmolLM2（Apache-2.0）、Qwen2.5／Qwen3（Apache-2.0）、
Llama-3.2（Meta Llama 社群授權）。
