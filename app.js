// Solix AI 主程式：裝置偵測、模型選擇、聊天介面
// 推理本身在 worker.js 執行（Transformers.js + WebGPU/WASM），對話不離開裝置。

const MODELS = [
  {
    id: "smol135",
    name: "SmolLM2-135M",
    tag: "最輕量",
    modelId: "HuggingFaceTB/SmolLM2-135M-Instruct",
    desc: "下載最小、速度最快，適合低階手機先試水溫。以英文為主，中文能力有限。",
    params: "135M 參數",
    webgpuDtype: "q4",
    wasmDtype: "q8",
    sizeWebgpu: "約 184 MB",
    sizeWasm: "約 139 MB",
    lang: "英文為主",
    system:
      "You are Solix AI, a helpful assistant running entirely on the user's device. Answer concisely. If the user writes in Traditional Chinese, reply in Traditional Chinese as best you can. If you are unsure, say so instead of making things up.",
  },
  {
    id: "smol360",
    name: "SmolLM2-360M",
    tag: "輕量平衡",
    modelId: "HuggingFaceTB/SmolLM2-360M-Instruct",
    desc: "體積與品質的平衡點，手機上相對順暢。以英文為主，簡單中文可試。",
    params: "360M 參數",
    webgpuDtype: "q4",
    wasmDtype: "q8",
    sizeWebgpu: "約 390 MB",
    sizeWasm: "約 367 MB",
    lang: "英文為主",
    system:
      "You are Solix AI, a helpful assistant running entirely on the user's device. Answer concisely. If the user writes in Traditional Chinese, reply in Traditional Chinese as best you can. If you are unsure, say so instead of making things up.",
  },
  {
    id: "qwen05",
    name: "Qwen2.5-0.5B",
    tag: "中文推薦",
    modelId: "onnx-community/Qwen2.5-0.5B-Instruct",
    desc: "中文表現明顯較好，適合繁體中文問答、摘要與翻譯。下載較大，建議有 WebGPU 或中高階裝置。",
    params: "0.5B 參數",
    webgpuDtype: "q4",
    wasmDtype: "q8",
    sizeWebgpu: "約 786 MB",
    sizeWasm: "約 512 MB",
    lang: "中文較佳",
    system:
      "你是 Solix AI，一個完全在使用者裝置上執行的助理。請用繁體中文簡潔、清楚地回答；不確定時直接說明，不要捏造事實。",
  },
  {
    id: "qwen15",
    name: "Qwen2.5-1.5B",
    tag: "進階",
    modelId: "onnx-community/Qwen2.5-1.5B-Instruct",
    desc: "四個模型裡最聰明、中文最好，但下載超過 1 GB，只建議旗艦手機或電腦使用。",
    params: "1.5B 參數",
    webgpuDtype: "q4f16",
    webgpuDtypeNoF16: "q4",
    wasmDtype: "uint8",
    sizeWebgpu: "約 1.1～1.7 GB",
    sizeWasm: "約 1.5 GB",
    lang: "中文最佳",
    system:
      "你是 Solix AI，一個完全在使用者裝置上執行的助理。請用繁體中文簡潔、清楚地回答；不確定時直接說明，不要捏造事實。",
  },
];

const $ = (id) => document.getElementById(id);
const els = {
  netBadge: $("netBadge"),
  installBtn: $("installBtn"),
  backendBadge: $("backendBadge"),
  devBackend: $("devBackend"),
  devWebgpu: $("devWebgpu"),
  devMemory: $("devMemory"),
  devCores: $("devCores"),
  recommendText: $("recommendText"),
  modelList: $("modelList"),
  loadSummary: $("loadSummary"),
  loadStatus: $("loadStatus"),
  progressBar: $("progressBar"),
  progressText: $("progressText"),
  loadBtn: $("loadBtn"),
  unloadBtn: $("unloadBtn"),
  clearCacheBtn: $("clearCacheBtn"),
  chatLog: $("chatLog"),
  chatForm: $("chatForm"),
  chatInput: $("chatInput"),
  sendBtn: $("sendBtn"),
  stopBtn: $("stopBtn"),
  clearChatBtn: $("clearChatBtn"),
  genStats: $("genStats"),
  tempInput: $("tempInput"),
  tempOut: $("tempOut"),
  maxTokensInput: $("maxTokensInput"),
  idleUnloadInput: $("idleUnloadInput"),
};

