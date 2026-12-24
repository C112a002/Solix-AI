# Solix AI

跑在你自己裝置上的超輕量 AI 聊天網站。純前端、零後端、免 API Key：
模型直接在瀏覽器裡執行，你輸入的內容不會離開裝置。

## 特色

- **裝置端推理**：使用 [Transformers.js](https://github.com/huggingface/transformers.js)
  在瀏覽器本地執行量化小模型（ONNX 格式）。
- **WebGPU 加速 + 自動降級**：裝置支援 WebGPU 時用 GPU 推理；
  不支援或載入失敗時，自動降級到 WASM（CPU）繼續運作。
- **模型可切換**：依裝置能力在 135M～1.5B 之間選擇，網站會先偵測
  WebGPU 與記憶體並給出預設推薦。
- **串流輸出**：逐字顯示回覆，可中途停止生成，並顯示生成速度（tokens/秒）。
- **PWA**：可加入主畫面像 App 一樣開啟；模型下載一次後快取在瀏覽器，
  之後可離線使用。
- **隱私**：對話只存在分頁記憶體，重新整理即消失；唯一會下載的是模型檔案本身。
- **記憶體管理**：可手動卸載模型，或閒置 10 分鐘自動卸載釋放記憶體；
  也能一鍵清除已下載的模型快取。

## 模型一覽

| 模型 | 定位 | WebGPU 下載（量化） | WASM 下載（量化） | 語言 |
| --- | --- | --- | --- | --- |
| SmolLM2-135M-Instruct | 最輕量，低階手機入門 | 約 184 MB（q4） | 約 139 MB（q8） | 英文為主 |
| SmolLM2-360M-Instruct | 輕量平衡 | 約 390 MB（q4） | 約 367 MB（q8） | 英文為主 |
| Qwen2.5-0.5B-Instruct | 中文推薦 | 約 786 MB（q4） | 約 512 MB（q8） | 中文較佳 |
| Qwen2.5-1.5B-Instruct | 進階，旗艦手機／電腦 | 約 1.1～1.7 GB（q4f16/q4） | 約 1.5 GB（uint8） | 中文最佳 |

模型檔案來自 Hugging Face，第一次載入時下載並快取；下載大小為約略值，
實際依模型儲存庫當下檔案為準。SmolLM2 與 Qwen2.5 皆為 Apache-2.0 授權。

## 使用方式

1. 用瀏覽器開啟網站（建議新版 Chrome / Edge / Safari）。
2. 網站會偵測裝置並推薦模型，你也可以自己改選。
3. 按「載入模型」，第一次請在 Wi-Fi 下下載（進度條會顯示下載量）。
4. 載入完成後即可聊天；範例問題可以直接點。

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
index.html            頁面結構（繁體中文介面）
styles.css            樣式（手機優先、深色主題）
app.js                裝置偵測、模型選擇、聊天介面、PWA 安裝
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
Transformers.js（Apache-2.0）、SmolLM2（Apache-2.0）、Qwen2.5（Apache-2.0）。
