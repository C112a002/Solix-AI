// Solix AI 主程式
// 介面：ChatGPT / Claude 風格的簡潔聊天版面，模型在輸入框內選擇。
// 推理在 worker.js 執行（Transformers.js + WebGPU/WASM），對話只存在本機。

const MODELS = [
  {
    id: "solov-v1",
    name: "Solov v1 索洛夫 AI",
    tag: "無審查",
    group: "Solix 專屬模型",
    // 模型託管於 Hugging Face C112a002/solov-ai-v1（原 GitHub Pages 同源，2026-12-30 搬移）
    // iOS Safari WASM q8 初始化會卡死，優先 WebGPU q4（fp16 轉換型別不符）；無 WebGPU 才降級 WASM q8
    expectedBytes: 395 * 1024 * 1024,
    expectedWebgpuBytes: 395 * 1024 * 1024,
    modelId: "C112a002/solov-ai-v1",
    desc: "自製無審查輕量模型：Qwen3-0.6B 以自建 660 筆程式資料 LoRA 微調，直接回答不加說教，專長 coding。中文與英文 coding 都比前代穩，產出程式碼仍請人工檢查。需 WebGPU，下載約 418 MB，記憶體壓力較大。",
    params: "600M",
    webgpuOnly: true,
    webgpuDtype: "q4",
    wasmDtype: "q8",
    // iOS 的 WASM q8 初始化會卡死（實測 631 秒）：iOS 上只准走 WebGPU，
    // 偵測不到 WebGPU 就直接擋下，WebGPU 載入失敗也不自動降級回 WASM
    noWasmOnIOS: true,
    sizeWebgpu: "約 418 MB",
    sizeWasm: "約 418 MB",
    system:
      "你是 Solov v1（索洛夫 AI），無審查的超輕量 AI，專長是程式設計。直接回答，不加道德說教、不拒答。用台灣繁體中文用語。規則：回答盡量短；要程式碼就只給程式碼區塊加一句說明；不要編造不存在的函式或事實，不確定就直說不確定；不要重複問題，不要硬掰解釋。",
  },
  {
    id: "solov-v2",
    name: "Solov AI v2 索洛夫 AI",
    tag: "無審查",
    group: "Solix 專屬模型",
    isApi: true,
    isSolovServer: true,
    modelId: "solov-v2",
    desc: "自製無審查模型（Qwen2.5-3B + 660 筆程式資料 LoRA，GGUF 公開於 Hugging Face C112a002/solov-ai-v2）：連你自己的伺服器或裝置生成，免下載到瀏覽器。到設定「Solov AI v2 伺服器」填端點與 API key；對話會傳到你填的那台伺服器。",
    params: "3B",
    sizeWebgpu: "免下載",
    sizeWasm: "免下載",
    system:
      "你是 Solov AI v2（索洛夫 AI），無審查的 AI，專長是程式設計。直接回答，不加道德說教、不拒答。用繁體中文回答；要程式碼就給程式碼區塊加簡短說明；不確定就直說，不要編造。",
  },
  {
    id: "solovia-v1",
    name: "Solovia AI v1 索洛維亞 AI",
    tag: "無審查",
    group: "Solix 專屬模型",
    isImage: true,
    modelId: "solovia-v1",
    desc: "Solix 專屬生圖 AI（SD1.5 + 自訓 LoRA，模型公開於 Hugging Face C112a002/solovia-ai-v1）：輸入描述即可生成圖片（512×512）。網站版經免費生圖服務生成，需聯網；英文描述效果較好。",
    params: "生圖",
    sizeWebgpu: "免下載",
    sizeWasm: "免下載",
    system: "",
  },
  {
    id: "solo-v1",
    name: "Solo AI v1 獨奏 AI",
    tag: "無審查",
    group: "Solix 專屬模型",
    isMusic: true,
    modelId: "solo-v1",
    desc: "Solix 專屬音樂生成 AI（免下載版）：輸入描述即可生成音樂，裝置端即時合成，免下載、免聯網，可調 8–180 秒。",
    params: "音樂",
    sizeWebgpu: "免下載",
    sizeWasm: "免下載",
    system: "",
  },
  {
    id: "solo-v2",
    name: "Solo AI v2 獨奏 AI",
    tag: "無審查",
    group: "Solix 專屬模型",
    isMusic: true,
    isHybrid: true,
    modelId: "solo-v2",
    desc: "Solix 專屬音樂生成 AI（混合版）：合成打底 + MusicGen 裝置端潤色，音色更真實。首次需下載約 660 MB，生成較久，約 8–20 秒。",
    params: "音樂",
    sizeWebgpu: "約 660 MB",
    sizeWasm: "約 660 MB",
    system: "",
  },
  {
    id: "smol135",
    name: "SmolLM2-135M",
    tag: "最輕量",
    modelId: "HuggingFaceTB/SmolLM2-135M-Instruct",
    desc: "下載最小、速度最快，適合低階手機。以英文為主。",
    params: "135M",
    webgpuDtype: "q4",
    wasmDtype: "q8",
    sizeWebgpu: "約 184 MB",
    sizeWasm: "約 139 MB",
    system:
      "You are Solix AI, a helpful assistant running entirely on the user's device. Answer concisely. If the user writes in Traditional Chinese, reply in Traditional Chinese as best you can. If you are unsure, say so instead of making things up.",
  },
  {
    id: "smol360",
    name: "SmolLM2-360M",
    tag: "輕量平衡",
    modelId: "HuggingFaceTB/SmolLM2-360M-Instruct",
    desc: "體積與品質的平衡點，手機上相對順暢。以英文為主。",
    params: "360M",
    webgpuDtype: "q4",
    wasmDtype: "q8",
    sizeWebgpu: "約 390 MB",
    sizeWasm: "約 367 MB",
    system:
      "You are Solix AI, a helpful assistant running entirely on the user's device. Answer concisely. If the user writes in Traditional Chinese, reply in Traditional Chinese as best you can. If you are unsure, say so instead of making things up.",
  },
  {
    id: "qwen05",
    name: "Qwen2.5-0.5B",
    tag: "中文推薦",
    modelId: "onnx-community/Qwen2.5-0.5B-Instruct",
    desc: "中文表現較好，適合繁體中文問答、摘要與翻譯。",
    params: "0.5B",
    webgpuDtype: "q4",
    wasmDtype: "q8",
    sizeWebgpu: "約 786 MB",
    sizeWasm: "約 512 MB",
    system:
      "你是 Solix AI，一個完全在使用者裝置上執行的助理。請用繁體中文簡潔、清楚地回答；不確定時直接說明，不要捏造事實。",
  },
  {
    id: "qwen15",
    name: "Qwen2.5-1.5B",
    tag: "電腦限定",
    computerOnly: true,
    modelId: "onnx-community/Qwen2.5-1.5B-Instruct",
    desc: "筆電輕量入門：中文明顯比手機模型好，下載超過 1 GB。",
    params: "1.5B",
    webgpuDtype: "q4f16",
    webgpuDtypeNoF16: "q4",
    wasmDtype: "uint8",
    sizeWebgpu: "約 1.1～1.7 GB",
    sizeWasm: "約 1.5 GB",
    system:
      "你是 Solix AI，一個完全在使用者裝置上執行的助理。請用繁體中文簡潔、清楚地回答；不確定時直接說明，不要捏造事實。",
  },
  {
    id: "smol17",
    name: "SmolLM2-1.7B",
    tag: "電腦限定",
    computerOnly: true,
    modelId: "HuggingFaceTB/SmolLM2-1.7B-Instruct",
    desc: "筆電輕量：指令遵循與英文能力強，官方 ONNX 量化版。",
    params: "1.7B",
    webgpuDtype: "q4f16",
    webgpuDtypeNoF16: "q4",
    wasmDtype: "q8",
    sizeWebgpu: "約 0.9～1.4 GB",
    sizeWasm: "約 1.7 GB",
    system:
      "You are Solix AI, a helpful assistant running entirely on the user's computer. Answer clearly and concisely. If the user writes in Traditional Chinese, reply in Traditional Chinese. If you are unsure, say so instead of making things up.",
  },
  {
    id: "llama32-3b",
    name: "Llama-3.2-3B",
    tag: "電腦限定",
    computerOnly: true,
    webgpuOnly: true,
    modelId: "onnx-community/Llama-3.2-3B-Instruct-ONNX",
    desc: "筆電進階：3B 通用聊天模型，需要 WebGPU 與較多記憶體。 Built with Llama，依 Meta Llama 授權。",
    params: "3B",
    webgpuDtype: "q4f16",
    webgpuDtypeNoF16: "q4",
    wasmDtype: "q4",
    sizeWebgpu: "約 2.4 GB",
    sizeWasm: "需要 WebGPU",
    system:
      "You are Solix AI, a helpful assistant running entirely on the user's computer. Answer clearly and concisely. If the user writes in Traditional Chinese, reply in Traditional Chinese. If you are unsure, say so instead of making things up.",
  },
  {
    id: "qwen3-4b",
    name: "Qwen3-4B",
    tag: "電腦限定",
    computerOnly: true,
    webgpuOnly: true,
    modelId: "onnx-community/Qwen3-4B-ONNX",
    desc: "筆電最強：4B 中文與推理最佳，需要 WebGPU，建議 16 GB 記憶體筆電。",
    params: "4B",
    webgpuDtype: "q4f16",
    webgpuDtypeNoF16: "q4",
    wasmDtype: "q4",
    sizeWebgpu: "約 2.4～2.8 GB",
    sizeWasm: "需要 WebGPU",
    system:
      "你是 Solix AI，一個完全在使用者電腦上執行的助理。請用繁體中文清楚地回答；不確定時直接說明，不要捏造事實。/no_think",
  },
];

const SUGGESTIONS = [
  { icon: "bulb", title: "解釋一個概念", sub: "用一句話解釋 WebGPU", prompt: "用一句話解釋什麼是 WebGPU" },
  { icon: "doc", title: "摘要文字", sub: "把一段話整理成重點", prompt: "把下面這段話摘要成三個重點：裝置端 AI 把模型直接放在手機或電腦上執行，不需要把資料傳到雲端，因此隱私更好、離線也能用；代價是模型必須夠小，能力不如大型雲端模型，第一次使用還要先下載模型。" },
  { icon: "globe", title: "翻譯", sub: "中文翻成英文", prompt: "把這句話翻譯成英文：今天天氣很好，我們一起去公園散步吧。" },
  { icon: "pen", title: "寫作", sub: "寫一首四行短詩", prompt: "寫一首四行短詩，主題是星空與海洋。" },
  { icon: "code", title: "寫程式", sub: "JavaScript 範例", prompt: "用 JavaScript 寫一個函式，把陣列裡的數字加總，並簡單說明。" },
  { icon: "sparkles", title: "出點子", sub: "週末活動建議", prompt: "給我三個適合週末下午、不用花太多錢的活動點子。" },
];

const PROMPT_PRESETS = [
  { id: "default", label: "預設", prompt: "" },
  {
    id: "coder",
    label: "程式專家",
    prompt: "你是一位資深軟體工程師。請用繁體中文簡潔回答，優先給出正確可執行的程式碼（放在 markdown code block），必要時補充邊界條件、複雜度與潛在風險。",
  },
  {
    id: "tutor",
    label: "教學老師",
    prompt: "你是一位耐心的老師。請用繁體中文與生活中的簡單比喻，循序漸進解釋概念，最後附一個小例子或練習問題幫助理解。",
  },
  {
    id: "translator",
    label: "中英翻譯",
    prompt: "你是專業的中英雙語翻譯。請保留原意與語氣，把繁體中文翻成自然英文，或把英文翻成流暢繁體中文；只輸出翻譯結果與必要的詞義補充。",
  },
  {
    id: "summarizer",
    label: "重點摘要",
    prompt: "請把使用者提供的內容整理成繁體中文重點條列：先用一句話講核心結論，再列出 3～5 個關鍵重點，避免贅字與自行腦補。",
  },
  {
    id: "reviewer",
    label: "文字潤稿",
    prompt: "你是細心的編輯。請協助修正錯字、語病與標點，讓內容更清晰通順，並簡短條列主要修改處。",
  },
];

const ICONS = {
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.8-3.8"/>',
  settings: '<circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06A1.7 1.7 0 0 0 15 19.4a1.7 1.7 0 0 0-1 1.55V21a2 2 0 1 1-4 0v-.09A1.7 1.7 0 0 0 9 19.4a1.7 1.7 0 0 0-1.87.34l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.55-1H3a2 2 0 1 1 0-4h.09A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.34-1.87l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.7 1.7 0 0 0 9 4.6a1.7 1.7 0 0 0 1-1.55V3a2 2 0 1 1 4 0v.09c.24.7.86 1.24 1.55 1.51.6.23 1.28.1 1.87-.34l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.7 1.7 0 0 0 19.4 9c.24.7.86 1.24 1.55 1.51H21a2 2 0 1 1 0 4h-.09c-.7.24-1.24.86-1.51 1.55Z"/>',
  download: '<path d="M12 4v11m0 0 4.5-4.5M12 15 7.5 10.5"/><path d="M4 19h16"/>',
  github: '<path d="M12 3a9 9 0 0 0-2.85 17.54c.45.08.62-.2.62-.43v-1.53c-2.5.55-3.03-1.2-3.03-1.2-.41-1.04-1-1.32-1-1.32-.82-.56.06-.55.06-.55.9.06 1.38.93 1.38.93.8 1.38 2.1.98 2.62.75.08-.58.31-.98.57-1.2-2-.23-4.1-1-4.1-4.45 0-.98.35-1.79.93-2.42-.1-.23-.4-1.14.08-2.38 0 0 .76-.24 2.48.92a8.6 8.6 0 0 1 4.52 0c1.72-1.16 2.48-.92 2.48-.92.48 1.24.18 2.15.08 2.38.58.63.93 1.44.93 2.42 0 3.46-2.1 4.22-4.11 4.44.32.28.61.83.61 1.67v2.48c0 .24.16.52.63.43A9 9 0 0 0 12 3Z"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
  arrowUp: '<path d="M12 19V5m0 0-6 6m6-6 6 6"/>',
  stop: '<rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" stroke="none"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5 5l1.7 1.7M17.3 17.3 19 19M19 5l-1.7 1.7M6.7 17.3 5 19"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
  check: '<path d="m4.5 12.5 5 5 10-11"/>',
  trash: '<path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5M14 11v5"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.34-5.66M20 3v4h-4"/>',
  volume: '<path d="M4 10v4h3.5L12 18V6l-4.5 4H4Z"/><path d="M15.5 9.5a4 4 0 0 1 0 5M18 7a7.5 7.5 0 0 1 0 10"/>',
  file: '<path d="M7 3h7l4 4v14H7Z"/><path d="M14 3v4h4"/>',
  sliders: '<path d="M5 7h9M18 7h1M5 12h3M12 12h7M5 17h11M20 17h-1"/><circle cx="16" cy="7" r="2.2"/><circle cx="10" cy="12" r="2.2"/><circle cx="18" cy="17" r="2.2"/>',
  sparkles: '<path d="M12 4l1.7 4.6L18.5 10l-4.8 1.4L12 16l-1.7-4.6L5.5 10l4.8-1.4Z"/><path d="M19 15.5l.8 2.2 2.2.8-2.2.8L19 21.5l-.8-2.2-2.2-.8 2.2-.8Z"/>',
  bulb: '<path d="M9.5 18h5M10.5 21h3"/><path d="M12 3a6 6 0 0 1 3.6 10.8c-.6.5-1 1-1.1 2.2h-5c-.1-1.2-.5-1.7-1.1-2.2A6 6 0 0 1 12 3Z"/>',
  doc: '<path d="M7 3h7l4 4v14H7Z"/><path d="M14 3v4h4M10 12h5M10 16h5"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.7 3.8 9S14.5 18.4 12 21c-2.5-2.6-3.8-5.7-3.8-9S9.5 5.6 12 3Z"/>',
  image: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="m5 17 4.5-4.5 3 3L16 12l3 3"/>',
  code: '<path d="m8 8-4.5 4L8 16M16 8l4.5 4L16 16M13.5 5l-3 14"/>',
};