const state = {
  webgpu: false,
  shaderF16: false,
  deviceMemory: null,
  selectedId: null,
  loadedId: null,
  loadedDevice: null,
  loadedDtype: null,
  loading: false,
  generating: false,
  worker: null,
  history: [], // {role, content}，只存在記憶體，重新整理即消失
  currentBubble: null,
  currentText: "",
  idleTimer: null,
};

function modelById(id) {
  return MODELS.find((m) => m.id === id);
}

function plannedBackend(model) {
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

/* ---------- 裝置偵測與推薦 ---------- */

async function detectDevice() {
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
    els.backendBadge.textContent = "WebGPU 加速";
    els.backendBadge.className = "badge badge-gpu";
  } else {
    els.devWebgpu.textContent = "不支援";
    els.devBackend.textContent = "WASM（CPU，較慢）";
    els.backendBadge.textContent = "CPU 模式";
    els.backendBadge.className = "badge badge-warn";
  }

  // 依裝置能力給預設選擇，使用者隨時可改
  let recommended;
  let reason;
  if (state.deviceMemory !== null && state.deviceMemory <= 2) {
    recommended = "smol135";
    reason = "偵測到裝置記憶體較小，預設選最輕量的 SmolLM2-135M，避免分頁被系統關閉。";
  } else if (state.webgpu && (state.deviceMemory === null || state.deviceMemory >= 6)) {
    recommended = "qwen05";
    reason = "你的裝置支援 WebGPU，預設選中文表現較好的 Qwen2.5-0.5B；想更快載入可改選 SmolLM2 系列。";
  } else if (state.webgpu) {
    recommended = "smol360";
    reason = "你的裝置支援 WebGPU 但記憶體可能有限，預設選輕量平衡的 SmolLM2-360M；中文需求高可改選 Qwen2.5-0.5B。";
  } else {
    recommended = "smol360";
    reason = "此瀏覽器沒有 WebGPU，將用 CPU（WASM）執行，預設選較輕的 SmolLM2-360M；中文需求高可改選 Qwen2.5-0.5B，但會更慢。";
  }
  els.recommendText.textContent = reason;

  const saved = localStorage.getItem("solix-model");
  selectModel(modelById(saved) ? saved : recommended, { silent: true });
  renderModels();
  updateLoadPanel();
}

/* ---------- 模型卡片 ---------- */

function renderModels() {
  els.modelList.innerHTML = "";
  for (const model of MODELS) {
    const plan = plannedBackend(model);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "model-card";
    btn.setAttribute("role", "radio");
    btn.setAttribute("aria-checked", String(model.id === state.selectedId));
    btn.disabled = state.loading || state.generating;
    btn.innerHTML = `
      <span class="model-top">
        <span class="model-name"></span>
        <span class="model-tag"></span>
      </span>
      <span class="model-desc"></span>
      <span class="model-meta">
        <span>${model.params}</span>
        <span>${model.lang}</span>
        <span>下載 ${plan.size}</span>
        <span>${plan.label}</span>
      </span>`;
    btn.querySelector(".model-name").textContent = model.name;
    btn.querySelector(".model-tag").textContent = model.tag;
    btn.querySelector(".model-desc").textContent = model.desc;
    btn.addEventListener("click", () => selectModel(model.id));
    els.modelList.appendChild(btn);
  }
}

function selectModel(id, { silent = false } = {}) {
  state.selectedId = id;
  localStorage.setItem("solix-model", id);
  renderModels();
  updateLoadPanel();
  if (!silent && state.loadedId && state.loadedId !== id) {
    setStatus("已切換選擇，按「載入模型」載入新模型（舊模型會先卸載釋放記憶體）。");
  }
}

function updateLoadPanel() {
  const model = modelById(state.selectedId);
  if (!model) return;
  const plan = plannedBackend(model);
  if (state.loadedId === model.id) {
    els.loadSummary.textContent = `${model.name} 已載入（${state.loadedDevice === "webgpu" ? "WebGPU" : "WASM"} · ${state.loadedDtype}）`;
    els.loadBtn.textContent = "重新載入";
  } else {
    els.loadSummary.textContent = `將載入 ${model.name}（${plan.label}，下載 ${plan.size}）`;
    els.loadBtn.textContent = "載入模型";
  }
  els.loadBtn.disabled = state.loading || state.generating;
  els.unloadBtn.disabled = !state.loadedId || state.loading || state.generating;
  const chatReady = Boolean(state.loadedId) && !state.loading;
  els.chatInput.disabled = !chatReady || state.generating;
  els.sendBtn.disabled = !chatReady || state.generating;
  els.chatInput.placeholder = chatReady
    ? "輸入訊息…（Enter 送出，Shift+Enter 換行）"
    : "先載入模型後就能聊天…";
}

function setStatus(text) {
  els.loadStatus.textContent = text;
}

function setProgress(percent, text) {
  els.progressBar.style.width = `${Math.max(0, Math.min(100, percent))}%`;
  els.progressText.textContent = text || "";
}

/* ---------- Worker 管理 ---------- */

function ensureWorker() {
  if (state.worker) return state.worker;
  const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
  worker.addEventListener("message", onWorkerMessage);
  worker.addEventListener("error", (err) => {
    onWorkerError(err.message || "Worker 發生錯誤");
  });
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

function onWorkerMessage(event) {
  const msg = event.data || {};
  if (msg.type === "progress") {
    const fileName = msg.file ? msg.file.split("/").pop() : "";
    setProgress(
      msg.percent,
      msg.total > 0
        ? `下載中 ${formatMB(msg.loaded)} / ${formatMB(msg.total)}（${msg.percent.toFixed(0)}%）${fileName ? ` · ${fileName}` : ""}`
        : "準備下載模型…"
    );
    setStatus("正在下載並初始化模型，第一次會比較久，請保持分頁開啟…");
  } else if (msg.type === "fallback") {
    setStatus(msg.message);
  } else if (msg.type === "loaded") {
    state.loading = false;
    state.loadedId = state.selectedId;
    state.loadedDevice = msg.device;
    state.loadedDtype = msg.dtype;
    setProgress(100, "模型已就緒");
    setStatus(
      msg.fellBack
        ? "WebGPU 載入失敗，已改用 CPU（WASM）載入完成，生成速度會慢一些。現在可以聊天了。"
        : "載入完成，現在可以聊天了。模型已快取，之後開啟會快很多。"
    );
    renderModels();
    updateLoadPanel();
    scheduleIdleUnload();
    els.chatInput.focus({ preventScroll: true });
  } else if (msg.type === "token") {
    state.currentText += msg.text;
    if (state.currentBubble) {
      state.currentBubble.textContent = state.currentText;
      scrollChatToBottom();
    }
  } else if (msg.type === "done") {
    finishGeneration(msg);
  } else if (msg.type === "unloaded") {
    setStatus("模型已卸載，記憶體已釋放。");
  } else if (msg.type === "error") {
    onWorkerError(msg.message, msg.phase);
  }
}

function onWorkerError(message, phase) {
  const wasLoading = state.loading;
  state.loading = false;
  if (state.generating) {
    finishGeneration({ text: state.currentText, error: true });
  }
  if (wasLoading || phase === "load") {
    state.loadedId = null;
    setProgress(0, "");
    setStatus(
      `載入失敗：${message}。常見原因：網路中斷、裝置記憶體不足，或瀏覽器不支援此量化格式。` +
        "可以改選更小的模型（例如 SmolLM2-135M）再試一次。"
    );
  } else {
    els.genStats.textContent = `生成時發生錯誤：${message}`;
  }
  renderModels();
  updateLoadPanel();
}

async function loadSelectedModel() {
  const model = modelById(state.selectedId);
  if (!model || state.loading || state.generating) return;
  if (!navigator.onLine) {
    setStatus("目前離線：只有之前下載並快取過的模型能載入，正在嘗試從快取載入…");
  }
  state.loading = true;
  state.loadedId = null;
  setProgress(0, "準備中…");
  setStatus(`正在載入 ${model.name}…`);
  renderModels();
  updateLoadPanel();

  const plan = plannedBackend(model);
  ensureWorker().postMessage({
    type: "load",
    modelId: model.modelId,
    device: plan.device,
    dtype: plan.dtype,
    fallbackDtype: model.wasmDtype,
  });
}

function unloadModel(reason) {
  killWorker();
  state.loading = false;
  setProgress(0, "");
  setStatus(reason || "模型已卸載，記憶體已釋放。重新載入會使用瀏覽器快取，不需重新下載。");
  renderModels();
  updateLoadPanel();
}

function scheduleIdleUnload() {
  clearTimeout(state.idleTimer);
  if (!els.idleUnloadInput.checked || !state.loadedId) return;
  state.idleTimer = setTimeout(() => {
    if (!state.generating && !state.loading && state.loadedId) {
      unloadModel("閒置超過 10 分鐘，已自動卸載模型釋放記憶體。按「載入模型」即可用快取快速恢復。");
    }
  }, 10 * 60 * 1000);
}

/* ---------- 聊天 ---------- */

function scrollChatToBottom() {
  els.chatLog.scrollTop = els.chatLog.scrollHeight;
}

function addMessage(role, text) {
  const wrap = document.createElement("div");
  wrap.className = `msg msg-${role}`;
  const meta = document.createElement("div");
  meta.className = "msg-meta";
  const who = document.createElement("span");
  who.textContent = role === "user" ? "你" : "Solix AI";
  meta.appendChild(who);
  const body = document.createElement("div");
  body.className = "msg-body";
  body.textContent = text;
  wrap.append(meta, body);
  els.chatLog.appendChild(wrap);
  scrollChatToBottom();
  return { wrap, meta, body };
}

function addCopyButton(meta, getText) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "msg-copy";
  btn.textContent = "複製";
  btn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(getText());
      btn.textContent = "已複製";
      setTimeout(() => (btn.textContent = "複製"), 1500);
    } catch {
      btn.textContent = "複製失敗";
    }
  });
  meta.appendChild(btn);
}