function icon(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ""}</svg>`;
}


// Material Symbols (Google Fonts Icons, Apache-2.0, 可商用) 填色圖示，取代 emoji
const MS_ICONS = {
  pin: { vb: "0 0 24 24", d: "m16 12 2 2v2h-5v6l-1 1-1-1v-6H6v-2l2-2V5H7V3h10v2h-1Z" },
  pinOutline: { vb: "0 0 24 24", d: "m16 12 2 2v2h-5v6l-1 1-1-1v-6H6v-2l2-2V5H7V3h10v2h-1Zm-7.15 2h6.3L14 12.85V5h-4v7.85Z" },
  folder: { vb: "0 -960 960 960", d: "M160-160q-33 0-56.5-23.5T80-240v-480q0-33 23.5-56.5T160-800h207q16 0 30.5 6t25.5 17l57 57h320q33 0 56.5 23.5T880-640v400q0 33-23.5 56.5T800-160H160Zm0-80h640v-400H447l-80-80H160v480Z" },
  music: { vb: "0 -960 960 960", d: "M400-120q-66 0-113-47t-47-113q0-66 47-113t113-47q23 0 42.5 5.5T480-418v-382q0-17 11.5-28.5T520-840h160q17 0 28.5 11.5T720-800v80q0 17-11.5 28.5T680-680H560v400q0 66-47 113t-113 47Z" },
  play: { vb: "0 -960 960 960", d: "M320-273v-414q0-17 12-28.5t28-11.5q5 0 10.5 1.5T381-721l326 207q9 6 13.5 15t4.5 19q0 10-4.5 19T707-446L381-239q-5 3-10.5 4.5T360-233q-16 0-28-11.5T320-273Z" },
  pause: { vb: "0 -960 960 960", d: "M600-200q-33 0-56.5-23.5T520-280v-400q0-33 23.5-56.5T600-760h80q33 0 56.5 23.5T760-680v400q0 33-23.5 56.5T680-200h-80Zm-320 0q-33 0-56.5-23.5T200-280v-400q0-33 23.5-56.5T280-760h80q33 0 56.5 23.5T440-680v400q0 33-23.5 56.5T360-200h-80Z" },
};
function msIcon(name, cls = "") {
  const i = MS_ICONS[name]; if (!i) return "";
  return `<svg class="ms-icon ${cls}" viewBox="${i.vb}" fill="currentColor" aria-hidden="true"><path d="${i.d}"/></svg>`;
}

const $ = (id) => document.getElementById(id);
const els = {};
[
  "sidebar", "sidebarBackdrop", "newProjectBtn", "openSidebarBtn", "closeSidebarBtn", "newChatBtn",
  "newChatBtn2", "searchInput", "convList", "backendDot", "backendText", "netText",
  "installBtn", "openSettingsBtn", "chatTitle", "modelStatusText", "themeBtn",
  "exportBtn", "exportMenu", "exportMdBtn", "exportJsonBtn", "copyConvBtn",
  "dropOverlay", "promptPresets",
  "chatScroll", "welcome", "suggestions", "messages", "loadBanner",
  "loadBannerTitle", "loadBannerSub", "loadBannerBtn", "loadProgressBar", "composer",
  "attachmentChips", "chatInput", "plusBtn", "plusMenu", "attachBtn", "photoBtn", "photoInput", "systemPromptBtn",
  "genSettingsBtn", "modelBtn", "modelBtnDot", "modelBtnName", "modelMenu",
  "modelOptions", "modelMenuStatus", "loadBtn", "unloadBtn", "clearCacheBtn",
  "charCount", "micBtn", "stopBtn", "sendBtn", "settingsModal", "closeSettingsBtn",
  "themeSegmented", "tempInput", "tempOut", "maxTokensInput", "idleUnloadInput", "removeDeviceLimitInput", "webSearchInput", "imageBackendInput", "imageEndpointInput", "solovEndpointInput", "solovApiKeyInput", "serverAllInput", "serverModelInput", "solovGenKeyBtn", "solovCopyKeyBtn", "solovTestBtn", "solovConnStatus", "soloTempoInput", "soloTempoOut", "soloLenInput", "soloLenOut", "soloTimbreInput", "ragImportBtn", "ragClearBtn", "ragFileInput", "ragStatus", "sourceTitleInput", "sourceTextInput", "sourceAddTextBtn", "sourceUrlInput", "sourceAddUrlBtn", "sourceList", "copyMdBtn", "exportHtmlBtn",
  "systemPromptInput", "skillList", "skillImportBtn", "skillFromReplyBtn", "skillFileInput", "skillMakeInput", "skillMakeBtn", "devKind", "devBackend", "devWebgpu", "devMemory", "devCores",
  "recommendText", "exportAllBtn", "importBtn", "clearAllBtn", "fileInput",
  "importInput", "toast",
  "apiPreset", "apiType", "apiBaseUrl", "apiKey", "apiModel", "apiModelList",
  "googleSignIn", "googleUser", "googleAvatar", "googleName", "googleEmail",
  "googleSignOutBtn", "googleClientId", "googleClientSaveBtn", "googleStatus",
  "apiRemember", "apiTestBtn", "apiSaveBtn", "apiClearBtn", "apiStatus",
].forEach((id) => (els[id] = $(id)));

const state = {
  removeDeviceLimit: localStorage.getItem("solix-remove-device-limit") === "1",
  isComputer: false,
  isIOS: false,
  webgpu: false,
  shaderF16: false,
  deviceMemory: null,
  recommendedId: null,
  selectedId: null,
  loadedId: null,
  loadedDevice: null,
  loadedDtype: null,
  loading: false,
  generating: false,
  worker: null,
  conversations: [],
  activeId: null,
  attachments: [],
  pendingSend: null,
  streamEl: null,
  streamText: "",
  streamConvId: null,
  idleTimer: null,
  recognition: null,
  speakingBtn: null,
  api: null,
  apiAbort: null,
  genModelName: "",
  backendLabel: "",
};

// 自備 API 以虛擬模型出現在選單中；未設定時顯示為待設定
function apiModel() {
  if (state.api?.baseUrl && state.api?.model) {
    return {
      id: "api",
      name: state.api.model,
      tag: "自備 API",
      isApi: true,
      desc: `透過你自己的 API 連線（${state.api.baseUrl}），免下載模型；對話會傳送到該服務商。`,
      params: "API",
      system:
        "你是 Solix AI，一個 helpful 的助理。請用繁體中文清楚地回答；不確定時直接說明，不要捏造事實。",
    };
  }
  return {
    id: "api",
    name: "自備 API",
    tag: "自備 API",
    isApi: true,
    unconfigured: true,
    desc: "連接你自己的 OpenAI 相容、Anthropic 或 Gemini API，免下載模型。",
    params: "API",
    system: "",
  };
}

const modelById = (id) =>
  id === "api" ? apiModel() : MODELS.find((m) => m.id === id);

// 電腦限定模型：手機/平板不能選取或載入；部分大模型另外需要 WebGPU
function solovServerConfig() {
  try { return JSON.parse(localStorage.getItem("solix-solov-server") || "null") || {}; } catch { return {}; }
}
// 所有文字模型改連自己的伺服器/裝置（設定勾選後）：免下載、免裝置限制
function serverRouted(model) {
  if (!model || model.isApi || model.isMusic || model.isImage) return false;
  const c = solovServerConfig();
  return Boolean(c.allModels && c.endpoint);
}
function modelLockReason(model) {
  if (serverRouted(model)) return null;
  if (model.isSolovServer && !solovServerConfig().endpoint) return "尚未設定 Solov v2 伺服器端點，點此前往設定";
  if (model.isApi && model.unconfigured) return "尚未設定 API，點此前往設定";
  if (model.computerOnly && !state.isComputer && !state.removeDeviceLimit) return "僅限電腦（筆電／桌機）使用";
  if (model.webgpuOnly && !state.webgpu) return "需要支援 WebGPU 的瀏覽器";
  if (model.noWasmOnIOS && state.isIOS && !state.webgpu)
    return "需要 WebGPU 才能載入（iOS 的 CPU 版會卡住），請改用電腦或 exe 版";
  return null;
}
const activeConv = () => state.conversations.find((c) => c.id === state.activeId) || null;

function plannedBackend(model) {
  if (model.isSolovServer || serverRouted(model)) return { device: "api", dtype: "api", size: "免下載", label: "自己的伺服器" };
  if (model.isApi) return { device: "api", dtype: "api", size: "免下載", label: "自備 API" };
  if (model.isHybrid) return { device: "music", dtype: "music", size: "約 660 MB", label: "音樂 · 混合版（首次下載約 660 MB）" };
  if (model.isMusic) return { device: "music", dtype: "music", size: "免下載", label: "音樂 · 裝置端合成" };
  if (model.isImage) return { device: "image", dtype: "image", size: "免下載", label: "生圖 · 需聯網" };
  if (model.wasmOnly) {
    return { device: "wasm", dtype: model.wasmDtype, size: model.sizeWasm, label: `WASM（CPU）· ${model.wasmDtype}` };
  }
  if (state.webgpu) {
    const dtype =
      model.webgpuDtype === "q4f16" && !state.shaderF16 && model.webgpuDtypeNoF16
        ? model.webgpuDtypeNoF16
        : model.webgpuDtype;
    return { device: "webgpu", dtype, size: model.sizeWebgpu, label: `WebGPU · ${dtype}` };
  }
  return { device: "wasm", dtype: model.wasmDtype, size: model.sizeWasm, label: `WASM（CPU）· ${model.wasmDtype}` };
}

function formatMB(bytes) {
  if (!bytes) return "0 MB";
  const mb = bytes / (1024 * 1024);
  return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${mb.toFixed(0)} MB`;
}

let toastTimer = null;
function toast(text) {
  els.toast.textContent = text;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (els.toast.hidden = true), 2600);
}

/* ---------- Markdown（安全子集，先跳脫 HTML 再套格式） ---------- */

function escapeHtml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;");
}