function sendMessage(text) {
  const content = text.trim();
  if (!content || state.generating || !state.loadedId) return;
  const model = modelById(state.loadedId);

  addMessage("user", content);
  state.history.push({ role: "user", content });
  // 只保留最近 10 則，避免上下文太長拖慢小模型、吃記憶體
  state.history = state.history.slice(-10);

  const { meta, body } = addMessage("assistant", "");
  body.classList.add("typing");
  state.currentBubble = body;
  state.currentText = "";
  state.generating = true;
  els.stopBtn.hidden = false;
  els.genStats.textContent = "生成中…（小模型可能需要一點時間）";
  renderModels();
  updateLoadPanel();
  clearTimeout(state.idleTimer);

  ensureWorker().postMessage({
    type: "generate",
    messages: [{ role: "system", content: model.system }, ...state.history],
    maxNewTokens: Number(els.maxTokensInput.value),
    temperature: Number(els.tempInput.value),
  });
}

function finishGeneration({ text, tokenCount, elapsedMs, tokensPerSecond, error }) {
  state.generating = false;
  els.stopBtn.hidden = true;
  const finalText = (text || state.currentText || "").trim();
  if (state.currentBubble) {
    state.currentBubble.classList.remove("typing");
    state.currentBubble.textContent =
      finalText || (error ? "（生成失敗，請再試一次，或改選更小的模型）" : "（模型沒有產生回覆，請換個問法再試）");
    const meta = state.currentBubble.parentElement?.querySelector(".msg-meta");
    if (meta && finalText) addCopyButton(meta, () => finalText);
  }
  if (finalText && !error) {
    state.history.push({ role: "assistant", content: finalText });
    state.history = state.history.slice(-10);
  }
  if (!error && tokenCount) {
    const secs = (elapsedMs / 1000).toFixed(1);
    els.genStats.textContent =
      `生成 ${tokenCount} tokens · 用時 ${secs} 秒` +
      (tokensPerSecond ? ` · 約 ${tokensPerSecond.toFixed(1)} tokens/秒` : "") +
      ` · ${state.loadedDevice === "webgpu" ? "WebGPU" : "WASM（CPU）"} 本地運算`;
  } else if (!error) {
    els.genStats.textContent = "";
  }
  state.currentBubble = null;
  state.currentText = "";
  renderModels();
  updateLoadPanel();
  scheduleIdleUnload();
  scrollChatToBottom();
}