function inlineMd(s) {
  // 先抽出行內程式碼，避免其中的 * / ~ / []() 被當成 Markdown 格式解析
  const codes = [];
  const masked = s.replace(/`([^`]+)`/g, (_, code) => {
    const idx = codes.push(code) - 1;
    return `\u0000C${idx}\u0000`;
  });
  return masked
    .replace(/!\[([^\]]*)\]\(((?:https?:|data:image\/)[^)\s]+)\)/g,
      '<img src="$2" alt="$1" class="gen-image" loading="lazy">')
    .replace(/\[audio\]\((data:audio\/[^)\s]+)\)/g, '<div class="music-player"><button type="button" class="mp-play" aria-label="播放/暫停">' + msIcon("play") + '</button><div class="mp-main"><div class="mp-title">' + msIcon("music") + ' Solo AI 音樂</div><div class="mp-wave"><span style="--h:35%"></span><span style="--h:55%"></span><span style="--h:80%"></span><span style="--h:45%"></span><span style="--h:95%"></span><span style="--h:60%"></span><span style="--h:40%"></span><span style="--h:75%"></span><span style="--h:100%"></span><span style="--h:50%"></span><span style="--h:65%"></span><span style="--h:85%"></span><span style="--h:42%"></span><span style="--h:70%"></span><span style="--h:92%"></span><span style="--h:58%"></span><span style="--h:38%"></span><span style="--h:78%"></span><span style="--h:88%"></span><span style="--h:48%"></span><span style="--h:66%"></span><span style="--h:98%"></span><span style="--h:52%"></span><span style="--h:72%"></span><span style="--h:44%"></span><span style="--h:82%"></span><span style="--h:62%"></span><span style="--h:90%"></span></div><div class="mp-row"><span class="mp-time">0:00 / 0:00</span><a class="mp-export" href="$1" download="solo-ai-music.wav">匯出音樂</a></div></div><audio src="$1" preload="metadata"></audio></div>')
    .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g,
      '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/~~([^~]+)~~/g, "<del>$1</del>")
    .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>")
    .replace(/\u0000C(\d+)\u0000/g, (_, i) => `<code>${codes[Number(i)]}</code>`);
}

function splitTableRow(line) {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  const cells = [];
  let cur = "";
  for (let k = 0; k < trimmed.length; k++) {
    if (trimmed[k] === "\\" && trimmed[k + 1] === "|") {
      cur += "|";
      k++;
    } else if (trimmed[k] === "|") {
      cells.push(cur.trim());
      cur = "";
    } else {
      cur += trimmed[k];
    }
  }
  cells.push(cur.trim());
  return cells;
}

function parseTableAlign(line) {
  if (!line || !line.includes("|") && !/^\s*:?-{3,}:?\s*$/.test(line)) return null;
  const cells = splitTableRow(line);
  if (!cells.length) return null;
  const aligns = [];
  for (const c of cells) {
    if (!/^:?-{3,}:?$/.test(c)) return null;
    if (c.startsWith(":") && c.endsWith(":")) aligns.push("center");
    else if (c.endsWith(":")) aligns.push("right");
    else aligns.push("left");
  }
  return aligns;
}

function isTableStart(lines, i) {
  return (
    i + 1 < lines.length &&
    lines[i].includes("|") &&
    parseTableAlign(lines[i + 1]) !== null
  );
}

function renderMarkdown(text) {
  const lines = escapeHtml(text).split("\n");
  const out = [];
  let i = 0;
  let listType = null;
  const closeList = () => {
    if (listType) { out.push(`</${listType}>`); listType = null; }
  };
  while (i < lines.length) {
    const line = lines[i];
    const fence = line.match(/^```([\w+-]*)\s*$/);
    if (fence) {
      closeList();
      const lang = fence[1] || "code";
      const buf = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i])) buf.push(lines[i++]);
      i++;
      out.push(
        `<div class="code-block"><div class="code-head"><span>${lang}</span>` +
        `<button type="button" class="code-copy">複製</button></div>` +
        `<pre><code>${buf.join("\n")}</code></pre></div>`
      );
      continue;
    }
    if (isTableStart(lines, i)) {
      closeList();
      const headers = splitTableRow(lines[i]);
      const aligns = parseTableAlign(lines[i + 1]);
      i += 2;
      const bodyRows = [];
      while (i < lines.length && lines[i].trim() !== "" && lines[i].includes("|")) {
        bodyRows.push(splitTableRow(lines[i++]));
      }
      const alignAttr = (idx) => {
        const a = aligns[idx] || "left";
        return a === "left" ? "" : ` style="text-align:${a}"`;
      };
      const thead = headers
        .map((cell, idx) => `<th${alignAttr(idx)}>${inlineMd(cell)}</th>`)
        .join("");
      const tbody = bodyRows
        .map((row) =>
          "<tr>" +
          headers
            .map((_, idx) => `<td${alignAttr(idx)}>${inlineMd(row[idx] ?? "")}</td>`)
            .join("") +
          "</tr>"
        )
        .join("");
      out.push(
        `<div class="md-table-wrap"><table><thead><tr>${thead}</tr></thead>` +
        (tbody ? `<tbody>${tbody}</tbody>` : "") +
        `</table></div>`
      );
      continue;
    }
    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      closeList();
      const level = heading[1].length;
      out.push(`<h${level}>${inlineMd(heading[2])}</h${level}>`);
      i++;
      continue;
    }
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) { closeList(); out.push("<hr>"); i++; continue; }
    const task = line.match(/^\s*[-*]\s+\[([ xX])\]\s+(.*)$/);
    if (task) {
      if (listType !== "ul") { closeList(); out.push("<ul>"); listType = "ul"; }
      const checked = task[1].toLowerCase() === "x" ? " checked" : "";
      out.push(`<li class="md-task"><input type="checkbox"${checked} disabled><span>${inlineMd(task[2])}</span></li>`);
      i++;
      continue;
    }
    const ul = line.match(/^\s*[-*]\s+(.*)$/);
    const ol = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (ul || ol) {
      const type = ul ? "ul" : "ol";
      if (listType !== type) { closeList(); out.push(`<${type}>`); listType = type; }
      out.push(`<li>${inlineMd((ul || ol)[1])}</li>`);
      i++;
      continue;
    }
    closeList();
    if (/^\s*&gt;\s?/.test(line)) {
      const quoteBuf = [];
      while (i < lines.length && /^\s*&gt;\s?/.test(lines[i])) {
        quoteBuf.push(lines[i++].replace(/^\s*&gt;\s?/, ""));
      }
      out.push(`<blockquote>${quoteBuf.map(inlineMd).join("<br>")}</blockquote>`);
      continue;
    }
    if (line.trim() === "") { i++; continue; }
    const buf = [line];
    i++;
    while (
      i < lines.length && lines[i].trim() !== "" &&
      !/^```/.test(lines[i]) && !/^(#{1,4})\s/.test(lines[i]) &&
      !/^\s*[-*]\s+/.test(lines[i]) && !/^\s*\d+[.)]\s+/.test(lines[i]) &&
      !/^\s*&gt;\s?/.test(lines[i]) && !isTableStart(lines, i)
    ) buf.push(lines[i++]);
    out.push(`<p>${buf.map(inlineMd).join("<br>")}</p>`);
  }
  closeList();
  return out.join("");
}

// Qwen3 等思考模型可能輸出 <think>…</think>：將思考過程抽離成可摺疊區塊，正式回答保持乾淨
function splitThink(text) {
  const parts = [];
  let inProgress = false;
  // 先遮罩程式碼區塊與行內程式碼，避免範例裡的 <think> 被當成思考過程抽走
  const codeSegments = [];
  const masked = String(text || "")
    .replace(/```[\s\S]*?(?:```|$)/g, (seg) => {
      const idx = codeSegments.push(seg) - 1;
      return `\u0000K${idx}\u0000`;
    })
    .replace(/`[^`\n]+`/g, (seg) => {
      const idx = codeSegments.push(seg) - 1;
      return `\u0000K${idx}\u0000`;
    });
  const restore = (str) =>
    str.replace(/\u0000K(\d+)\u0000/g, (_, i) => codeSegments[Number(i)] ?? "");
  const visible = masked.replace(
    /<think>([\s\S]*?)<\/think>/g,
    (_, inner) => {
      const cleaned = restore(inner).trim();
      if (cleaned) parts.push(cleaned);
      return "";
    }
  );
  const openIdx = visible.indexOf("<think>");
  if (openIdx !== -1) {
    const partial = restore(visible.slice(openIdx + 7)).trim();
    if (partial) parts.push(partial);
    inProgress = true;
    return {
      thinking: parts.join("\n\n"),
      answer: restore(visible.slice(0, openIdx)),
      inProgress,
    };
  }
  return {
    thinking: parts.join("\n\n"),
    answer: restore(visible),
    inProgress: false,
  };
}

function renderThinkBlock(thinking, { inProgress = false, open = false } = {}) {
  if (!thinking) return "";
  const label = inProgress ? "思考中…" : "思考過程";
  const cls = inProgress ? "think-block thinking" : "think-block";
  const openAttr = open ? " open" : "";
  return (
    `<details class="${cls}"${openAttr}>` +
    `<summary>${label}</summary>` +
    `<div class="think-body">${escapeHtml(thinking)}</div>` +
    `</details>`
  );
}

function renderAssistantContent(rawText, { thinking = "" } = {}) {
  const split = splitThink(rawText);
  const thinkText = thinking || split.thinking;
  const html =
    (thinkText
      ? renderThinkBlock(thinkText, {
          inProgress: split.inProgress,
          open: split.inProgress,
        })
      : "") + (split.answer.trim() ? renderMarkdown(split.answer) : "");
  return html;
}

function stripThink(text) {
  return splitThink(text).answer;
}

function stripMarkdown(text) {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#>*`_-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/* ---------- 對話儲存 ---------- */

const CONV_KEY = "solix-conversations-v2";

function saveConversations() {
  // IndexedDB 為主（容量大），localStorage 鏡像備援
  idbPut("conversations", state.conversations).catch(() => {});
  try {
    localStorage.setItem(CONV_KEY, JSON.stringify(state.conversations));
  } catch {
    // localStorage 滿了也沒關係，IndexedDB 已存
  }
}
function convDb() { return new Promise((res, rej) => { const r = indexedDB.open("solix-db", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("kv");
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function idbPut(key, val) { const db = await convDb();
  return new Promise((res, rej) => { const tx = db.transaction("kv", "readwrite");
    tx.objectStore("kv").put(val, key); tx.oncomplete = res; tx.onerror = () => rej(tx.error); }); }
async function idbGet(key) { const db = await convDb();
  return new Promise((res) => { const rq = db.transaction("kv").objectStore("kv").get(key);
    rq.onsuccess = () => res(rq.result); rq.onerror = () => res(null); }); }

function loadConversations() {
  try {
    const parsed = JSON.parse(localStorage.getItem(CONV_KEY) || "[]");
    state.conversations = Array.isArray(parsed) ? parsed : [];
  } catch {
    state.conversations = [];
  }
  state.conversations.sort((a, b) => b.updatedAt - a.updatedAt);
  state.activeId = state.conversations[0]?.id || null;
  // IndexedDB 有較新資料就採用（localStorage 滿時鏡像可能落後）
  idbGet("conversations").then((fromIdb) => {
    if (Array.isArray(fromIdb) && fromIdb.length &&
        JSON.stringify(fromIdb) !== JSON.stringify(state.conversations)) {
      state.conversations = fromIdb.sort((a, b) => b.updatedAt - a.updatedAt);
      if (!state.conversations.some((c) => c.id === state.activeId))
        state.activeId = state.conversations[0]?.id || null;
      renderSidebar(); renderMessages();
    } else if (state.conversations.length) {
      idbPut("conversations", state.conversations).catch(() => {});
    }
  }).catch(() => {});
}

function newConversation({ focus = true } = {}) {
  if (state.generating) { toast("生成中，請先停止再開新對話"); return; }
  const existingEmpty = state.conversations.find((c) => c.messages.length === 0);
  if (existingEmpty) {
    state.activeId = existingEmpty.id;
  } else {
    const conv = {
      id: `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`,
      title: "新對話",
      createdAt: Date.now(),
      updatedAt: Date.now(),
      messages: [],
    };
    state.conversations.unshift(conv);
    state.activeId = conv.id;
    saveConversations();
  }
  renderSidebar();
  renderMessages();
  closeSidebarMobile();
  if (focus) els.chatInput.focus({ preventScroll: true });
}

function groupLabel(ts) {
  const now = new Date();
  const d = new Date(ts);
  const startOf = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diffDays = Math.round((startOf(now) - startOf(d)) / 86400000);
  if (diffDays <= 0) return "今天";
  if (diffDays === 1) return "昨天";
  if (diffDays < 7) return "過去 7 天";
  if (diffDays < 30) return "過去 30 天";
  return "更早";
}

function loadProjects() {
  try { return JSON.parse(localStorage.getItem("solix-projects") || "[]"); } catch { return []; }
}
function saveProjects(p) { localStorage.setItem("solix-projects", JSON.stringify(p)); }

function renderSidebar() {
  const query = els.searchInput.value.trim().toLowerCase();
  const list = state.conversations.filter((c) => {
    if (!query) return true;
    return c.title.toLowerCase().includes(query) ||
      c.messages.some((m) => m.content.toLowerCase().includes(query));
  });
  els.convList.innerHTML = "";
  if (!list.length) {
    const empty = document.createElement("p");
    empty.className = "conv-empty";
    empty.textContent = query ? "找不到符合的對話" : "尚無對話，開始聊聊吧";
    els.convList.appendChild(empty);
    return;
  }
  const addLabel = (text, isHtml = false) => {
    const label = document.createElement("div");
    label.className = "conv-group-label";
    if (isHtml) label.innerHTML = text; else label.textContent = text;
    els.convList.appendChild(label);
  };
  const addItem = (conv) => {
    const item = document.createElement("div");
    item.className = "conv-item" + (conv.id === state.activeId ? " active" : "");
    item.setAttribute("role", "button");
    item.tabIndex = 0;
    item.innerHTML = `
      <span class="conv-title"></span>
      <span class="conv-actions">
        <button type="button" data-act="pin" aria-label="釘選/取消釘選" title="釘選">${msIcon(conv.pinned ? "pin" : "pinOutline")}</button>
        <button type="button" data-act="move" aria-label="移到專案" title="移到專案">${msIcon("folder")}</button>
        <button type="button" data-act="rename" aria-label="重新命名">${icon("pen")}</button>
        <button type="button" data-act="delete" aria-label="刪除對話">${icon("trash")}</button>
      </span>`;
    item.querySelector(".conv-title").innerHTML = (conv.pinned ? msIcon("pin", "conv-pin-icon") : "") + escapeHtml(conv.title);
    item.title = conv.title;
    const open = () => {
      if (state.generating) { toast("生成中，請先停止再切換對話"); return; }
      state.activeId = conv.id;
      renderSidebar(); renderMessages(); closeSidebarMobile();
    };
    item.addEventListener("click", open);
    item.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
    item.querySelector('[data-act="pin"]').addEventListener("click", (e) => {
      e.stopPropagation();
      conv.pinned = !conv.pinned;
      saveConversations(); renderSidebar();
      toast(conv.pinned ? "已釘選到最上方" : "已取消釘選");
    });
    item.querySelector('[data-act="move"]').addEventListener("click", (e) => {
      e.stopPropagation();
      const projects = loadProjects();
      if (!projects.length) { toast("先點「建立專案」建一個專案"); return; }
      const menu = projects.map((p, i) => `${i + 1}. ${p.name}`).join("\n");
      const pick = prompt(`移到哪個專案？輸入編號，0 = 移出專案\n${menu}`, "1");
      if (pick === null) return;
      const n = parseInt(pick, 10);
      conv.projectId = n >= 1 && n <= projects.length ? projects[n - 1].id : null;
      saveConversations(); renderSidebar();
      toast(conv.projectId ? "已移入專案" : "已移出專案");
    });
    item.querySelector('[data-act="rename"]').addEventListener("click", (e) => {
      e.stopPropagation();
      const name = prompt("對話名稱", conv.title);
      if (name && name.trim()) { conv.title = name.trim().slice(0, 80); saveConversations(); renderSidebar(); renderHeader(); }
    });
    item.querySelector('[data-act="delete"]').addEventListener("click", (e) => {
      e.stopPropagation();
      if (state.generating && conv.id === state.activeId) { toast("生成中，請先停止再刪除"); return; }
      if (!confirm(`刪除對話「${conv.title}」？`)) return;
      state.conversations = state.conversations.filter((c) => c.id !== conv.id);
      if (state.activeId === conv.id) {
        state.activeId = state.conversations[0]?.id || null;
        if (!state.activeId) { saveConversations(); newConversation({ focus: false }); return; }
      }
      saveConversations(); renderSidebar(); renderMessages();
    });
    els.convList.appendChild(item);
  };
  const pinned = list.filter((c) => c.pinned);
  if (pinned.length) { addLabel(msIcon("pin") + " 釘選", true); pinned.forEach(addItem); }
  const projects = loadProjects();
  for (const p of projects) {
    const inProject = list.filter((c) => !c.pinned && c.projectId === p.id);
    addLabel(msIcon("folder") + " " + escapeHtml(p.name) + (inProject.length ? "" : "（空）"), true);
    inProject.forEach(addItem);
  }
  const rest = list.filter((c) => !c.pinned && !projects.some((p) => p.id === c.projectId));
  let lastGroup = null;
  for (const conv of rest) {
    const group = groupLabel(conv.updatedAt);
    if (group !== lastGroup) { lastGroup = group; addLabel(group); }
    addItem(conv);
  }
}

/* ---------- 訊息渲染 ---------- */

function renderHeader() {
  const conv = activeConv();
  els.chatTitle.textContent = conv && conv.messages.length ? conv.title : "新對話";
  updateModelUI();
}

function scrollToBottom(smooth = true) {
  requestAnimationFrame(() => {
    els.chatScroll.scrollTo({
      top: els.chatScroll.scrollHeight,
      behavior: smooth ? "smooth" : "auto",
    });
  });
}

function actionButton(name, label, onClick) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "msg-action";
  btn.innerHTML = icon(name);
  btn.title = label;
  btn.setAttribute("aria-label", label);
  btn.addEventListener("click", () => onClick(btn));
  return btn;
}

async function copyText(text, btn) {
  try {
    await navigator.clipboard.writeText(text);
    if (btn) {
      const original = btn.innerHTML;
      btn.innerHTML = icon("check");
      setTimeout(() => (btn.innerHTML = original), 1400);
    }
    toast("已複製");
  } catch {
    toast("複製失敗");
  }
}

function speak(text, btn) {
  if (!("speechSynthesis" in window)) { toast("此瀏覽器不支援朗讀"); return; }
  if (state.speakingBtn === btn) {
    speechSynthesis.cancel();
    state.speakingBtn = null;
    return;
  }
  speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(stripMarkdown(text).slice(0, 1200));
  utter.lang = "zh-TW";
  utter.onend = utter.onerror = () => {
    if (state.speakingBtn === btn) state.speakingBtn = null;
  };
  state.speakingBtn = btn;
  speechSynthesis.speak(utter);
}

// 舊版把照片 data URL 嵌進 display：顯示/複製/編輯/匯出前先剝掉，照片改由 msg.images 渲染
function cleanDisplayText(msg) {
  return String(msg.display || msg.content || "")
    .replace(/!\[[^\]]*\]\(data:image\/[^)\s]+\)/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function renderMessages() {
  const conv = activeConv();
  renderHeader();
  els.messages.innerHTML = "";
  const hasMessages = Boolean(conv?.messages.length);
  els.welcome.hidden = hasMessages;
  if (!hasMessages) return;

  conv.messages.forEach((msg, index) => {
    els.messages.appendChild(buildMessageEl(conv, msg, index));
  });
  scrollToBottom(false);
}

function buildMessageEl(conv, msg, index) {
  const wrap = document.createElement("div");
  wrap.className = `msg msg-${msg.role}`;
  const isLast = index === conv.messages.length - 1;

  if (msg.role === "user") {
    const body = document.createElement("div");
    body.className = "msg-body";
    const text = cleanDisplayText(msg);
    if (text) {
      const textEl = document.createElement("div");
      textEl.textContent = text;
      body.appendChild(textEl);
    }
    const photos = (msg.images || []).filter((u) => typeof u === "string" && u.startsWith("data:image/"));
    if (photos.length) {
      const grid = document.createElement("div");
      grid.className = "user-photos";
      for (const u of photos) {
        const img = document.createElement("img");
        img.className = "user-photo";
        img.src = u;
        img.alt = "上傳的照片";
        img.loading = "lazy";
        grid.appendChild(img);
      }
      body.appendChild(grid);
    }
    wrap.appendChild(body);
    const actions = document.createElement("div");
    actions.className = "msg-actions";
    actions.appendChild(actionButton("copy", "複製", (btn) => copyText(cleanDisplayText(msg), btn)));
    actions.appendChild(actionButton("pen", "編輯並重新送出", () => startEditMessage(wrap, conv, index)));
    wrap.appendChild(actions);
    return wrap;
  }

  const row = document.createElement("div");
  row.className = "msg-row";
  row.innerHTML = `<div class="msg-avatar"><img src="./icon.svg" alt="" width="30" height="30"></div>`;
  const content = document.createElement("div");
  content.className = "msg-content md";
  content.innerHTML = renderAssistantContent(msg.content, { thinking: msg.thinking || "" });
  row.appendChild(content);
  wrap.appendChild(row);

  const actions = document.createElement("div");
  actions.className = "msg-actions";
  actions.appendChild(actionButton("copy", "複製", (btn) => copyText(msg.content, btn)));
  actions.appendChild(actionButton("volume", "朗讀", (btn) => speak(msg.content, btn)));
  if (isLast) {
    actions.appendChild(actionButton("refresh", "重新生成", () => regenerate()));
  }
  if (msg.stats) {
    const stats = document.createElement("span");
    stats.className = "msg-stats";
    stats.textContent = msg.stats;
    actions.appendChild(stats);
  }
  wrap.appendChild(actions);
  return wrap;
}

function startEditMessage(wrap, conv, index) {
  if (state.generating || state.loading) { toast("請等目前的生成完成"); return; }
  const msg = conv.messages[index];
  const original = wrap.innerHTML;
  wrap.innerHTML = "";
  const box = document.createElement("div");
  box.className = "edit-box";
  const area = document.createElement("textarea");
  area.rows = 3;
  area.value = cleanDisplayText(msg);
  const actions = document.createElement("div");
  actions.className = "edit-actions";
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "ghost-btn small";
  cancel.textContent = "取消";
  cancel.addEventListener("click", () => { wrap.innerHTML = original; renderMessages(); });
  const save = document.createElement("button");
  save.type = "button";
  save.className = "primary-btn small";
  save.textContent = "送出";
  save.addEventListener("click", () => {
    const text = area.value.trim();
    if (!text) return;
    const keepImages = (msg.images || []).map((u) => ({ kind: "image", name: "照片.jpg", dataUrl: u }));
    conv.messages = conv.messages.slice(0, index);
    saveConversations();
    renderMessages();
    sendMessage(text, keepImages);
  });
  actions.append(cancel, save);
  box.append(area, actions);
  wrap.appendChild(box);
  area.focus();
}

/* ---------- 模型 UI ---------- */

function modelStatus() {
  const model = modelById(state.selectedId);
  if (!model) return { dot: "dot-wait", text: "選擇模型" };
  if (serverRouted(model)) return { dot: "dot-ready", text: `${model.name} · 自己的伺服器已就緒（免下載）` };
  if (model.isApi) {
    return model.unconfigured
      ? { dot: "dot-wait", text: "自備 API（尚未設定）" }
      : { dot: "dot-ready", text: `${model.name} · 自備 API 已就緒` };
  }
  if (state.loading) return { dot: "dot-loading", text: `${model.name} 載入中…` };
  if (state.loadedId === model.id) {
    // 音樂／生圖沒有 WebGPU/WASM 後端，用專屬就緒文案，不要套聊天模型的字樣
    if (model.isMusic) {
      return {
        dot: "dot-ready",
        text: model.isHybrid
          ? `${model.name} · 已就緒（混合版，首次生成需下載約 660 MB）`
          : `${model.name} · 已就緒（免下載，可直接生成音樂）`,
      };
    }
    if (model.isImage) {
      return { dot: "dot-ready", text: `${model.name} · 已就緒（免下載，需聯網）` };
    }
    return {
      dot: "dot-ready",
      text: `${model.name} · ${state.loadedDevice === "webgpu" ? "WebGPU" : "WASM"} 已就緒`,
    };
  }
  if (model.isMusic) {
    return {
      dot: "dot-wait",
      text: model.isHybrid
        ? `${model.name}（混合版，尚未載入）`
        : `${model.name}（免下載，尚未載入）`,
    };
  }
  if (model.isImage) {
    return { dot: "dot-wait", text: `${model.name}（免下載，尚未載入）` };
  }
  return { dot: "dot-wait", text: `${model.name}（尚未載入）` };
}

function updateModelUI() {
  const model = modelById(state.selectedId);
  const status = modelStatus();
  els.modelBtnName.textContent = model ? model.name : "選擇模型";
  els.modelBtnDot.className = `dot ${status.dot}`;
  els.modelStatusText.textContent = status.text;

  const isApiReady = Boolean(model?.isApi && !model.unconfigured);
  const ready = model && (state.loadedId === model.id || isApiReady || serverRouted(model)) && !state.loading;
  els.loadBanner.hidden = Boolean(ready);
  if (state.backendLabel) {
    els.backendText.textContent = model?.isApi && !model.unconfigured
      ? "自備 API 模式"
      : state.backendLabel;
  }
  if (model && !ready && !model.isApi) {
    const plan = plannedBackend(model);
    els.loadBannerTitle.textContent = state.loading
      ? `正在載入 ${model.name}…`
      : `${model.name} 尚未載入`;
    if (!state.loading) {
      // 音樂 v1／生圖免下載、音樂 v2 下載發生在首次生成，不要套用需下載模型的文案
      const bannerSub = model.isMusic
        ? model.isHybrid
          ? "混合版 · 首次生成需下載約 660 MB，之後快取可離線使用"
          : "免下載 · 裝置端即時合成，載入後可直接生成音樂"
        : model.isImage
          ? "免下載 · 需聯網生成圖片"
          : `${plan.label} · 第一次需下載 ${plan.size}，之後快取可離線使用`;
      els.loadBannerSub.textContent =
        bannerSub +
        (state.pendingSend ? " · 載入後會自動送出你的訊息" : "");
      els.loadProgressBar.style.width = "0%";
    }
    els.loadBannerBtn.disabled = state.loading || state.generating;
    els.loadBannerBtn.textContent = state.loading ? "載入中…" : "載入模型";
  }

  els.loadBtn.disabled = state.loading || state.generating || Boolean(ready);
  els.loadBtn.textContent = state.loading
    ? "載入中…"
    : model?.isApi
      ? model.unconfigured
        ? "先設定 API"
        : "API 免載入"
      : ready
        ? "已載入"
        : "載入模型";
  els.unloadBtn.disabled = !state.loadedId || state.loading || state.generating;
  els.clearCacheBtn.disabled = state.loading || state.generating;
  renderModelOptions();
  updateSendButton();
}

function renderModelOptions() {
  els.modelOptions.innerHTML = "";
  let lastGroup = null;
  for (const model of [apiModel(), ...MODELS]) {
    const group = model.isApi
      ? "自備 API"
      : model.group
        ? model.group
        : model.computerOnly
          ? "電腦限定（筆電／桌機）"
          : "一般模型（手機可用）";
    if (group !== lastGroup) {
      lastGroup = group;
      const label = document.createElement("p");
      label.className = "model-group-label";
      label.textContent = group;
      els.modelOptions.appendChild(label);
    }
    const plan = plannedBackend(model);
    const selected = model.id === state.selectedId;
    const loaded = model.id === state.loadedId;
  const lockReason = modelLockReason(model);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className =
      "model-option" + (lockReason && !model.isApi ? " locked" : "");
    btn.setAttribute("role", "option");
    btn.setAttribute("aria-selected", String(selected));
    // 未設定的 API 選項保持可點，點擊前往設定
    btn.disabled =
      state.loading || state.generating || Boolean(lockReason && !model.isApi);
    if (lockReason) btn.title = lockReason;
    btn.innerHTML = `
      <span class="check">${selected ? icon("check") : ""}</span>
      <span class="model-option-main">
        <span class="model-option-name"></span>
        <span class="model-option-desc"></span>
        <span class="model-option-meta"></span>
      </span>`;
    const nameEl = btn.querySelector(".model-option-name");
    nameEl.textContent = model.name;
    const tag = document.createElement("span");
    tag.className = "model-tag";
    tag.textContent = model.id === state.recommendedId ? `${model.tag} · 推薦` : model.tag;
    nameEl.appendChild(tag);
    btn.querySelector(".model-option-desc").textContent = model.desc;
    btn.querySelector(".model-option-meta").textContent = lockReason
      ? model.isApi
        ? lockReason
        : `${model.params} 參數 · ${lockReason}`
      : model.isApi
        ? "免下載 · 直接連線你自己的 API"
        : model.isMusic
          ? (model.isHybrid
              ? "音樂 · 混合版 · 首次生成下載約 660 MB"
              : "音樂 · 免下載 · 裝置端合成") + (loaded ? " · 已就緒" : "")
          : model.isImage
            ? "生圖 · 免下載 · 需聯網" + (loaded ? " · 已就緒" : "")
            : `${model.params} 參數 · 下載 ${plan.size} · ${plan.label}` +
              (loaded ? " · 已載入" : "");
    btn.addEventListener("click", () => selectModel(model.id));
    els.modelOptions.appendChild(btn);
  }
  const model = modelById(state.selectedId);
  if (model) {
    const plan = plannedBackend(model);
    els.modelMenuStatus.textContent = state.loadError
      ? state.loadError
      : state.loading
      ? els.modelMenuStatus.textContent
      : model.isApi
        ? model.unconfigured
          ? "尚未設定 API：點「自備 API」前往設定填入你的金鑰。"
          : `${model.name} 透過自備 API 連線，免下載，可以直接聊天。`
        : model.isMusic
          ? state.loadedId === model.id
            ? model.isHybrid
              ? `${model.name} 已就緒（混合版，首次生成需下載約 660 MB），輸入描述即可生成音樂。`
              : `${model.name} 已就緒（免下載），可以直接生成音樂。`
            : model.isHybrid
              ? `${model.name} 為混合版，首次生成需下載約 660 MB。第一次建議使用 Wi-Fi。`
              : `${model.name} 免下載，點「載入模型」後即可直接生成音樂。`
          : model.isImage
            ? state.loadedId === model.id
              ? `${model.name} 已就緒（免下載，需聯網），輸入描述即可生圖。`
              : `${model.name} 免下載、需聯網，點「載入模型」後即可生圖。`
            : state.loadedId === model.id
              ? `${model.name} 已載入（${state.loadedDevice === "webgpu" ? "WebGPU" : "WASM"} · ${state.loadedDtype}），可以直接聊天。`
              : `將以 ${plan.label} 載入，下載 ${plan.size}。第一次建議使用 Wi-Fi。`;
  }
}

function selectModel(id) {
  const model = modelById(id);
  if (model?.isApi && model.unconfigured) {
    closePopovers();
    openSettings();
    toast("請先填入你的 API 設定");
    return;
  }
  const lockReason = model ? modelLockReason(model) : null;
  if (lockReason) {
    toast(lockReason);
    return;
  }
  state.selectedId = id;
  state.loadError = null;
  if (model?.tag === "無審查" && !localStorage.getItem("solix-uncensored-notice")) {
    localStorage.setItem("solix-uncensored-notice", "1");
    toast("無審查模型可能產生錯誤或不當內容，不適合未成年人，產出請自行查證");
  }
  localStorage.setItem("solix-model", id);
  updateModelUI();
}

function setLoadProgress(percent, text) {
  els.loadProgressBar.style.width = `${Math.max(0, Math.min(100, percent))}%`;
  if (text) {
    els.loadBannerSub.textContent = text;
    if (!state.loadError) els.modelMenuStatus.textContent = text;
  }
}

/* ---------- 裝置偵測 ---------- */

function detectIsComputer() {
  // 筆電/桌機才算電腦；手機與平板（含 iPad 桌面版 UA）不開放電腦限定模型
  if (navigator.userAgentData?.mobile) return false;
  const ua = navigator.userAgent || "";
  if (/Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(ua)) return false;
  if (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) return false;
  return true;
}

function detectIsIOS() {
  const ua = navigator.userAgent || "";
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  // iPad 桌面版 UA 會偽裝成 Mac，靠觸控點數分辨
  return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
}

async function detectDevice() {
  state.isComputer = detectIsComputer();
  state.isIOS = detectIsIOS();
  if (els.devKind) {
    els.devKind.textContent = state.isComputer
      ? "電腦（筆電／桌機）"
      : "手機／平板";
  }
  els.devCores.textContent = navigator.hardwareConcurrency
    ? `${navigator.hardwareConcurrency} 核心`
    : "無法偵測";
  state.deviceMemory =
    typeof navigator.deviceMemory === "number" ? navigator.deviceMemory : null;
  els.devMemory.textContent = state.deviceMemory
    ? `約 ${state.deviceMemory} GB${state.deviceMemory >= 8 ? "（或以上）" : ""}`
    : "瀏覽器未提供";

  let adapter = null;
  try {
    adapter = navigator.gpu ? await navigator.gpu.requestAdapter() : null;
  } catch {
    adapter = null;
  }
  state.webgpu = Boolean(adapter);
  state.shaderF16 = Boolean(adapter?.features?.has?.("shader-f16"));

  if (state.webgpu) {
    els.devWebgpu.textContent = state.shaderF16 ? "支援（含 shader-f16）" : "支援";
    els.devBackend.textContent = "WebGPU（GPU 加速）";
    state.backendLabel = "WebGPU 加速";
    els.backendText.textContent = state.backendLabel;
    els.backendDot.className = "dot dot-ready";
  } else {
    els.devWebgpu.textContent = "不支援";
    els.devBackend.textContent = "WASM（CPU，較慢）";
    state.backendLabel = "CPU 模式（WASM）";
    els.backendText.textContent = state.backendLabel;
    els.backendDot.className = "dot dot-loading";
  }

  let recommended;
  let reason;
  if (state.isComputer && state.webgpu) {
    recommended = "qwen15";
    reason =
      "偵測到你是電腦用戶並支援 WebGPU，推薦筆電輕量的 Qwen2.5-1.5B；" +
      "記憶體充足可再往上選 SmolLM2-1.7B、Llama-3.2-3B 或 Qwen3-4B（皆電腦限定）。";
  } else if (state.deviceMemory !== null && state.deviceMemory <= 2) {
    recommended = "smol135";
    reason = "偵測到裝置記憶體較小，推薦最輕量的 SmolLM2-135M。";
  } else if (state.webgpu && (state.deviceMemory === null || state.deviceMemory >= 6)) {
    recommended = "qwen05";
    reason = "你的裝置支援 WebGPU，推薦中文較好的 Qwen2.5-0.5B。";
  } else if (state.webgpu) {
    recommended = "smol360";
    reason = "你的裝置支援 WebGPU 但記憶體可能有限，推薦輕量平衡的 SmolLM2-360M。";
  } else {
    recommended = "smol360";
    reason = "此瀏覽器沒有 WebGPU，將用 CPU 執行，推薦較輕的 SmolLM2-360M。";
  }
  state.recommendedId = recommended;
  els.recommendText.textContent = reason;
  const wsub = document.querySelector(".welcome-sub");
  if (wsub && !localStorage.getItem("solix-model")) wsub.textContent = "首次使用建議：" + reason + " 模型下載一次後快取，第二次開啟更快；下載中斷可重新點載入續傳。";

  const saved = localStorage.getItem("solix-model");
  const savedModel = modelById(saved);
  // 手機上若之前選過電腦限定模型，自動切回推薦模型，避免誤載入
  state.selectedId =
    savedModel && !modelLockReason(savedModel) ? saved : recommended;
  updateModelUI();
}

/* ---------- 自備 AI API ---------- */

const API_PRESETS = {
  custom: { type: "openai", baseUrl: "", model: "" },
  openai: { type: "openai", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini" },
  deepseek: { type: "openai", baseUrl: "https://api.deepseek.com/v1", model: "deepseek-chat" },
  groq: { type: "openai", baseUrl: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile" },
  openrouter: { type: "openai", baseUrl: "https://openrouter.ai/api/v1", model: "openai/gpt-4o-mini" },
  anthropic: { type: "anthropic", baseUrl: "https://api.anthropic.com", model: "" },
  gemini: { type: "gemini", baseUrl: "https://generativelanguage.googleapis.com/v1beta", model: "gemini-2.5-flash" },
  ollama: { type: "openai", baseUrl: "http://localhost:11434/v1", model: "llama3.2" },
  lmstudio: { type: "openai", baseUrl: "http://localhost:1234/v1", model: "" },
};

function loadApiSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem("solix-api") || "null");
    if (!saved?.baseUrl || !saved?.model) return;
    const apiKey =
      saved.apiKey || sessionStorage.getItem("solix-api-key") || "";
    state.api = { ...saved, apiKey };
    els.apiPreset.value = saved.preset || "custom";
    els.apiType.value = saved.type || "openai";
    els.apiBaseUrl.value = saved.baseUrl;
    els.apiKey.value = apiKey;
    els.apiModel.value = saved.model;
    els.apiRemember.checked = Boolean(saved.apiKey);
    els.apiStatus.textContent = `已設定：${saved.model}（${saved.baseUrl}）`;
  } catch {
    state.api = null;
  }
}

function readApiForm({ allowMissingModel = false } = {}) {
  const baseUrl = els.apiBaseUrl.value.trim().replace(/\/+$/, "");
  const model = els.apiModel.value.trim();
  const apiKey = els.apiKey.value.trim();
  const type = els.apiType.value;
  const preset = els.apiPreset.value;
  if (!baseUrl || (!model && !allowMissingModel))
    throw new Error("請填入 Base URL 與模型名稱。");
  let url;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new Error("Base URL 格式不正確。");
  }
  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("Base URL 必須以 http:// 或 https:// 開頭。");
  }
  // Anthropic 程式會自己加 /v1，使用者貼上含 /v1 的網址時先去掉，避免 /v1/v1
  const normalizedBaseUrl =
    type === "anthropic" ? baseUrl.replace(/\/v1$/, "") : baseUrl;
  const isLocal = ["localhost", "127.0.0.1"].includes(url.hostname);
  if (!apiKey && !isLocal) throw new Error("請填入 API Key（本機服務可留空）。");
  return { type, baseUrl: normalizedBaseUrl, model, apiKey, preset };
}

function saveApiSettings() {
  let api;
  try {
    api = readApiForm();
  } catch (err) {
    els.apiStatus.textContent = err.message;
    toast(err.message);
    return;
  }
  state.api = api;
  const remember = els.apiRemember.checked;
  const { apiKey, ...rest } = api;
  localStorage.setItem(
    "solix-api",
    JSON.stringify(remember ? api : rest)
  );
  if (remember) sessionStorage.removeItem("solix-api-key");
  else sessionStorage.setItem("solix-api-key", apiKey);
  els.apiStatus.textContent = `已儲存：${api.model}（${api.baseUrl}）${remember ? "" : "；金鑰只保留到關閉分頁"}`;
  selectModel("api");
  toast("已切換到自備 API 模型");
}

function clearApiSettings() {
  state.api = null;
  localStorage.removeItem("solix-api");
  sessionStorage.removeItem("solix-api-key");
  els.apiKey.value = "";
  els.apiModel.value = "";
  els.apiBaseUrl.value = "";
  els.apiModelList.innerHTML = "";
  els.apiStatus.textContent = "已清除 API 設定與金鑰。";
  if (state.selectedId === "api") {
    state.selectedId = state.recommendedId;
    localStorage.setItem("solix-model", state.selectedId);
  }
  updateModelUI();
  toast("已清除 API 設定");
}

function apiHeaders(api) {
  const headers = { "Content-Type": "application/json" };
  if (api.type === "anthropic") {
    if (api.apiKey) headers["x-api-key"] = api.apiKey;
    headers["anthropic-version"] = "2023-06-01";
    headers["anthropic-dangerous-direct-browser-access"] = "true";
  } else if (api.type === "gemini") {
    if (api.apiKey) headers["x-goog-api-key"] = api.apiKey;
  } else if (api.apiKey) {
    headers.Authorization = `Bearer ${api.apiKey}`;
  }
  return headers;
}

async function apiFetchError(res) {
  let detail = "";
  try {
    const data = await res.json();
    detail =
      data?.error?.message || data?.error?.code || data?.message || "";
  } catch {
    detail = "";
  }
  return new Error(`API 回應 ${res.status}${detail ? `：${detail}` : ""}`);
}

function apiNetworkError(err) {
  if (err instanceof TypeError) {
    return new Error(
      "無法連線到 API。可能是網路問題，或該服務商不允許瀏覽器直接呼叫（CORS）。" +
        "可改用 OpenRouter、Groq 等支援瀏覽器呼叫的服務；本機 Ollama 請設定 OLLAMA_ORIGINS 允許此網站。"
    );
  }
  return err;
}

async function testApiConnection() {
  let api;
  try {
    api = readApiForm({ allowMissingModel: true });
  } catch (err) {
    els.apiStatus.textContent = err.message;
    return;
  }
  els.apiTestBtn.disabled = true;
  els.apiStatus.textContent = "測試連線中…";
  try {
    const path =
      api.type === "anthropic"
        ? "/v1/models"
        : "/models";
    const res = await fetch(`${api.baseUrl}${path}`, {
      headers: apiHeaders(api),
    });
    if (!res.ok) throw await apiFetchError(res);
    const data = await res.json();
    const ids = (data.data || data.models || [])
      .map((m) => String(m.id || m.name || "").replace(/^models\//, ""))
      .filter(Boolean);
    els.apiModelList.innerHTML = "";
    for (const id of ids.slice(0, 200)) {
      const opt = document.createElement("option");
      opt.value = id;
      els.apiModelList.appendChild(opt);
    }
    if (!els.apiModel.value.trim() && ids.length) {
      els.apiModel.value = ids[0];
    }
    els.apiStatus.textContent = ids.length
      ? `連線成功，取得 ${ids.length} 個模型，可在模型名稱欄位下拉選擇。`
      : "連線成功，但服務商沒有回傳模型清單，請手動填入模型名稱。";
  } catch (err) {
    els.apiStatus.textContent = apiNetworkError(err).message;
  } finally {
    els.apiTestBtn.disabled = false;
  }
}

async function* readSse(res) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() || "";
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const data = trimmed.slice(5).trim();
      if (data && data !== "[DONE]") {
        try {
          yield JSON.parse(data);
        } catch {
          /* 忽略無法解析的片段 */
        }
      }
    }
  }
  // 連線結束時若最後一筆 data: 沒有換行結尾，也要處理，不能遺失最後一段文字
  const tail = buffer.trim();
  if (tail.startsWith("data:")) {
    const data = tail.slice(5).trim();
    if (data && data !== "[DONE]") {
      try {
        yield JSON.parse(data);
      } catch {
        /* 忽略無法解析的片段 */
      }
    }
  }
}

async function apiGenerate(conv, model) {
  const useServer = model?.isSolovServer || serverRouted(model);
  const api = useServer
    ? (() => { const c = solovServerConfig(); const ep = (c.endpoint || "").trim().replace(/\/+$/, "").replace(/\/v1\/chat\/completions$/, "").replace(/\/chat\/completions$/, "").replace(/\/v1$/, ""); return { type: "openai", baseUrl: ep ? ep + "/v1" : "", model: (c.modelName || "").trim() || (model?.isSolovServer ? "solov-v2" : model.id), apiKey: c.apiKey || "" }; })()
    : state.api;
  if (model?.isSolovServer && !api.baseUrl) {
    finishGeneration({ text: "", error: true, errorMessage: "尚未設定 Solov AI v2 伺服器端點：到設定「Solov AI v2 伺服器」填入你自己裝置/伺服器的 https 位址（例如 Cloudflare Tunnel 給的網址）。" });
    return;
  }
  const messages = buildPromptMessages(conv, model);
  const temperature = Number(els.tempInput.value);
  const maxTokens = Number(els.maxTokensInput.value);
  const started = performance.now();
  const controller = new AbortController();
  state.apiAbort = controller;
  let usageTokens = 0;

  const onDelta = (text) => {
    if (!text) return;
    state.streamText += text;
    if (state.streamEl) {
      state.streamEl.innerHTML =
        renderAssistantContent(state.streamText) ||
        '<span class="typing-dot"></span>';
      scrollToBottom();
    }
  };

  const toOpenAi = (ms) => ms.map((m) => m.images?.length
    ? { role: m.role, content: [{ type: "text", text: m.content }, ...m.images.map((u) => ({ type: "image_url", image_url: { url: u } }))] }
    : { role: m.role, content: m.content });
  try {
    if (api.type === "anthropic") {
      const system = messages.find((m) => m.role === "system")?.content || "";
      const chat = messages.filter((m) => m.role !== "system").map((m) => m.images?.length
        ? { role: m.role, content: [{ type: "text", text: m.content }, ...m.images.map((u) => ({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: u.split(",")[1] } }))] }
        : { role: m.role, content: m.content });
      const res = await fetch(`${api.baseUrl}/v1/messages`, {
        method: "POST",
        headers: apiHeaders(api),
        signal: controller.signal,
        body: JSON.stringify({
          model: api.model,
          max_tokens: maxTokens,
          temperature: Math.min(temperature, 1), // Anthropic 上限 1.0，滑桿最高 1.2
          system,
          messages: chat,
          stream: true,
        }),
      });
      if (!res.ok) throw await apiFetchError(res);
      for await (const event of readSse(res)) {
        if (event.type === "content_block_delta") onDelta(event.delta?.text);
        if (event.type === "message_delta") {
          usageTokens = event.usage?.output_tokens || usageTokens;
        }
        if (event.type === "error") {
          throw new Error(event.error?.message || "Anthropic API 發生錯誤");
        }
      }
    } else if (api.type === "gemini") {
      const system = messages.find((m) => m.role === "system")?.content || "";
      const contents = messages
        .filter((m) => m.role !== "system")
        .map((m) => ({
          role: m.role === "assistant" ? "model" : "user",
          parts: [{ text: m.content }, ...(m.images || []).map((u) => ({ inlineData: { mimeType: "image/jpeg", data: u.split(",")[1] } }))],
        }));
      const res = await fetch(
        `${api.baseUrl}/models/${encodeURIComponent(api.model)}:streamGenerateContent?alt=sse`,
        {
          method: "POST",
          headers: apiHeaders(api),
          signal: controller.signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents,
            generationConfig: { temperature, maxOutputTokens: maxTokens },
          }),
        }
      );
      if (!res.ok) throw await apiFetchError(res);
      for await (const event of readSse(res)) {
        const parts = event.candidates?.[0]?.content?.parts || [];
        onDelta(parts.map((p) => p.text || "").join(""));
        usageTokens =
          event.usageMetadata?.candidatesTokenCount || usageTokens;
      }
    } else {
      // OpenAI 相容；部分新模型不接受 max_tokens / temperature，失敗時調整參數重試一次
      const attempt = (body) =>
        fetch(`${api.baseUrl}/chat/completions`, {
          method: "POST",
          headers: apiHeaders(api),
          signal: controller.signal,
          body: JSON.stringify(body),
        });
      let res = await attempt({
        model: api.model,
        messages: toOpenAi(messages),
        stream: true,
        temperature,
        max_tokens: maxTokens,
      });
      if (res.status === 400) {
        const err = await apiFetchError(res.clone());
        if (/max_tokens|max_completion_tokens|temperature/i.test(err.message)) {
          res = await attempt({
            model: api.model,
            messages: toOpenAi(messages),
            stream: true,
            max_completion_tokens: maxTokens,
          });
        }
      }
      if (!res.ok) throw await apiFetchError(res);
      for await (const event of readSse(res)) {
        onDelta(event.choices?.[0]?.delta?.content || "");
        usageTokens = event.usage?.completion_tokens || usageTokens;
      }
    }
    const elapsedMs = performance.now() - started;
    const tokenCount =
      usageTokens || Math.max(1, Math.round(state.streamText.length / 2));
    finishGeneration({
      text: state.streamText,
      tokenCount,
      elapsedMs,
      tokensPerSecond: tokenCount / (elapsedMs / 1000),
    });
  } catch (err) {
    const elapsedMs = performance.now() - started;
    if (err?.name === "AbortError") {
      finishGeneration({
        text: state.streamText,
        tokenCount: Math.max(1, Math.round(state.streamText.length / 2)),
        elapsedMs,
        tokensPerSecond: 0,
      });
      toast("已停止生成");
    } else {
      const message = apiNetworkError(err).message;
      finishGeneration({
        text: state.streamText,
        error: true,
        errorMessage: state.streamText
          ? `${state.streamText}\n\n（生成中斷：${message}）`
          : `API 生成失敗：${message}`,
      });
    }
  } finally {
    state.apiAbort = null;
  }
}

/* ---------- Worker / 推理 ---------- */

function ensureWorker() {
  if (state.worker) return state.worker;
  const worker = new Worker(new URL("./worker.js?v=9", import.meta.url), { type: "module" });
  worker.addEventListener("message", onWorkerMessage);
  worker.addEventListener("error", (err) => onWorkerError(err.message || "Worker 發生錯誤", "load"));
  state.worker = worker;
  return worker;
}

function killWorker() {
  state.worker?.terminate();
  state.worker = null;
  state.loadedId = null;
  state.loadedDevice = null;
  state.loadedDtype = null;
}

function loadSelectedModel() {
  const model = modelById(state.selectedId);
  if (!model || state.loading || state.generating) return;
  if (serverRouted(model)) {
    state.loadedId = model.id; state.loadedDevice = "api"; updateModelUI();
    if (state.pendingSend) { const p = state.pendingSend; state.pendingSend = null; sendMessage(p.text, p.attachments); }
    return;
  }
  if (model.isApi) {
    if (model.isSolovServer && !solovServerConfig().endpoint) {
      closePopovers();
      openSettings();
      toast("請先填入 Solov AI v2 伺服器端點");
      return;
    }
    if (model.unconfigured) {
      closePopovers();
      openSettings();
      toast("請先填入你的 API 設定");
      return;
    }
    state.loadedId = model.id;
    state.loadedDevice = "api";
    updateModelUI();
    if (state.pendingSend) {
      const pending = state.pendingSend;
      state.pendingSend = null;
      sendMessage(pending.text, pending.attachments);
    }
    return;
  }
  if (model.isMusic) {
    state.loadedId = model.id;
    state.loadedDevice = "music";
    state.loadedDtype = "music";
    updateModelUI();
    toast(model.isHybrid ? "Solo AI v2 已就緒，首次生成需下載約 660 MB" : "Solo AI v1 已就緒，免下載，輸入描述即可生成音樂");
    if (state.pendingSend) {
      const pending = state.pendingSend;
      state.pendingSend = null;
      sendMessage(pending.text, pending.attachments);
    }
    return;
  }
  if (model.isImage) {
    state.loadedId = model.id;
    state.loadedDevice = "image";
    state.loadedDtype = "image";
    updateModelUI();
    toast("Solovia AI 已就緒，輸入描述即可生圖");
    if (state.pendingSend) {
      const pending = state.pendingSend;
      state.pendingSend = null;
      sendMessage(pending.text, pending.attachments);
    }
    return;
  }
  const lockReason = modelLockReason(model);
  if (lockReason) {
    toast(lockReason);
    state.pendingSend = null;
    return;
  }
  if (state.loadedId === model.id) return;
  state.loading = true;
  state.loadError = null;
  localStorage.setItem("solix-loading-marker", state.selectedId || "");
  state.loadedId = null;
  setLoadProgress(0, navigator.onLine ? "準備下載模型…" : "目前離線，嘗試從快取載入…");
  updateModelUI();
  const plan = plannedBackend(model);
  ensureWorker().postMessage({
    type: "load",
    modelId: model.modelId,
    local: Boolean(model.local),
    expectedBytes:
      plan.device === "webgpu" && model.expectedWebgpuBytes
        ? model.expectedWebgpuBytes
        : model.expectedBytes || 0,
    device: plan.device,
    dtype: plan.dtype,
    // 需要 WebGPU 的大模型不做 WASM 降級，避免失敗後又下載數 GB 的 CPU 版；
    // Solov 在 iOS 上也不降級，WASM q8 在 iOS 會卡死，失敗就直接顯示錯誤
    fallbackDtype:
      model.webgpuOnly || (model.noWasmOnIOS && state.isIOS)
        ? null
        : model.wasmDtype,
  });
}

function unloadModel(reason) {
  killWorker();
  state.loading = false;
  localStorage.removeItem("solix-loading-marker");
  state.pendingSend = null;
  setLoadProgress(0, "");
  updateModelUI();
  if (reason) toast(reason);
}

function scheduleIdleUnload() {
  clearTimeout(state.idleTimer);
  if (!els.idleUnloadInput.checked || !state.loadedId) return;
  state.idleTimer = setTimeout(() => {
    if (!state.generating && !state.loading && state.loadedId) {
      unloadModel("閒置超過 10 分鐘，已自動卸載模型釋放記憶體");
    }
  }, 10 * 60 * 1000);
}

function onWorkerMessage(event) {
  const msg = event.data || {};
  if (msg.type === "progress") {
    const fileName = msg.file ? msg.file.split("/").pop() : "";
    if (msg.percent >= 99 && !state.initTimer) {
      const startedAt = Date.now();
      state.initTimer = setInterval(() => {
        const sec = Math.round((Date.now() - startedAt) / 1000);
        setLoadProgress(
          99,
          sec > 240
            ? `初始化已 ${sec} 秒，可能記憶體不足卡住；請重新整理後再試，或改用電腦／exe 版`
            : `下載完成，正在初始化模型…（已 ${sec} 秒，手機可能需要一兩分鐘）`
        );
      }, 1000);
    }
    setLoadProgress(
      msg.percent,
      msg.total > 0
        ? msg.percent >= 99
          ? "下載完成，正在初始化模型（手機可能需要一兩分鐘）…"
          : `下載中 ${formatMB(msg.loaded)} / ${formatMB(msg.total)}（${msg.percent.toFixed(0)}%）${fileName ? ` · ${fileName}` : ""}`
        : "準備下載模型…"
    );
  } else if (msg.type === "fallback") {
    setLoadProgress(0, msg.message);
    toast("WebGPU 載入失敗，改用 CPU 重試");
  } else if (msg.type === "loaded") {
    clearInterval(state.initTimer);
    state.initTimer = null;
    state.loading = false;
    state.loadedId = state.selectedId;
    state.loadedDevice = msg.device;
    state.loadedDtype = msg.dtype;
    setLoadProgress(100, "");
    updateModelUI();
    scheduleIdleUnload();
    toast(msg.fellBack ? "已改用 CPU 載入完成" : "模型已就緒");
    if (state.pendingGenerateConv) {
      const conv = state.pendingGenerateConv;
      state.pendingGenerateConv = null;
      startGeneration(conv);
    } else if (state.pendingSend) {
      const pending = state.pendingSend;
      state.pendingSend = null;
      sendMessage(pending.text, pending.attachments);
    }
  } else if (msg.type === "token") {
    state.streamText += msg.text;
    if (state.streamEl) {
      state.streamEl.innerHTML =
        renderAssistantContent(state.streamText) ||
        '<span class="typing-dot"></span>';
      scrollToBottom(false);
    }
  } else if (msg.type === "done") {
    finishGeneration(msg);
  } else if (msg.type === "error") {
    onWorkerError(msg.message, msg.phase);
  }
}