/* ---------- 事件綁定 ---------- */

els.loadBtn.addEventListener("click", loadSelectedModel);
els.unloadBtn.addEventListener("click", () => unloadModel());

els.clearCacheBtn.addEventListener("click", async () => {
  if (state.loading || state.generating) return;
  if (!confirm("要清除已下載的模型快取嗎？下次載入需要重新下載模型。")) return;
  unloadModel("正在清除模型快取…");
  try {
    const keys = await caches.keys();
    const modelCaches = keys.filter((k) => /transformers/i.test(k));
    await Promise.all(modelCaches.map((k) => caches.delete(k)));
    setStatus(
      modelCaches.length
        ? "模型快取已清除。下次載入會重新下載，建議在 Wi-Fi 下進行。"
        : "沒有找到模型快取（可能尚未下載過模型）。"
    );
  } catch (err) {
    setStatus(`清除快取失敗：${err.message || err}`);
  }
});

els.chatForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = els.chatInput.value;
  els.chatInput.value = "";
  sendMessage(text);
});

els.chatInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    els.chatForm.requestSubmit();
  }
});

els.stopBtn.addEventListener("click", () => {
  state.worker?.postMessage({ type: "stop" });
  els.genStats.textContent = "正在停止生成…";
});

els.clearChatBtn.addEventListener("click", () => {
  if (state.generating) return;
  state.history = [];
  els.chatLog.innerHTML = "";
  addMessage("assistant", "對話已清除。想聊什麼都可以直接輸入。");
  els.genStats.textContent = "";
});

document.querySelectorAll(".chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    if (!state.loadedId) {
      setStatus("先載入一個模型，就能用範例問題開始聊天。");
      document.querySelector(".load-panel")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    sendMessage(chip.dataset.prompt);
  });
});

els.tempInput.addEventListener("input", () => {
  els.tempOut.textContent = Number(els.tempInput.value).toFixed(1);
  localStorage.setItem("solix-temp", els.tempInput.value);
});
els.maxTokensInput.addEventListener("change", () => {
  localStorage.setItem("solix-max-tokens", els.maxTokensInput.value);
});
els.idleUnloadInput.addEventListener("change", scheduleIdleUnload);

/* ---------- 網路狀態 / PWA ---------- */

function updateNetBadge() {
  const online = navigator.onLine;
  els.netBadge.textContent = online ? "線上" : "離線（可用快取模型）";
  els.netBadge.className = online ? "badge badge-ok" : "badge badge-warn";
}
window.addEventListener("online", updateNetBadge);
window.addEventListener("offline", updateNetBadge);
updateNetBadge();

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
    navigator.serviceWorker.register("./sw.js").catch(() => {
      // Service Worker 註冊失敗不影響主要功能（例如本機 file:// 開啟）
    });
  });
}

/* ---------- 初始化 ---------- */

const savedTemp = localStorage.getItem("solix-temp");
if (savedTemp !== null) {
  els.tempInput.value = savedTemp;
  els.tempOut.textContent = Number(savedTemp).toFixed(1);
}
const savedMax = localStorage.getItem("solix-max-tokens");
if (savedMax && [...els.maxTokensInput.options].some((o) => o.value === savedMax)) {
  els.maxTokensInput.value = savedMax;
}

detectDevice();