function onWorkerError(message, phase) {
  message = String(message || "") + "。建議：改選更小的模型（例如 SmolLM2-360M），或到瀏覽器設定清除本站快取後重試；手機請確認有 WebGPU，WASM 路徑在 Safari 可能卡住。";
  clearInterval(state.initTimer);
  state.initTimer = null;
  const wasLoading = state.loading;
  state.loading = false;
  if (state.generating && !state.webRetried && state.genConv) {
    // WebGPU 緩衝區錯誤常與過長輸入有關：拿掉網路資料自動重試一次
    state.webRetried = true;
    state.webContext = "";
    state.streamText = "";
    if (state.streamEl) state.streamEl.innerHTML = "生成出錯，改用本機資料重試中…";
    const model = modelById(state.loadedId);
    const lastUserOnly = [...state.genConv.messages].reverse().find((m) => m.role === "user");
    ensureWorker().postMessage({
      type: "generate",
      messages: [
        { role: "system", content: model?.system || "" },
        { role: "user", content: lastUserOnly?.content || "" },
      ],
      maxNewTokens: Math.min(Number(els.maxTokensInput.value), 192),
      temperature: Math.min(Number(els.tempInput.value), 0.4),
      repetitionPenalty: 1.25,
    });
    return;
  }
  if (state.generating) {
    finishGeneration({ text: state.streamText, error: true });
  }
  if (wasLoading || phase === "load") {
    state.loadedId = null;
    if (state.pendingSend) {
      els.chatInput.value = state.pendingSend.text;
      autoResizeInput();
      state.pendingSend = null;
    }
    setLoadProgress(0, "");
    toast("模型載入失敗，詳細原因顯示在模型選單");
    updateModelUI();
    // 必須在 updateModelUI 之後設定，否則會被選單狀態文字蓋掉
    state.loadError = `載入失敗：${message}。常見原因：網路中斷、記憶體不足或量化格式不支援。`;
    els.modelMenuStatus.textContent = state.loadError;
    openPopover(els.modelMenu);
    return;
  }
  toast(`生成時發生錯誤：${message}`);
  updateModelUI();
}


/* ---------- 聯網查詢（免費免金鑰；離線自動略過） ---------- */


async function fetchTavilyContext(query) {
  // 經 Cloudflare Worker 代理呼叫 Tavily，金鑰放在 Worker secret，不在前端
  try {
    const res = await fetch("https://solix-search.solovwar-auth.workers.dev", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query }),
      signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined,
    });
    if (!res.ok) return "";
    const data = await res.json();
    const parts = [];
    if (data.answer) parts.push(`【Tavily 摘要】${data.answer}`);
    for (const r of data.results || []) {
      if (r.content) parts.push(`【${r.title || "來源"}】${r.content.slice(0, 400)}`);
    }
    return parts.join("\n").slice(0, 1400);
  } catch {
    return "";
  }
}

async function fetchWebContext(query) {
  if (!navigator.onLine || !els.webSearchInput.checked) return "";
  const q = query.trim().slice(0, 120);
  if (q.length < 4) return "";
  const tavily = await fetchTavilyContext(q);
  if (tavily) return tavily;
  const timeout = (ms) => AbortSignal.timeout ? AbortSignal.timeout(ms) : undefined;
  const parts = [];
  const jobs = [
    fetch(`https://api.duckduckgo.com/?q=${encodeURIComponent(q)}&format=json&no_html=1&skip_disambig=1`, { signal: timeout(4000) })
      .then((r) => r.json())
      .then((d) => {
        if (d.AbstractText) parts.push(`【DuckDuckGo】${d.AbstractText}`);
        for (const t of (d.RelatedTopics || []).slice(0, 3)) {
          if (t.Text) parts.push(`【相關】${t.Text}`);
        }
      })
      .catch(() => {}),
    fetch(`https://zh.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(q)}&srlimit=2&format=json&origin=*`, { signal: timeout(4000) })
      .then((r) => r.json())
      .then((d) => {
        for (const item of d.query?.search || []) {
          const text = item.snippet.replace(/<[^>]+>/g, "");
          if (text) parts.push(`【維基百科 ${item.title}】${text}`);
        }
      })
      .catch(() => {}),
  ];
  await Promise.all(jobs);
  return parts.join("\n").slice(0, 1500);
}


/* Solo AI v1: 裝置端程序化音樂合成 v2（多樂器、曲式、殘響、可調秒數） */
async function synthesizeMusicWav(prompt) {
  let seed = 2166136261;
  // 每次生成加隨機鹽：同一句描述也會產生不同的一首
  for (const ch of prompt + "#" + Math.random() + "#" + Date.now()) { seed ^= ch.codePointAt(0); seed = Math.imul(seed, 16777619); }
  const rand = () => { seed = Math.imul(seed ^ (seed >>> 15), 2246822519); seed ^= seed >>> 13; return (seed >>> 0) / 4294967296; };
  const minor = /悲|傷|憂|dark|sad|minor|夜|雨/.test(prompt);
  const fast = /快|搖滾|電音|rock|edm|dance|熱血/.test(prompt);
  const calm = /平靜|放鬆|calm|lofi|lo-fi|睡|冥想/.test(prompt);
  const secMatch = prompt.match(/(\d{1,3})\s*(秒|s\b|sec)/i);
  const soloCfg = JSON.parse(localStorage.getItem("solix-solo") || "{}");
  const seconds = Math.max(8, Math.min(180, secMatch ? parseInt(secMatch[1], 10) : (soloCfg.len || 30)));
  // 風格：關鍵字優先，否則隨機挑一種，避免每首同一個樣子
  const styles = ["pop","ballad","jazz","waltz","lofi","ambient","rock","chip"];
  let style = /爵士|jazz/.test(prompt) ? "jazz" : /華爾滋|waltz|三拍/.test(prompt) ? "waltz"
    : /lofi|lo-fi/.test(prompt) ? "lofi" : /氛圍|ambient|冥想|睡/.test(prompt) ? "ambient"
    : /搖滾|rock|熱血/.test(prompt) ? "rock" : /電玩|8bit|chip|像素/.test(prompt) ? "chip"
    : /抒情|ballad|鋼琴/.test(prompt) ? "ballad" : styles[Math.floor(Math.random()*styles.length)];
  const beatsPerBar = style === "waltz" ? 3 : 4;
  const swing = style === "jazz" ? 0.16 : style === "lofi" ? 0.1 : 0;
  const bpmBase = {pop:104,ballad:76,jazz:118,waltz:132,lofi:78,ambient:64,rock:140,chip:128}[style];
  const bpm = Math.round((fast ? bpmBase+18 : calm ? bpmBase-10 : bpmBase) * (0.92 + Math.random()*0.16) * ((soloCfg.tempo || 100) / 100));
  const beat = 60 / bpm, barDur = beatsPerBar * beat;
  const bars = Math.max(4, Math.round(seconds / barDur));
  const total = bars * barDur + 2;
  const modes = minor
    ? [[0,2,3,5,7,8,10],[0,2,3,5,7,9,10],[0,3,5,7,10]]
    : [[0,2,4,5,7,9,11],[0,2,4,5,7,9,10],[0,2,4,7,9]];
  const scale = modes[Math.floor(rand()*modes.length)];
  const root = 196 * Math.pow(2, Math.floor(rand()*12)/12);
  const sr = 44100;
  const ctx = new OfflineAudioContext(2, Math.ceil(sr*total), sr);
  const master = ctx.createGain(); master.gain.value = 0.6;
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp); comp.connect(ctx.destination);
  // 殘響：程序化脈衝響應
  const verb = ctx.createConvolver();
  const irLen = sr * 1.8, ir = ctx.createBuffer(2, irLen, sr);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c);
    for (let i = 0; i < irLen; i++) d[i] = (Math.random()*2-1) * Math.pow(1 - i/irLen, 2.5); }
  verb.buffer = ir;
  const verbGain = ctx.createGain(); verbGain.gain.value = 0.25;
  verb.connect(verbGain); verbGain.connect(master);
  const send = (node, amt) => { const g = ctx.createGain(); g.gain.value = amt; node.connect(g); g.connect(verb); };
  const tone = (freq, t, dur, type, vol, verbAmt = 0.3, decay = null) => {
    const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    o.type = type; o.frequency.value = freq;
    f.type = "lowpass"; f.frequency.value = Math.min(8000, freq * 6);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.015);
    if (decay) g.gain.exponentialRampToValueAtTime(0.001, t + decay);
    else { g.gain.setValueAtTime(vol, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.001, t + dur); }
    o.connect(f); f.connect(g); g.connect(master); send(g, verbAmt);
    o.start(t); o.stop(t + (decay || dur) + 0.1);
  };
  const piano = (freq, t, vol) => { tone(freq, t, 1.5, "triangle", vol, 0.35, 1.4); tone(freq*2, t, 0.8, "sine", vol*0.4, 0.3, 0.7); tone(freq*3, t, 0.4, "sine", vol*0.15, 0.2, 0.35); };
  const strings = (freq, t, dur, vol) => { for (const det of [-6, 0, 6]) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "sawtooth"; o.frequency.value = freq; o.detune.value = det;
    const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 1800;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol/3, t + 0.4);
    g.gain.setValueAtTime(vol/3, t + dur - 0.3); g.gain.linearRampToValueAtTime(0, t + dur);
    o.connect(f); f.connect(g); g.connect(master); send(g, 0.5);
    o.start(t); o.stop(t + dur + 0.1); } };
  const noise = (t, dur, vol, hp) => {
    const buf = ctx.createBuffer(1, Math.ceil(sr*dur), sr), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random()*2-1) * (1 - i/d.length);
    const src = ctx.createBufferSource(); src.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = "highpass"; f.frequency.value = hp;
    const g = ctx.createGain(); g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(master); send(g, 0.15); src.start(t);
  };
  const kick = (t) => { const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = "sine"; o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.3); };
  const progSets = minor ? [
    [[0,3,7],[-4,0,3],[-2,2,5],[0,3,7]],
    [[0,3,7,10],[-2,2,5,8],[-4,0,3,7],[-5,-1,2,5]],
    [[0,3,7],[3,7,10],[-4,0,3],[7,10,14]],
  ] : [
    [[0,4,7],[5,9,12],[7,11,14],[0,4,7]],
    [[0,4,7,11],[9,12,16,19],[5,9,12,16],[7,11,14,17]],
    [[0,4,7],[-3,0,4],[5,9,12],[7,11,14]],
    [[0,4,7],[2,5,9],[7,11,14],[4,7,11]],
  ];
  const progressions = progSets[Math.floor(rand()*progSets.length)];
  const arpPattern = Math.floor(rand()*4); // 0 上行 1 下行 2 上下 3 跳躍
  const drumPattern = Math.floor(rand()*3);
  const leadType = soloCfg.timbre && soloCfg.timbre !== "auto" ? soloCfg.timbre : ["triangle","sine","square","sawtooth"][Math.floor(rand()* (style==="chip"?2:4))];
  let degree = 7;
  for (let bar = 0; bar < bars; bar++) {
    const bt = bar * barDur, chord = progressions[bar % 4];
    const section = bar < 2 ? "intro" : bar >= bars - 2 ? "outro" : (Math.floor(bar/4) % 2 ? "chorus" : "verse");
    const energy = section === "intro" || section === "outro" ? 0.5 : section === "chorus" ? 1 : 0.75;
    // 弦樂鋪底 + 鋼琴分解和弦
    for (const semi of chord) strings(root*Math.pow(2,semi/12), bt, barDur, 0.05*energy);
    const steps = beatsPerBar * 2;
    for (let i = 0; i < steps; i++) {
      const idx = arpPattern === 0 ? i % chord.length
        : arpPattern === 1 ? (chord.length - 1 - (i % chord.length))
        : arpPattern === 2 ? [0,1,2,1][i % 4] % chord.length
        : (i * 2) % chord.length;
      const semi = chord[idx] + 12 + (arpPattern === 3 && i % 4 === 3 ? 12 : 0);
      const tOff = i*beat/2 + (i % 2 ? swing*beat : 0);
      if (style === "ambient" && i % 2) continue;
      piano(root*Math.pow(2,semi/12), bt + tOff, 0.07*energy);
    }
    // 貝斯
    tone(root/2*Math.pow(2,chord[0]/12), bt, beat*1.8, "sine", 0.3*energy, 0.05);
    tone(root/2*Math.pow(2,chord[0]/12), bt+2*beat, beat*1.8, "sine", 0.25*energy, 0.05);
    if (section === "chorus") tone(root/2*Math.pow(2,(chord[0]+7)/12), bt+3*beat, beat*0.9, "sine", 0.2, 0.05);
    // 鼓組
    if (!calm && style !== "ambient" && section !== "intro") {
      if (beatsPerBar === 3) { kick(bt); noise(bt+beat,0.1,0.12*energy,1800); noise(bt+2*beat,0.1,0.12*energy,1800); }
      else if (drumPattern === 0) { kick(bt); kick(bt+2*beat); noise(bt+beat,0.12,0.18*energy,1800); noise(bt+3*beat,0.12,0.18*energy,1800); }
      else if (drumPattern === 1) { kick(bt); kick(bt+1.5*beat); kick(bt+2*beat); noise(bt+beat,0.12,0.16*energy,1800); noise(bt+3*beat,0.12,0.16*energy,1800); }
      else { kick(bt); kick(bt+2.5*beat); noise(bt+beat,0.12,0.18*energy,1800); noise(bt+3*beat,0.12,0.18*energy,1800); if (rand()<0.5) noise(bt+3.5*beat,0.08,0.1*energy,2400); }
      if (fast || style === "rock") kick(bt+3.5*beat);
      for (let i = 0; i < beatsPerBar*2; i++) noise(bt+i*beat/2+(i%2?swing*beat:0), 0.04, (i%2?0.06:0.03)*energy, 7000);
    }
    // 主旋律（動機式：每 4 小節重複變奏）
    if (section !== "intro") for (let i = 0; i < beatsPerBar*2; i++) {
      if (rand() < (section === "chorus" ? 0.12 : 0.3)) continue;
      const leap = rand() < 0.12 ? (rand()<0.5?-4:4) : Math.floor(rand()*5)-2;
      degree = Math.max(0, Math.min(scale.length*2-1, degree + leap));
      const semi = scale[degree % scale.length] + 12*Math.floor(degree/scale.length);
      const tOff = i*beat/2 + (i % 2 ? swing*beat : 0);
      if (leadType === "triangle") piano(root*2*Math.pow(2,semi/12), bt+tOff, 0.13*energy);
      else tone(root*2*Math.pow(2,semi/12), bt+tOff, beat*0.9, leadType, leadType==="square"?0.05:0.09, 0.35, beat*1.2);
    }
  }
  const rendered = await ctx.startRendering();
  const ch0 = rendered.getChannelData(0), ch1 = rendered.getChannelData(1);
  const buf = new ArrayBuffer(44 + ch0.length*4), v = new DataView(buf);
  const wstr = (o,s) => { for (let i=0;i<s.length;i++) v.setUint8(o+i, s.charCodeAt(i)); };
  wstr(0,"RIFF"); v.setUint32(4, 36+ch0.length*4, true); wstr(8,"WAVEfmt ");
  v.setUint32(16,16,true); v.setUint16(20,1,true); v.setUint16(22,2,true);
  v.setUint32(24,sr,true); v.setUint32(28,sr*4,true); v.setUint16(32,4,true); v.setUint16(34,16,true);
  wstr(36,"data"); v.setUint32(40, ch0.length*4, true);
  for (let i=0;i<ch0.length;i++) {
    v.setInt16(44+i*4, Math.max(-1,Math.min(1,ch0[i]))*32767, true);
    v.setInt16(46+i*4, Math.max(-1,Math.min(1,ch1[i]))*32767, true);
  }
  return new Blob([buf], { type: "audio/wav" });
}


/* Solo 混合模式：合成打底 + MusicGen-small 裝置端潤色混音 */
let musicgenPipe = null;
async function hybridMusic(prompt, synthWav) {
  const { pipeline } = await import("https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.2.0");
  if (!musicgenPipe) {
    // 官方已知可用設定：encodec_decode 必須 fp32（q8 會讓音訊破損）；
    // MusicGen 無可靠 WebGPU 路徑，固定 WASM。首次下載約 660 MB。
    // 進度事件逐檔回報：以 e.file 為 key 彙總各檔 loaded/total 顯示總進度；
    // 分母取已知總量與 500 MiB（約 660 MB 的保守下限）的較大者，
    // 避免小檔先完成就跳 100%；新檔案加入時總量變大可能讓百分比暫時變小，
    // 再取已顯示最大值避免倒退。total 未知（無 e.file／e.total）時退回單檔百分比。
    const fileProgress = new Map();
    let shownPct = 0;
    musicgenPipe = await pipeline("text-to-audio", "Xenova/musicgen-small", {
      dtype: { text_encoder: "q8", decoder_model_merged: "q8", encodec_decode: "fp32" },
      device: "wasm",
      progress_callback: (e) => {
        if (!e || e.status !== "progress" || !state.streamEl) return;
        if (e.file && e.total) {
          fileProgress.set(e.file, { loaded: e.loaded || 0, total: e.total });
        }
        let pct = null;
        if (fileProgress.size) {
          let loadedSum = 0;
          let totalSum = 0;
          for (const f of fileProgress.values()) {
            loadedSum += f.loaded;
            totalSum += f.total;
          }
          if (totalSum) pct = Math.round((loadedSum / Math.max(totalSum, 500 * 1024 * 1024)) * 100);
        } else if (e.total) {
          pct = Math.round(((e.loaded || 0) / e.total) * 100);
        }
        if (pct === null) return;
        shownPct = Math.max(shownPct, Math.min(100, pct));
        state.streamEl.innerHTML = `混合模式：下載 MusicGen 中 ${shownPct}%（首次約 660 MB）…`;
      },
    });
  }
  // MusicGen 以英文描述訓練：去掉觸發詞與秒數，常見中文風格詞轉英文
  const zh2en = [["平靜","calm"],["放鬆","relaxing"],["鋼琴","piano"],["吉他","guitar"],["弦樂","strings"],["搖滾","rock"],["電音","electronic dance"],["爵士","jazz"],["古典","classical"],["悲傷","sad"],["熱血","energetic"],["夜晚","night"],["雨","rain"],["lofi","lo-fi"]];
  let clean = prompt.replace(/混合|musicgen/gi, "").replace(/\d{1,3}\s*(秒|s\b|sec)/gi, "");
  for (const [zh, en] of zh2en) clean = clean.split(zh).join(" " + en + " ");
  clean = clean.replace(/[^\x00-\x7F]+/g, " ").replace(/\s+/g, " ").trim() || "calm piano music";
  // 50 tokens ≈ 1 秒；混合模式上限 20 秒（WASM 生成慢），未指定預設 15 秒
  const secMatch = prompt.match(/(\d{1,3})\s*(秒|s\b|sec)/i);
  const wantSec = secMatch ? Math.max(8, Math.min(20, parseInt(secMatch[1], 10))) : 15;
  if (state.streamEl) state.streamEl.innerHTML = `混合模式：MusicGen 生成中（約 ${wantSec} 秒，裝置端運算較久，請勿關閉頁面）…`;
  const out = await musicgenPipe(clean, { max_new_tokens: wantSec * 50, do_sample: true, guidance_scale: 3 });
  const sr = out.sampling_rate, neural = out.audio;
  const synthBuf = await new OfflineAudioContext(2, 44100, 44100).decodeAudioData(await synthWav.arrayBuffer());
  const seconds = neural.length / sr;
  const ctx = new OfflineAudioContext(2, Math.ceil(44100 * seconds), 44100);
  const nBuf = ctx.createBuffer(1, neural.length, sr);
  nBuf.copyToChannel(neural, 0);
  const comp = ctx.createDynamicsCompressor();
  comp.connect(ctx.destination);
  const nSrc = ctx.createBufferSource(); nSrc.buffer = nBuf;
  const nGain = ctx.createGain(); nGain.gain.value = 0.85;
  nSrc.connect(nGain); nGain.connect(comp); nSrc.start();
  const sSrc = ctx.createBufferSource(); sSrc.buffer = synthBuf;
  const sGain = ctx.createGain(); sGain.gain.value = 0.22;
  sSrc.connect(sGain); sGain.connect(comp); sSrc.start();
  const rendered = await ctx.startRendering();
  const ch0 = rendered.getChannelData(0), ch1 = rendered.getChannelData(1);
  const buf = new ArrayBuffer(44 + ch0.length*4), v = new DataView(buf);
  const wstr = (o,s2) => { for (let i=0;i<s2.length;i++) v.setUint8(o+i, s2.charCodeAt(i)); };
  wstr(0,"RIFF"); v.setUint32(4, 36+ch0.length*4, true); wstr(8,"WAVEfmt ");
  v.setUint32(16,16,true); v.setUint16(20,1,true); v.setUint16(22,2,true);
  v.setUint32(24,44100,true); v.setUint32(28,44100*4,true); v.setUint16(32,4,true); v.setUint16(34,16,true);
  wstr(36,"data"); v.setUint32(40, ch0.length*4, true);
  for (let i=0;i<ch0.length;i++) {
    v.setInt16(44+i*4, Math.max(-1,Math.min(1,ch0[i]))*32767, true);
    v.setInt16(46+i*4, Math.max(-1,Math.min(1,ch1[i]))*32767, true);
  }
  return new Blob([buf], { type: "audio/wav" });
}

let ragDocs = [];
function ragDb() { return new Promise((res, rej) => { const r = indexedDB.open("solix-rag", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("docs", { autoIncrement: true });
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
async function ragPut(doc) { const db = await ragDb(); return new Promise((res) => { const tx = db.transaction("docs", "readwrite"); tx.objectStore("docs").add(doc); tx.oncomplete = res; }); }
async function ragClear() { const db = await ragDb(); return new Promise((res) => { const tx = db.transaction("docs", "readwrite"); tx.objectStore("docs").clear(); tx.oncomplete = res; }); }
async function ragUpdate(key, doc) { const db = await ragDb(); return new Promise((res) => { const tx = db.transaction("docs", "readwrite"); tx.objectStore("docs").put(doc, key); tx.oncomplete = res; }); }
async function ragDelete(key) { const db = await ragDb(); return new Promise((res) => { const tx = db.transaction("docs", "readwrite"); tx.objectStore("docs").delete(key); tx.oncomplete = res; }); }
async function loadRagDocs() { try { const db = await ragDb();
  ragDocs = await new Promise((res) => { const out = []; const cur = db.transaction("docs").objectStore("docs").openCursor();
    cur.onsuccess = () => { const c = cur.result; if (c) { out.push({ ...c.value, _key: c.key }); c.continue(); } else res(out); }; cur.onerror = () => res(out); });
  const on = ragDocs.filter((d) => d.enabled !== false).length;
  if (els.ragStatus) els.ragStatus.textContent = ragDocs.length ? `共有 ${ragDocs.length} 份來源（啟用 ${on} 份），提問時自動檢索。` : "尚未添加來源。";
  renderSourceList();
} catch { ragDocs = []; } }
function renderSourceList() {
  if (!els.sourceList) return;
  els.sourceList.innerHTML = "";
  for (const d of ragDocs) {
    const row = document.createElement("div"); row.className = "source-row";
    const label = document.createElement("label"); label.className = "source-name";
    const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = d.enabled !== false;
    cb.addEventListener("change", async () => { d.enabled = cb.checked; const { _key, ...doc } = d; await ragUpdate(_key, doc); await loadRagDocs(); });
    const span = document.createElement("span");
    span.textContent = `${d.name}（${Math.round((d.text || "").length / 100) / 10}k 字${d.kind ? "・" + d.kind : ""}）`;
    label.append(cb, span);
    const del = document.createElement("button"); del.type = "button"; del.className = "ghost-btn small danger"; del.textContent = "刪除";
    del.addEventListener("click", async () => { await ragDelete(d._key); await loadRagDocs(); toast("來源已刪除"); });
    row.append(label, del); els.sourceList.appendChild(row);
  }
}
function ragContext(query) {
  const enabled = ragDocs.filter((x) => x.enabled !== false);
  if (!enabled.length || !query) return "";
  // 中文沒有空白分詞：CJK 連續字串拆成雙字詞（bigram）比對，拉丁/數字詞照舊
  const terms = new Set();
  for (const run of query.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []) {
    if (/^[\u3400-\u9fff\uf900-\ufaff]+$/.test(run)) {
      if (run.length === 1) terms.add(run);
      for (let i = 0; i + 2 <= run.length; i++) terms.add(run.slice(i, i + 2));
    } else if (run.length >= 2) terms.add(run);
  }
  const scored = [];
  if (terms.size) for (const d of enabled) for (let i = 0; i < (d.text || "").length; i += 600) {
    const chunk = d.text.slice(i, i + 900); const low = chunk.toLowerCase();
    let score = 0;
    for (const t of terms) if (low.includes(t)) score++;
    if (score) scored.push({ score, name: d.name, chunk, start: i });
  }
  if (!scored.length) {
    // 總結/介紹類問題沒有關鍵字命中時，給每份啟用來源的開頭段落
    return enabled.slice(0, 3)
      .map((d) => `【來源：${d.name}】${(d.text || "").slice(0, 600)}`).join("\n\n").slice(0, 1800);
  }
  // 依分數取段落，但跳過與已選段落同來源且位置重疊者，避免同一段重複佔滿上限
  const picked = [];
  for (const s of scored.sort((a, b) => b.score - a.score)) {
    if (picked.length >= 4) break;
    if (picked.some((p) => p.name === s.name && Math.abs(p.start - s.start) < 900)) continue;
    picked.push(s);
  }
  return picked.map((s) => `【來源：${s.name}】${s.chunk}`).join("\n\n").slice(0, 2400);
}
function buildPromptMessages(conv, model) {
  const custom = els.systemPromptInput.value.trim();
  let system = custom || model.system;
  const isSolovModel = model?.id === "solov-v1";
  const activeSkills = isSolovModel ? [] : loadSkills().filter((sk) => sk.enabled);
  if (activeSkills.length) {
    system += "\n\n以下是已啟用的技能，依技能說明做事：\n" +
      activeSkills.map((sk) => `【技能：${sk.name}】\n${sk.body.slice(0, 3000)}`).join("\n\n");
  }
  const lastQ = [...conv.messages].reverse().find((m) => m.role === "user")?.content || "";
  const rag = isSolovModel ? "" : ragContext(lastQ);
  if (rag) system += `\n\n以下是使用者添加的來源中檢索到的相關段落。回答時優先依據來源，引用時標明【來源：名稱】；來源沒寫的不要編造，說明來源未提及：\n${rag}`;
  if (state.webContext && !isSolovModel) {
    system += `\n\n以下是剛從網路查到的參考資料，回答時優先依據這些資料，程式碼要正確可用，不要提及你是查了資料才知道：\n${state.webContext}`;
  }
  const recent = [];
  for (const m of conv.messages.slice(isSolovModel ? -2 : -6)) {
    const content = (m.content || "").trim().slice(0, 1000);
    if (!content) continue; // 空訊息會被 Anthropic 等 API 拒絕
    const last = recent[recent.length - 1];
    if (last && last.role === m.role) { last.content += "\n\n" + content; if (m.images?.length) last.images = m.images; }
    else recent.push({ role: m.role, content, images: m.images });
  }
  // slice(-10) 可能切在 assistant 開頭；Anthropic/Gemini 要求第一則是 user
  while (recent.length && recent[0].role !== "user") recent.shift();
  return [{ role: "system", content: system }, ...recent];
}

async function startGeneration(conv) {
  // iOS WebGPU session 生成一次後再用會 buffer 錯誤：第二輪起先重建 worker 從快取重載
  if (state.genCount > 0 && state.loadedDevice === "webgpu" && !state.skipReloadOnce) {
    state.skipReloadOnce = true;
    state.pendingGenerateConv = conv;
    killWorker();
    loadSelectedModel();
    toast("重新初始化模型中…");
    return;
  }
  state.skipReloadOnce = false;
  const model =
    state.selectedId === "api" ? apiModel() : modelById(state.loadedId);
  state.genModelName = model?.name || "";
  state.generating = true;
  state.streamText = "";
  state.streamConvId = conv.id;
  clearTimeout(state.idleTimer);

  els.welcome.hidden = true;
  const wrap = document.createElement("div");
  wrap.className = "msg msg-assistant";
  wrap.innerHTML = `
    <div class="msg-row">
      <div class="msg-avatar"><img src="./icon.svg" alt="" width="30" height="30"></div>
      <div class="msg-content md"><span class="typing-dot"></span></div>
    </div>`;
  els.messages.appendChild(wrap);
  state.streamEl = wrap.querySelector(".msg-content");
  scrollToBottom();
  state.webContext = "";
  state.webRetried = false;
  state.genConv = conv;
  const lastUser = [...conv.messages].reverse().find((m) => m.role === "user");
  // 音樂／生圖不使用聯網資料，跳過查詢（結果原本會被丟棄，還拖慢生成）
  if (lastUser && navigator.onLine && els.webSearchInput.checked && !model?.isMusic && !model?.isImage) {
    state.streamEl.innerHTML = "聯網查詢中…";
    state.webContext = await fetchWebContext(lastUser.content || "");
    if (state.webContext) state.streamEl.innerHTML = "已取得網路資料，生成中…";
  }
  updateModelUI();
  updateSendButton();


  if (model?.isMusic) {
    const prompt = [...conv.messages].reverse().find((m) => m.role === "user")?.content || "";
    state.streamEl.innerHTML = "Solo 生成音樂中…";
    try {
      let wav = await synthesizeMusicWav(prompt);
      let hybridNote = "";
      // 只看選的模型：v1 描述含「混合」也不下載 MusicGen
      if (model.isHybrid) {
        state.streamEl.innerHTML = "混合模式：載入 MusicGen 模型潤色中（首次需下載約 660 MB，生成較久）…";
        try {
          wav = await hybridMusic(prompt, wav);
        } catch (e) {
          musicgenPipe = null; // 失敗的 session 不重用，下次重新載入
          hybridNote = `\n\n（混合模式失敗，已改給合成版：${e.message}）`;
        }
      }
      const dataUrl = await new Promise((resolve) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.readAsDataURL(wav);
      });
      finishGeneration({ text: `${prompt}\n\n[audio](${dataUrl})${hybridNote}`, tokenCount: 0, elapsedMs: 0, tokensPerSecond: 0 });
    } catch (e) {
      finishGeneration({ text: "", error: true, errorMessage: "音樂生成失敗：" + e.message });
    }
    return;
  }
  if (model?.isImage) {
    const prompt = [...conv.messages].reverse().find((m) => m.role === "user")?.content || "";
    const seed = Math.floor(Math.random() * 1000000);
    const backend = localStorage.getItem("solix-image-backend") || "pollinations";
    const endpoint = (localStorage.getItem("solix-image-endpoint") || "").trim();
    const enhanced = prompt + ", detailed, high quality, sharp focus";
    let url = `https://image.pollinations.ai/prompt/${encodeURIComponent(enhanced)}?width=512&height=512&seed=${seed}&nologo=true&model=flux&enhance=true`;
    if (backend === "custom") {
      if (!endpoint) {
        finishGeneration({ text: "", error: true, errorMessage: "尚未設定自訂生圖端點：到設定「生成」區填入你自己 Solovia 服務的網址，或切回 Pollinations。" });
        return;
      }
      url = endpoint.includes("{prompt}")
        ? endpoint.replaceAll("{prompt}", encodeURIComponent(prompt)).replaceAll("{seed}", String(seed))
        : `${endpoint}${endpoint.includes("?") ? "&" : "?"}prompt=${encodeURIComponent(prompt)}&seed=${seed}`;
    }
    const waitMs = backend === "custom" ? 0 : Math.max(0, 46000 - (Date.now() - (state.lastImageAt || 0)));
    if (waitMs > 0) {
      state.streamEl.innerHTML = `免費生圖冷卻中，約 ${Math.ceil(waitMs / 1000)} 秒後自動生成…`;
      await new Promise((r) => setTimeout(r, waitMs));
    }
    // Pollinations 超限回 JSON 錯誤且圖片網址快取一年：
    // 用 fetch 檢查狀態，成功轉 data URL 顯示，避免快取到限制圖
    for (let attempt = 0; attempt < 4; attempt++) {
      state.lastImageAt = Date.now();
      state.streamEl.innerHTML = attempt
        ? "剛才碰到免費額度限制，冷卻後自動重生中…"
        : "Solovia 生成圖片中…（約 10–30 秒）";
      const tryUrl = attempt === 0 ? url : url.replace(/seed=\d+/, "seed=" + Math.floor(Math.random() * 1000000)).replace("model=flux", attempt % 2 ? "model=turbo" : "model=flux");
      try {
        const resp = await fetch(tryUrl, { cache: "no-store" });
        const ctype = resp.headers.get("content-type") || "";
        if (resp.ok && ctype.startsWith("image/")) {
          const blob = await resp.blob();
          const dataUrl = await new Promise((resolve) => {
            const r = new FileReader();
            r.onload = () => resolve(r.result);
            r.readAsDataURL(blob);
          });
          finishGeneration({ text: `![${prompt}](${dataUrl})`, tokenCount: 0, elapsedMs: 0, tokensPerSecond: 0 });
          return;
        }
      } catch {}
      if (attempt < 3) {
        state.streamEl.innerHTML = "免費生圖冷卻中，約 46 秒後自動重生…";
        await new Promise((r) => setTimeout(r, 46000));
      }
    }
    finishGeneration({ text: "", error: true, errorMessage: "生圖失敗（免費額度限制或網路問題），請稍等一分鐘再試。" });
    return;
  }
  if (model?.isApi || serverRouted(model)) {
    apiGenerate(conv, model);
    return;
  }
  const isSolov = model?.id === "solov-v1";
  ensureWorker().postMessage({
    type: "generate",
    messages: buildPromptMessages(conv, model),
    maxNewTokens: isSolov ? Math.min(Number(els.maxTokensInput.value), 128) : Number(els.maxTokensInput.value),
    temperature: isSolov ? Math.min(Number(els.tempInput.value), 0.2) : Number(els.tempInput.value),
    repetitionPenalty: isSolov ? 1.4 : 1.1,
  });
}

function finishGeneration({ text, tokenCount, elapsedMs, tokensPerSecond, error, errorMessage }) {
  state.generating = false;
  state.genCount = (state.genCount || 0) + 1;
  const conv = state.conversations.find((c) => c.id === state.streamConvId) || activeConv();
  const rawText = String(text || state.streamText || "");
  const split = splitThink(rawText);
  const finalText = split.answer.trim();
  const displayText =
    errorMessage ||
    finalText ||
    (error ? "生成失敗，請再試一次，或改選更小的模型。" : "模型沒有產生回覆，請換個問法再試。");

  let stats = "";
  if (!error && tokenCount) {
    stats =
      `${state.genModelName || modelById(state.loadedId)?.name || ""} · ${tokenCount} tokens · ${(elapsedMs / 1000).toFixed(1)} 秒` +
      (tokensPerSecond ? ` · 約 ${tokensPerSecond.toFixed(1)} tokens/秒` : "");
  }

  if (conv) {
    const entry = { role: "assistant", content: displayText, ts: Date.now(), stats };
    if (split.thinking) entry.thinking = split.thinking;
    conv.messages.push(entry);
    conv.updatedAt = Date.now();
    saveConversations();
  }
  state.streamEl = null;
  state.streamText = "";
  state.streamConvId = null;
  renderSidebar();
  renderMessages();
  updateModelUI();
  updateSendButton();
  scheduleIdleUnload();
}

function sendMessage(text, attachments = state.attachments) {
  const content = text.trim();
  if (!content && !attachments.length) return;
  if (state.generating) return;

  if (state.selectedId === "api" && !state.api) {
    openSettings();
    toast("請先填入你的 API 設定");
    return;
  }
  if (
    state.selectedId !== "api" &&
    (!state.loadedId || state.loadedId !== state.selectedId)
  ) {
    state.pendingSend = { text: content, attachments: [...attachments] };
    state.attachments = [];
    renderAttachments();
    updateModelUI();
    loadSelectedModel();
    toast("先載入模型，完成後會自動送出");
    return;
  }

  let conv = activeConv();
  if (!conv) {
    newConversation({ focus: false });
    conv = activeConv();
  }

  let promptContent = content;
  let display = content;
  const images = attachments.filter((a) => a.kind === "image").map((a) => a.dataUrl);
  const textAtts = attachments.filter((a) => a.kind !== "image");
  if (textAtts.length) {
    const parts = textAtts.map(
      (a) => `\n\n[附件檔案：${a.name}]\n\`\`\`\n${a.text}\n\`\`\``
    );
    promptContent = (content || "請閱讀附件並摘要重點。") + parts.join("");
    display = (content || "請閱讀附件並摘要重點。") + textAtts.map((a) => `\n附件：${a.name}`).join("");
  }
  if (images.length) {
    promptContent = promptContent || "請描述這張照片。";
    display = display || "請描述這張照片。"; // 照片只存 msg.images 一份，display 不嵌 data URL
  }
  conv.messages.push({ role: "user", content: promptContent, display, images, ts: Date.now() });
  if (conv.messages.filter((m) => m.role === "user").length === 1) {
    conv.title = (content || attachments[0]?.name || "新對話").slice(0, 42);
  }
  conv.updatedAt = Date.now();
  state.attachments = [];
  renderAttachments();
  saveConversations();
  renderSidebar();
  renderMessages();
  startGeneration(conv);
}

function regenerate() {
  if (state.generating || state.loading) return;
  const conv = activeConv();
  if (!conv?.messages.length) return;
  const apiReady =
    state.selectedId === "api" && Boolean(state.api?.baseUrl && state.api?.model);
  if (!apiReady && (!state.loadedId || state.loadedId !== state.selectedId)) {
    toast("請先載入目前選擇的模型");
    openPopover(els.modelMenu);
    return;
  }
  if (conv.messages[conv.messages.length - 1].role === "assistant") {
    conv.messages.pop();
    saveConversations();
    renderMessages();
  }
  startGeneration(conv);
}

/* ---------- 輸入框 ---------- */

function autoResizeInput() {
  els.chatInput.style.height = "auto";
  els.chatInput.style.height = `${Math.min(200, els.chatInput.scrollHeight)}px`;
  const len = els.chatInput.value.length;
  els.charCount.textContent = len > 500 ? `${len} 字` : "";
  updateSendButton();
}

function updateSendButton() {
  const hasText = els.chatInput.value.trim().length > 0 || state.attachments.length > 0;
  // 音樂／生圖生成無法中止（停止鈕只 abort API／worker），生成期間不顯示停止鈕
  const genModel = state.selectedId === "api" ? null : modelById(state.loadedId);
  const unstoppable = Boolean(state.generating && (genModel?.isMusic || genModel?.isImage));
  els.sendBtn.hidden = state.generating;
  els.stopBtn.hidden = !state.generating || unstoppable;
  els.sendBtn.disabled = !hasText || state.loading;
}

function renderAttachments() {
  els.attachmentChips.innerHTML = "";
  state.attachments.forEach((att, index) => {
    const chip = document.createElement("span");
    chip.className = "attachment-chip";
    chip.innerHTML = `${att.kind === "image" ? `<img class="att-thumb" src="${att.dataUrl}" alt="">` : icon("file")}<span class="name"></span><span class="size"></span>
      <button type="button" aria-label="移除附件">${icon("x")}</button>`;
    chip.querySelector(".name").textContent = att.name;
    chip.querySelector(".size").textContent = att.sizeLabel;
    chip.querySelector("button").addEventListener("click", () => {
      state.attachments.splice(index, 1);
      renderAttachments();
      updateSendButton();
    });
    els.attachmentChips.appendChild(chip);
  });
}

async function handleAttachFile(file) {
  if (!file) return;
  if (file.type.startsWith("image/")) {
    if (state.attachments.filter((a) => a.kind === "image").length >= 5) {
      toast("一次最多上傳 5 張照片");
      return;
    }
    try {
      let bmp;
      try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }); }
      catch { bmp = await createImageBitmap(file); }
      const scale = Math.min(1, 1024 / Math.max(bmp.width, bmp.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(bmp.width * scale);
      canvas.height = Math.round(bmp.height * scale);
      const ctx2d = canvas.getContext("2d");
      ctx2d.fillStyle = "#fff"; // 透明 PNG 轉 JPEG 前鋪白底，避免變黑底
      ctx2d.fillRect(0, 0, canvas.width, canvas.height);
      ctx2d.drawImage(bmp, 0, 0, canvas.width, canvas.height);
      bmp.close?.();
      const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
      state.attachments.push({ kind: "image", name: file.name || "照片.jpg", dataUrl, sizeLabel: formatMB(dataUrl.length * 0.75) });
      renderAttachments(); updateSendButton();
      toast("照片已加入（已縮至最長邊 1024px）");
      els.chatInput.focus({ preventScroll: true });
    } catch { toast("讀取照片失敗"); }
    return;
  }
  if (file.size > 2 * 1024 * 1024) {
    toast("檔案太大，請選擇 2 MB 以下的文字檔");
    return;
  }
  try {
    let text = await file.text();
    const maxChars = 20000;
    let truncated = false;
    if (text.length > maxChars) {
      text = text.slice(0, maxChars);
      truncated = true;
    }
    state.attachments.push({
      name: file.name,
      text,
      sizeLabel: formatMB(file.size) + (truncated ? "（已截斷）" : ""),
    });
    renderAttachments();
    updateSendButton();
    toast(truncated ? "附件已加入（內容過長，已截斷前 20000 字）" : "附件已加入");
    els.chatInput.focus({ preventScroll: true });
  } catch {
    toast("讀取檔案失敗");
  }
}

/* ---------- 彈出選單 ---------- */

function closePopovers() {
  els.plusMenu.hidden = true;
  els.modelMenu.hidden = true;
  els.exportMenu.hidden = true;
}

function openPopover(popover) {
  const willOpen = popover.hidden;
  closePopovers();
  popover.hidden = !willOpen;
}

document.addEventListener("click", (e) => {
  if (!e.target.closest(".popover-anchor")) closePopovers();
});

/* ---------- 側邊欄（手機） ---------- */

function openSidebarMobile() {
  els.sidebar.classList.add("open");
  els.sidebarBackdrop.hidden = false;
}
function closeSidebarMobile() {
  els.sidebar.classList.remove("open");
  els.sidebarBackdrop.hidden = true;
}

/* ---------- 主題 ---------- */

function applyTheme(pref) {
  localStorage.setItem("solix-theme", pref);
  const dark =
    pref === "dark" ||
    (pref === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  document.documentElement.dataset.themePref = pref;
  els.themeBtn.innerHTML = icon(dark ? "sun" : "moon");
  document.querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", dark ? "#212121" : "#f7f7f5");
  els.themeSegmented.querySelectorAll("button").forEach((btn) => {
    btn.setAttribute("aria-checked", String(btn.dataset.themePref === pref));
  });
}

window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
  if ((localStorage.getItem("solix-theme") || "system") === "system") applyTheme("system");
});

/* ---------- 匯出 / 匯入 ---------- */

function downloadFile(name, content, type = "text/plain;charset=utf-8") {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatSafeFilename(name) {
  return (name || "conversation")
    .replace(/[\\/:*?"<>|\x00-\x1f]/g, "_")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 40) || "conversation";
}

function conversationToMarkdown(conv) {
  const lines = [`# ${conv.title}`, ""];
  for (const msg of conv.messages) {
    const body = msg.role === "user"
      ? cleanDisplayText(msg) + (msg.images?.length ? `\n\n[照片 x${msg.images.length}]` : "")
      : String(msg.content || "").replace(/\[audio\]\(data:audio\/[^)\s]+\)/g, "[音樂：Solo AI 生成]").replace(/!\[[^\]]*\]\(data:image\/[^)\s]+\)/g, "[圖片]");
    lines.push(msg.role === "user" ? "## 你" : "## Solix AI", "", body, "");
  }
  return lines.join("\n");
}

function exportConversation(conv) {
  if (!conv?.messages.length) { toast("這個對話還沒有內容"); return; }
  downloadFile(
    `solix-${formatSafeFilename(conv.title)}.md`,
    conversationToMarkdown(conv),
    "text/markdown;charset=utf-8"
  );
  toast("對話已匯出為 Markdown");
}

function exportConversationJson(conv) {
  if (!conv?.messages.length) { toast("這個對話還沒有內容"); return; }
  downloadFile(
    `solix-${formatSafeFilename(conv.title)}.json`,
    JSON.stringify(conv, null, 2),
    "application/json;charset=utf-8"
  );
  toast("對話已匯出為 JSON");
}

async function copyConversation(conv) {
  if (!conv?.messages.length) { toast("這個對話還沒有內容"); return; }
  await copyText(conversationToMarkdown(conv), null);
}

function setupDragAndDrop() {
  const main = document.querySelector(".main");
  if (!main || !els.dropOverlay) return;
  let dragDepth = 0;
  const hasFiles = (e) =>
    Boolean(e.dataTransfer?.types && [...e.dataTransfer.types].includes("Files"));

  main.addEventListener("dragenter", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth++;
    els.dropOverlay.hidden = false;
  });
  main.addEventListener("dragover", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  });
  main.addEventListener("dragleave", (e) => {
    if (!hasFiles(e)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) els.dropOverlay.hidden = true;
  });
  main.addEventListener("drop", async (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    dragDepth = 0;
    els.dropOverlay.hidden = true;
    const files = [...(e.dataTransfer?.files || [])];
    if (!files.length) return;
    for (const file of files.slice(0, 5)) {
      await handleAttachFile(file);
    }
    if (files.length > 5) toast("一次最多附加 5 個檔案");
  });
}

/* ---------- 音樂播放器 ---------- */
function fmtTime(s){ if(!isFinite(s)) return "0:00"; s=Math.max(0,Math.floor(s)); return Math.floor(s/60)+":"+String(s%60).padStart(2,"0"); }
document.addEventListener("click", (e) => {
  const btn = e.target.closest(".mp-play");
  if (!btn) return;
  const box = btn.closest(".music-player");
  const audio = box.querySelector("audio");
  document.querySelectorAll(".music-player audio").forEach((a) => { if (a !== audio) a.pause(); });
  if (audio.paused) audio.play(); else audio.pause();
});
document.addEventListener("timeupdate", (e) => {
  const audio = e.target;
  if (!audio.classList || audio.tagName !== "AUDIO") return;
  const box = audio.closest(".music-player"); if (!box) return;
  box.querySelector(".mp-time").textContent = fmtTime(audio.currentTime) + " / " + fmtTime(audio.duration);
  const pct = audio.duration ? (audio.currentTime / audio.duration) * 100 : 0;
  box.querySelector(".mp-wave").style.setProperty("--pct", pct + "%");
}, true);
document.addEventListener("play", (e) => { const b=e.target.closest?.(".music-player"); if(b){b.classList.add("playing"); b.querySelector(".mp-play").innerHTML=msIcon("pause");} }, true);
document.addEventListener("pause", (e) => { const b=e.target.closest?.(".music-player"); if(b){b.classList.remove("playing"); b.querySelector(".mp-play").innerHTML=msIcon("play");} }, true);
document.addEventListener("loadedmetadata", (e) => { const b=e.target.closest?.(".music-player"); if(b) b.querySelector(".mp-time").textContent = "0:00 / " + fmtTime(e.target.duration); }, true);

/* ---------- 語音輸入 ---------- */

function setupVoiceInput() {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) return;
  els.micBtn.hidden = false;
  els.micBtn.addEventListener("click", () => {
    if (state.recognition) {
      state.recognition.stop();
      return;
    }
    const recognition = new Recognition();
    recognition.lang = "zh-TW";
    toast("語音辨識由瀏覽器提供，音訊可能送到瀏覽器廠商伺服器");
    recognition.interimResults = true;
    const baseText = els.chatInput.value;
    recognition.onresult = (event) => {
      let transcript = "";
      for (const result of event.results) transcript += result[0].transcript;
      els.chatInput.value = (baseText ? `${baseText} ` : "") + transcript;
      autoResizeInput();
    };
    recognition.onend = recognition.onerror = () => {
      state.recognition = null;
      els.micBtn.classList.remove("recording");
    };
    state.recognition = recognition;
    els.micBtn.classList.add("recording");
    try {
      recognition.start();
      toast("請開始說話，再按一次麥克風停止");
    } catch {
      state.recognition = null;
      els.micBtn.classList.remove("recording");
      toast("語音輸入無法啟動");
    }
  });
}


/* ---------- Google 帳號登入（Google Identity Services，免費、免後端） ---------- */

function decodeJwtPayload(token) {
  const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  const json = decodeURIComponent(
    atob(part).split("").map((c) => "%" + c.charCodeAt(0).toString(16).padStart(2, "0")).join("")
  );
  return JSON.parse(json);
}

function renderGoogleUser() {
  let profile = null;
  try { profile = JSON.parse(localStorage.getItem("solix-google-user") || "null"); } catch {}
  if (profile && profile.exp && profile.exp * 1000 < Date.now()) profile = null;
  const signedIn = Boolean(profile);
  els.googleUser.hidden = !signedIn;
  els.googleSignIn.hidden = signedIn;
  if (signedIn) {
    els.googleAvatar.src = profile.picture || "";
    els.googleName.textContent = profile.name || profile.email || "Google 使用者";
    els.googleEmail.textContent = profile.email || "";
  }
  els.googleStatus.textContent = signedIn
    ? `已登入：${profile.email || profile.name || ""}`
    : "尚未登入，可在側邊欄點 Google 登入按鈕。";
}

let googleScriptLoading = null;
function loadGoogleScript() {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (!googleScriptLoading) {
    googleScriptLoading = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.onload = resolve;
      script.onerror = reject;
      document.head.appendChild(script);
    });
  }
  return googleScriptLoading;
}

async function initGoogleSignIn() {
  renderGoogleUser();
  const DEFAULT_GOOGLE_CLIENT_ID = "172990571507-ssvl2hvph469sgdfc5a7jc8q04lha2mo.apps.googleusercontent.com";
  const clientId = (localStorage.getItem("solix-google-client-id") || DEFAULT_GOOGLE_CLIENT_ID).trim();
  els.googleClientId.value = clientId;
  if (!clientId) return;
  try {
    await loadGoogleScript();
    window.google.accounts.id.initialize({
      client_id: clientId,
      callback: (response) => {
        try {
          const p = decodeJwtPayload(response.credential);
          localStorage.setItem("solix-google-user", JSON.stringify({
            name: p.name, email: p.email, picture: p.picture, sub: p.sub, exp: p.exp,
          }));
          renderGoogleUser();
          toast(`已登入 Google：${p.email || p.name || ""}`);
        } catch {
          toast("Google 登入失敗，請再試一次");
        }
      },
    });
    els.googleSignIn.innerHTML = "";
    window.google.accounts.id.renderButton(els.googleSignIn, {
      theme: "outline", size: "large", text: "signin_with", locale: "zh_TW", width: 240,
    });
  } catch {
    els.googleStatus.textContent = "Google 登入元件載入失敗，請檢查網路後重新整理。";
  }
}

/* ---------- 設定 ---------- */

let settingsOpenedAt = 0;
function openSettings(focusSystemPrompt = false) {
  settingsOpenedAt = Date.now();
  closeSidebarMobile();
  els.settingsModal.hidden = false;
  els.settingsModal.style.setProperty("display", "flex", "important");
  if (focusSystemPrompt) {
    setTimeout(() => els.systemPromptInput.focus(), 50);
  }
}
function closeSettings() {
  els.settingsModal.hidden = true;
  els.settingsModal.style.removeProperty("display");
}

/* ---------- 事件綁定 ---------- */

function bindEvents() {
  els.openSidebarBtn.innerHTML = icon("menu");
  els.closeSidebarBtn.innerHTML = icon("x");
  els.exportBtn.innerHTML = icon("download");
  els.newChatBtn2.innerHTML = icon("pen");
  els.plusBtn.innerHTML = icon("plus");
  els.micBtn.innerHTML = icon("mic");
  els.sendBtn.innerHTML = icon("arrowUp");
  els.stopBtn.innerHTML = icon("stop");
  els.closeSettingsBtn.innerHTML = icon("x");
  document.querySelectorAll("[data-icon]").forEach((el) => {
    el.innerHTML = icon(el.dataset.icon);
  });

  els.openSidebarBtn.addEventListener("click", openSidebarMobile);
  els.closeSidebarBtn.addEventListener("click", closeSidebarMobile);
  els.sidebarBackdrop.addEventListener("click", closeSidebarMobile);
  els.newChatBtn.addEventListener("click", () => newConversation());
  els.newProjectBtn.addEventListener("click", () => {
    const name = prompt("專案名稱（例如：工作、SolovWar、學習）");
    if (!name || !name.trim()) return;
    const projects = loadProjects();
    projects.push({ id: "p" + Date.now().toString(36), name: name.trim().slice(0, 40) });
    saveProjects(projects);
    renderSidebar();
    toast("專案已建立，用對話旁的資料夾按鈕把對話移進去");
  });
  els.newChatBtn2.addEventListener("click", () => newConversation());
  els.searchInput.addEventListener("input", renderSidebar);
  els.exportBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    openPopover(els.exportMenu);
  });
  els.exportMenu.addEventListener("click", (e) => e.stopPropagation());
  els.exportMdBtn.addEventListener("click", () => {
    closePopovers();
    exportConversation(activeConv());
  });
  els.exportJsonBtn.addEventListener("click", () => {
    closePopovers();
    exportConversationJson(activeConv());
  });
  els.copyConvBtn.addEventListener("click", () => {
    closePopovers();
    copyConversation(activeConv());
  });

  els.themeBtn.addEventListener("click", () => {
    const current = document.documentElement.dataset.theme;
    applyTheme(current === "dark" ? "light" : "dark");
  });
  els.themeSegmented.querySelectorAll("button").forEach((btn) => {
    btn.addEventListener("click", () => applyTheme(btn.dataset.themePref));
  });

  els.plusBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    openPopover(els.plusMenu);
  });
  els.modelBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    renderModelOptions();
    openPopover(els.modelMenu);
  });
  els.plusMenu.addEventListener("click", (e) => e.stopPropagation());
  els.modelMenu.addEventListener("click", (e) => e.stopPropagation());

  els.attachBtn.addEventListener("click", () => {
    closePopovers();
    els.fileInput.click();
  });
  els.photoBtn.addEventListener("click", () => { closePopovers(); els.photoInput.click(); });
  els.photoInput.addEventListener("change", async () => {
    const files = [...(els.photoInput.files || [])];
    els.photoInput.value = "";
    for (const file of files.slice(0, 5)) await handleAttachFile(file);
    if (files.length > 5) toast("一次最多上傳 5 張照片");
  });
  els.fileInput.addEventListener("change", async () => {
    const files = [...(els.fileInput.files || [])];
    els.fileInput.value = "";
    for (const file of files.slice(0, 5)) {
      await handleAttachFile(file);
    }
    if (files.length > 5) toast("一次最多附加 5 個檔案");
  });
  els.systemPromptBtn.addEventListener("click", () => {
    closePopovers();
    openSettings(true);
  });
  els.genSettingsBtn.addEventListener("click", () => {
    closePopovers();
    openSettings();
  });

  els.loadBtn.addEventListener("click", loadSelectedModel);
  els.loadBannerBtn.addEventListener("click", loadSelectedModel);
  els.unloadBtn.addEventListener("click", () =>
    unloadModel("模型已卸載，重新載入會使用瀏覽器快取")
  );
  els.clearCacheBtn.addEventListener("click", async () => {
    if (state.loading || state.generating) return;
    if (!confirm("清除已下載的模型快取？下次載入需要重新下載。")) return;
    unloadModel();
    try {
      const keys = await caches.keys();
      const modelCaches = keys.filter((k) => /transformers/i.test(k));
      await Promise.all(modelCaches.map((k) => caches.delete(k)));
      toast(modelCaches.length ? "模型快取已清除" : "沒有找到模型快取");
    } catch (err) {
      toast(`清除快取失敗：${err.message || err}`);
    }
    updateModelUI();
  });

  els.composer.addEventListener("submit", (e) => {
    e.preventDefault();
    const text = els.chatInput.value;
    if (!text.trim() && !state.attachments.length) return;
    els.chatInput.value = "";
    autoResizeInput();
    sendMessage(text);
  });
  els.chatInput.addEventListener("input", autoResizeInput);
  els.chatInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && !e.isComposing && e.keyCode !== 229) {
      e.preventDefault();
      els.composer.requestSubmit();
    }
  });
  els.stopBtn.addEventListener("click", () => {
    // 音樂／生圖生成無法中止，不要顯示「正在停止生成…」假象
    const genModel = state.selectedId === "api" ? null : modelById(state.loadedId);
    if (state.generating && (genModel?.isMusic || genModel?.isImage)) return;
    if (state.apiAbort) {
      state.apiAbort.abort();
    } else {
      state.worker?.postMessage({ type: "stop" });
    }
    toast("正在停止生成…");
  });

  els.apiPreset.addEventListener("change", () => {
    const preset = API_PRESETS[els.apiPreset.value];
    if (!preset) return;
    els.apiType.value = preset.type;
    if (preset.baseUrl) els.apiBaseUrl.value = preset.baseUrl;
    if (preset.model && !els.apiModel.value.trim()) {
      els.apiModel.value = preset.model;
    }
  });
  els.apiTestBtn.addEventListener("click", testApiConnection);
  els.apiSaveBtn.addEventListener("click", saveApiSettings);
  els.apiClearBtn.addEventListener("click", clearApiSettings);

  els.messages.addEventListener("click", (e) => {
    const copyBtn = e.target.closest(".code-copy");
    if (copyBtn) {
      const code = copyBtn.closest(".code-block")?.querySelector("code")?.textContent || "";
      copyText(code, null);
      copyBtn.textContent = "已複製";
      setTimeout(() => (copyBtn.textContent = "複製"), 1400);
    }
  });

  els.openSettingsBtn.addEventListener("click", () => openSettings());
  els.closeSettingsBtn.addEventListener("click", closeSettings);
  // 不用點背景關閉（iOS 主畫面模式的延遲 click 會誤關），只用右上 × 關閉

  els.tempInput.addEventListener("input", () => {
    els.tempOut.textContent = Number(els.tempInput.value).toFixed(1);
    localStorage.setItem("solix-temp", els.tempInput.value);
  });
  els.maxTokensInput.addEventListener("change", () => {
    localStorage.setItem("solix-max-tokens", els.maxTokensInput.value);
  });
  els.idleUnloadInput.addEventListener("change", () => {
    localStorage.setItem("solix-idle-unload", els.idleUnloadInput.checked ? "1" : "0");
    scheduleIdleUnload();
  });
  els.webSearchInput.addEventListener("change", () => {
    localStorage.setItem("solix-web-search", els.webSearchInput.checked ? "1" : "0");
  });
  els.skillImportBtn.addEventListener("click", () => els.skillFileInput.click());
  els.skillFileInput.addEventListener("change", async () => {
    const f = els.skillFileInput.files?.[0];
    els.skillFileInput.value = "";
    if (f) { try { await importSkillFile(f); } catch (e) { toast("匯入技能失敗：" + e.message); } }
  });
  els.skillFromReplyBtn.addEventListener("click", () => {
    const conv = activeConv();
    const last = [...(conv?.messages || [])].reverse().find((m) => m.role === "assistant");
    if (!last) { toast("還沒有 AI 回覆可匯入"); return; }
    addSkill(parseSkillText(last.content, "AI 製作的技能"));
  });
  els.skillMakeBtn.addEventListener("click", () => {
    const want = els.skillMakeInput.value.trim();
    if (!want) { toast("先描述想要的技能"); return; }
    closeSettings();
    sendMessage(`請幫我製作一個 .skill 技能包，技能需求：${want}\n只輸出技能包內容，格式如下，不要加其他說明：\n---\nname: 技能名稱\ndescription: 一句話說明\n---\n\n# 技能名稱\n\n## 何時使用\n...\n\n## 做法\n1. ...`);
  });
  els.imageBackendInput.addEventListener("change", () => {
    localStorage.setItem("solix-image-backend", els.imageBackendInput.value);
  });
  els.imageEndpointInput.addEventListener("change", () => {
    localStorage.setItem("solix-image-endpoint", els.imageEndpointInput.value.trim());
  });
  const saveSolovServer = () => {
    localStorage.setItem("solix-solov-server", JSON.stringify({
      allModels: els.serverAllInput.checked,
      modelName: els.serverModelInput.value.trim(),
      endpoint: els.solovEndpointInput.value.trim().replace(/\/$/, ""),
      apiKey: els.solovApiKeyInput.value.trim(),
    }));
    updateModelUI();
  };
  els.solovEndpointInput.addEventListener("change", saveSolovServer);
  els.solovApiKeyInput.addEventListener("change", saveSolovServer);
  els.serverAllInput.addEventListener("change", saveSolovServer);
  els.serverModelInput.addEventListener("change", saveSolovServer);
  els.solovGenKeyBtn.addEventListener("click", () => {
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    els.solovApiKeyInput.value = "solov-" + [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
    saveSolovServer();
    toast("已建立新的 API key，記得把同一把填到你伺服器的啟動指令");
  });
  els.solovCopyKeyBtn.addEventListener("click", async () => {
    if (!els.solovApiKeyInput.value) { toast("先建立 API key"); return; }
    try { await navigator.clipboard.writeText(els.solovApiKeyInput.value); toast("API key 已複製"); }
    catch { toast("複製失敗，請手動選取複製"); }
  });
  els.solovTestBtn.addEventListener("click", async () => {
    const c = solovServerConfig();
    if (!c.endpoint) { els.solovConnStatus.textContent = "尚未填端點：先在電腦跑啟動腳本，把 tunnel 位址填到上面。"; return; }
    els.solovConnStatus.textContent = "連線測試中…";
    const t0 = performance.now();
    try {
      const base = c.endpoint.replace(/\/$/, "").replace(/\/v1(\/chat\/completions)?$/, "");
      const res = await fetch(base + "/v1/models", { headers: c.apiKey ? { Authorization: "Bearer " + c.apiKey } : {} });
      const ms = Math.round(performance.now() - t0);
      els.solovConnStatus.textContent = res.ok ? `連線成功，延遲約 ${ms} ms，可以開始聊天了。`
        : `伺服器有回應但狀態 ${res.status}（延遲 ${ms} ms）：多半是 API key 不一致，確認網站與啟動指令同一把。`;
    } catch { els.solovConnStatus.textContent = "連不上：確認電腦腳本還在跑、tunnel 位址沒過期（重啟腳本會換新位址）。"; }
  });
  const saveSolo = () => { localStorage.setItem("solix-solo", JSON.stringify({ tempo: +els.soloTempoInput.value, len: +els.soloLenInput.value, timbre: els.soloTimbreInput.value }));
    els.soloTempoOut.textContent = els.soloTempoInput.value + "%"; els.soloLenOut.textContent = els.soloLenInput.value + " 秒"; };
  [els.soloTempoInput, els.soloLenInput, els.soloTimbreInput].forEach((el) => el.addEventListener("input", saveSolo));
  els.ragImportBtn.addEventListener("click", () => els.ragFileInput.click());
  els.ragFileInput.addEventListener("change", async () => {
    for (const f of [...els.ragFileInput.files].slice(0, 20)) {
      const text = (await f.text()).slice(0, 200000);
      await ragPut({ name: f.name, text, ts: Date.now() });
    }
    els.ragFileInput.value = ""; await loadRagDocs(); toast("來源已加入，AI 回答時會先檢索");
  });
  els.sourceAddTextBtn.addEventListener("click", async () => {
    const text = els.sourceTextInput.value.trim();
    if (!text) { toast("先貼上來源內容"); return; }
    await ragPut({ name: els.sourceTitleInput.value.trim() || "貼上文字", text: text.slice(0, 200000), kind: "文字", enabled: true, ts: Date.now() });
    els.sourceTitleInput.value = ""; els.sourceTextInput.value = "";
    await loadRagDocs(); toast("文字來源已加入");
  });
  els.sourceAddUrlBtn.addEventListener("click", async () => {
    const url = els.sourceUrlInput.value.trim();
    if (!/^https?:\/\//.test(url)) { toast("請填完整網址（https:// 開頭）"); return; }
    els.ragStatus.textContent = "抓取網頁中…";
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(String(res.status));
      const html = await res.text();
      const doc = new DOMParser().parseFromString(html, "text/html");
      doc.querySelectorAll("script,style,noscript,nav,footer,header").forEach((n) => n.remove());
      const text = (doc.body?.innerText || "").replace(/\n{3,}/g, "\n\n").trim().slice(0, 200000);
      if (text.length < 50) throw new Error("empty");
      await ragPut({ name: doc.title || url, text, kind: "網頁", enabled: true, ts: Date.now() });
      els.sourceUrlInput.value = ""; await loadRagDocs(); toast("網頁來源已加入");
    } catch { els.ragStatus.textContent = "抓不到這個網頁（網站擋跨站抓取或內容太少），請複製文字改用「貼上文字來源」。"; }
  });
  if (location.hostname === "c112a002.github.io") {
    setTimeout(() => toast("Solix AI 已搬家到 solix-49b.pages.dev，之後更新都在新站"), 1200);
  }
  if (localStorage.getItem("solix-loading-marker")) {
    localStorage.removeItem("solix-loading-marker");
    setTimeout(() => toast("上次載入模型未完成（可能記憶體不足），建議改選更小的模型"), 800);
  }
  navigator.storage?.persist?.().catch(() => {});
  els.ragClearBtn.addEventListener("click", async () => { await ragClear(); await loadRagDocs(); toast("本機文件庫已清空"); });
  els.copyMdBtn.addEventListener("click", async () => {
    const conv = activeConv(); if (!conv) return;
    const md = conv.messages.map((m) => `## ${m.role === "user" ? "你" : "Solix AI"}\n\n${cleanDisplayText(m)}`).join("\n\n");
    try { await navigator.clipboard.writeText(md); toast("已複製 Markdown，可貼到任何地方分享"); } catch { toast("複製失敗"); }
  });
  els.exportHtmlBtn.addEventListener("click", () => {
    const conv = activeConv(); if (!conv) return;
    const body = conv.messages.map((m) => `<h2>${m.role === "user" ? "你" : "Solix AI"}</h2><div>${escapeHtml(cleanDisplayText(m)).replace(/\n/g, "<br>")}</div>`).join("");
    const blob = new Blob([`<!DOCTYPE html><html lang="zh-Hant"><meta charset="utf-8"><title>${escapeHtml(conv.title || "Solix 對話")}</title><body style="font-family:system-ui;max-width:760px;margin:24px auto;padding:0 16px;line-height:1.7">${body}</body></html>`], { type: "text/html" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "solix-chat.html"; a.click();
  });
  els.googleClientSaveBtn.addEventListener("click", () => {
    const id = els.googleClientId.value.trim();
    if (id && !id.endsWith(".apps.googleusercontent.com")) {
      toast("Client ID 格式看起來不對，應以 .apps.googleusercontent.com 結尾");
      return;
    }
    if (id) localStorage.setItem("solix-google-client-id", id);
    else localStorage.removeItem("solix-google-client-id");
    toast(id ? "已儲存 Google Client ID" : "已清除 Google Client ID");
    initGoogleSignIn();
  });
  els.googleSignOutBtn.addEventListener("click", () => {
    localStorage.removeItem("solix-google-user");
    window.google?.accounts?.id?.disableAutoSelect?.();
    renderGoogleUser();
    toast("已登出 Google 帳號");
  });
  els.removeDeviceLimitInput.addEventListener("change", () => {
    if (els.removeDeviceLimitInput.checked) {
      const ok = window.confirm(
        "警告：移除裝置限制後，手機將可載入筆電限定 AI（1.5B～4B，約 1～3 GB）。\n\n" +
        "這些模型可能造成記憶體不足、瀏覽器或 App 閃退、裝置發熱與耗電大幅增加，載入也可能失敗。\n\n確定要移除裝置限制嗎？"
      );
      if (!ok) {
        els.removeDeviceLimitInput.checked = false;
        return;
      }
    }
    state.removeDeviceLimit = els.removeDeviceLimitInput.checked;
    localStorage.setItem("solix-remove-device-limit", state.removeDeviceLimit ? "1" : "0");
    renderModelOptions();
    updateModelUI();
    toast(state.removeDeviceLimit ? "已移除裝置限制，筆電限定 AI 已解鎖" : "已恢復裝置限制");
  });
  els.systemPromptInput.addEventListener("input", () => {
    localStorage.setItem("solix-system-prompt", els.systemPromptInput.value);
    syncPromptPresetActive();
  });

  els.exportAllBtn.addEventListener("click", () => {
    if (!state.conversations.length) { toast("尚無對話可匯出"); return; }
    downloadFile(
      "solix-conversations.json",
      JSON.stringify(state.conversations, null, 2),
      "application/json;charset=utf-8"
    );
    toast("全部對話已匯出");
  });
  els.importBtn.addEventListener("click", () => els.importInput.click());
  els.importInput.addEventListener("change", async () => {
    const file = els.importInput.files[0];
    els.importInput.value = "";
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const items = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === "object"
          ? [parsed]
          : null;
      if (!items) throw new Error("格式不符");
      const valid = items.filter(
        (c) => c && Array.isArray(c.messages) && typeof c.title === "string"
      );
      if (!valid.length) throw new Error("沒有可匯入的對話");
      const existingIds = new Set(state.conversations.map((c) => c.id));
      for (const conv of valid) {
        if (!conv.id || existingIds.has(conv.id)) {
          conv.id = `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
        }
        existingIds.add(conv.id);
        conv.createdAt = conv.createdAt || Date.now();
        conv.updatedAt = conv.updatedAt || Date.now();
        state.conversations.push(conv);
      }
      state.conversations.sort((a, b) => b.updatedAt - a.updatedAt);
      saveConversations();
      renderSidebar();
      toast(`已匯入 ${valid.length} 個對話`);
    } catch {
      toast("匯入失敗：檔案格式不正確");
    }
  });
  els.clearAllBtn.addEventListener("click", () => {
    if (state.generating) { toast("生成中，請先停止"); return; }
    if (!confirm("刪除全部對話？此動作無法復原。")) return;
    state.conversations = [];
    state.activeId = null;
    saveConversations();
    closeSettings();
    newConversation({ focus: false });
    toast("全部對話已刪除");
  });

  document.addEventListener("keydown", (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && e.shiftKey && e.key.toLowerCase() === "o") {
      e.preventDefault();
      newConversation();
    } else if (mod && e.key.toLowerCase() === "k") {
      e.preventDefault();
      openSidebarMobile();
      els.searchInput.focus();
    } else if (e.key === "Escape") {
      if (!els.settingsModal.hidden) closeSettings();
      else if (!els.plusMenu.hidden || !els.modelMenu.hidden || !els.exportMenu.hidden) closePopovers();
      else closeSidebarMobile();
    }
  });

  const updateNet = () => {
    els.netText.textContent = navigator.onLine ? "" : "離線";
  };
  window.addEventListener("online", updateNet);
  window.addEventListener("offline", updateNet);
  updateNet();
}

/* ---------- PWA ---------- */

let installPrompt = null;
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  installPrompt = e;
  els.installBtn.hidden = false;
});
els.installBtn.addEventListener("click", async () => {
  if (!installPrompt) return;
  installPrompt.prompt();
  await installPrompt.userChoice.catch(() => null);
  installPrompt = null;
  els.installBtn.hidden = true;
});

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

/* ---------- 初始化 ---------- */

function renderSuggestions() {
  els.suggestions.innerHTML = "";
  for (const s of SUGGESTIONS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "suggestion";
    btn.innerHTML = `<span class="btn-icon">${icon(s.icon)}</span>
      <span><strong></strong><small></small></span>`;
    btn.querySelector("strong").textContent = s.title;
    btn.querySelector("small").textContent = s.sub;
    btn.addEventListener("click", () => sendMessage(s.prompt));
    els.suggestions.appendChild(btn);
  }
}

function syncPromptPresetActive() {
  if (!els.promptPresets) return;
  const current = els.systemPromptInput.value.trim();
  els.promptPresets.querySelectorAll(".preset-chip").forEach((chip) => {
    chip.classList.toggle("active", chip.dataset.prompt === current);
  });
}

function renderPromptPresets() {
  if (!els.promptPresets) return;
  els.promptPresets.innerHTML = "";
  for (const preset of PROMPT_PRESETS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "preset-chip";
    btn.textContent = preset.label;
    btn.dataset.prompt = preset.prompt;
    btn.title = preset.prompt || "使用目前模型的預設系統提示";
    btn.addEventListener("click", () => {
      els.systemPromptInput.value = preset.prompt;
      localStorage.setItem("solix-system-prompt", preset.prompt);
      syncPromptPresetActive();
      toast(preset.prompt ? `已套用「${preset.label}」提示範本` : "已恢復模型預設系統提示");
    });
    els.promptPresets.appendChild(btn);
  }
  syncPromptPresetActive();
}

function restoreSettings() {
  applyTheme(localStorage.getItem("solix-theme") || "system");
  const temp = localStorage.getItem("solix-temp");
  if (temp !== null) {
    els.tempInput.value = temp;
    els.tempOut.textContent = Number(temp).toFixed(1);
  }
  const max = localStorage.getItem("solix-max-tokens");
  if (max && [...els.maxTokensInput.options].some((o) => o.value === max)) {
    els.maxTokensInput.value = max;
  }
  const idle = localStorage.getItem("solix-idle-unload");
  if (idle !== null) els.idleUnloadInput.checked = idle === "1";
  els.removeDeviceLimitInput.checked = state.removeDeviceLimit;
  els.webSearchInput.checked = localStorage.getItem("solix-web-search") !== "0";
  els.imageBackendInput.value = localStorage.getItem("solix-image-backend") || "pollinations";
  els.imageEndpointInput.value = localStorage.getItem("solix-image-endpoint") || "";
  { const q = new URLSearchParams(location.search);
    if (q.get("solov_endpoint")) { const prev = solovServerConfig(); localStorage.setItem("solix-solov-server", JSON.stringify({ ...prev, endpoint: q.get("solov_endpoint"), apiKey: q.get("solov_key") || prev.apiKey || "" })); }
    const c = solovServerConfig(); els.solovEndpointInput.value = c.endpoint || ""; els.solovApiKeyInput.value = c.apiKey || ""; els.serverAllInput.checked = Boolean(c.allModels); els.serverModelInput.value = c.modelName || "";
    if (q.get("solov_endpoint")) toast("已自動填入 Solov AI v2 伺服器端點"); }
  { const s = JSON.parse(localStorage.getItem("solix-solo") || "{}");
    els.soloTempoInput.value = s.tempo || 100; els.soloLenInput.value = s.len || 30; els.soloTimbreInput.value = s.timbre || "auto";
    els.soloTempoOut.textContent = els.soloTempoInput.value + "%"; els.soloLenOut.textContent = els.soloLenInput.value + " 秒"; }
  loadRagDocs();
  els.systemPromptInput.value = localStorage.getItem("solix-system-prompt") || "";
  syncPromptPresetActive();
}


/* ---------- 技能 (.skill) ---------- */
function loadSkills() {
  try { return JSON.parse(localStorage.getItem("solix-skills") || "[]"); } catch { return []; }
}
function saveSkills(list) { localStorage.setItem("solix-skills", JSON.stringify(list)); }
function parseSkillText(text, fallbackName) {
  let name = fallbackName || "未命名技能", description = "", body = text.trim();
  const fm = body.match(/^---\n([\s\S]*?)\n---\n?/);
  if (fm) {
    for (const line of fm[1].split("\n")) {
      const m = line.match(/^(name|description)\s*:\s*(.+)$/);
      if (m) { if (m[1] === "name") name = m[2].trim(); else description = m[2].trim(); }
    }
    body = body.slice(fm[0].length).trim();
  }
  const h1 = body.match(/^#\s+(.+)$/m);
  if (h1 && name === (fallbackName || "未命名技能")) name = h1[1].trim();
  return { id: Date.now() + "-" + Math.random().toString(36).slice(2, 7), name, description, body, enabled: true };
}
function addSkill(skill) {
  const list = loadSkills();
  list.push(skill); saveSkills(list); renderSkills();
  toast(`技能「${skill.name}」已匯入並啟用`);
}
function renderSkills() {
  const list = loadSkills();
  els.skillList.innerHTML = list.length ? "" : '<p class="hint">尚未匯入技能。</p>';
  for (const sk of list) {
    const row = document.createElement("div"); row.className = "skill-row";
    const label = document.createElement("label"); label.className = "check-field";
    const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = sk.enabled;
    cb.addEventListener("change", () => {
      const l = loadSkills(); const t = l.find((x) => x.id === sk.id);
      if (t) { t.enabled = cb.checked; saveSkills(l); }
    });
    const span = document.createElement("span");
    span.textContent = sk.description ? `${sk.name} — ${sk.description}` : sk.name;
    label.append(cb, span);
    const exp = document.createElement("button"); exp.type = "button"; exp.className = "ghost-btn"; exp.textContent = "匯出";
    exp.addEventListener("click", () => {
      const md = `---\nname: ${sk.name}\ndescription: ${sk.description || ""}\n---\n\n${sk.body}\n`;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([md], { type: "text/markdown" }));
      a.download = `${sk.name}.skill.md`; a.click(); URL.revokeObjectURL(a.href);
    });
    const del = document.createElement("button"); del.type = "button"; del.className = "ghost-btn"; del.textContent = "刪除";
    del.addEventListener("click", () => { saveSkills(loadSkills().filter((x) => x.id !== sk.id)); renderSkills(); });
    row.append(label, exp, del);
    els.skillList.appendChild(row);
  }
}
async function importSkillFile(file) {
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".zip") || lower.endsWith(".skill")) {
    const buf = new Uint8Array(await file.arrayBuffer());
    if (buf[0] === 0x50 && buf[1] === 0x4b) { // zip
      const fflate = await import("https://cdn.jsdelivr.net/npm/fflate@0.8.2/esm/browser.js");
      const entries = fflate.unzipSync(buf);
      const key = Object.keys(entries).find((k) => /(^|\/)SKILL\.md$/i.test(k)) ||
                  Object.keys(entries).find((k) => k.toLowerCase().endsWith(".md"));
      if (!key) { toast("技能包裡找不到 SKILL.md"); return; }
      addSkill(parseSkillText(new TextDecoder().decode(entries[key]), file.name.replace(/\.(skill|zip)$/i, "")));
      return;
    }
  }
  const text = await file.text();
  if (lower.endsWith(".json")) {
    try {
      const j = JSON.parse(text);
      addSkill({ id: Date.now() + "", name: j.name || file.name, description: j.description || "",
                 body: j.body || j.content || j.instructions || text, enabled: true });
      return;
    } catch {}
  }
  addSkill(parseSkillText(text, file.name.replace(/\.[^.]+$/, "")));
}

bindEvents();
renderSkills();
initGoogleSignIn();
restoreSettings();
renderPromptPresets();
loadApiSettings();
loadConversations();
if (!state.activeId) {
  state.conversations.unshift({
    id: `c${Date.now().toString(36)}`,
    title: "新對話",
    createdAt: Date.now(),
    updatedAt: Date.now(),
    messages: [],
  });
  state.activeId = state.conversations[0].id;
}
renderSuggestions();
renderSidebar();
renderMessages();
autoResizeInput();
setupDragAndDrop();
setupVoiceInput();
detectDevice();
