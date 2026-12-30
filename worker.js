// Solix AI 推理 Worker
// 在獨立執行緒裡用 Transformers.js 載入並執行模型，避免卡住聊天介面。
// 模型檔案由 Hugging Face 下載一次後快取在瀏覽器（Cache API），之後可離線使用。

import {
  pipeline,
  env,
  TextStreamer,
  InterruptableStoppingCriteria,
  PreTrainedTokenizer,
} from "https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.2.0";

env.allowLocalModels = false;
env.useBrowserCache = true;

// GitHub Pages 等靜態主機通常沒有 COOP/COEP，無法用多執行緒 WASM；
// 沒有 cross-origin isolation 時強制單執行緒，避免 SecurityError。
if (env.backends?.onnx?.wasm) {
  env.backends.onnx.wasm.numThreads = self.crossOriginIsolated
    ? Math.min(4, self.navigator?.hardwareConcurrency || 2)
    : 1;
}

let generator = null;
let loadedKey = null;
const stopper = new InterruptableStoppingCriteria();

function post(type, payload = {}) {
  self.postMessage({ type, ...payload });
}

// 把 Transformers.js 的逐檔進度彙總成整體進度。
// 檔案是逐個被發現的，若只用已發現檔案的總量當分母，小檔案先完成
// 百分比就會衝到 100% 卡住；改用模型預估總大小當分母（取較大者），
// 並封頂 99%，真正載入完成才顯示 100%。
function makeProgressCallback(expectedBytes = 0) {
  const files = new Map();
  return (event) => {
    if (!event || typeof event !== "object") return;
    const { status, file, loaded, total } = event;
    if (file && typeof total === "number" && total > 0) {
      files.set(file, { loaded: loaded || 0, total });
    }
    let sumLoaded = 0;
    let sumTotal = 0;
    for (const f of files.values()) {
      sumLoaded += f.loaded;
      sumTotal += f.total;
    }
    const denominator = Math.max(sumTotal, expectedBytes);
    const percent =
      denominator > 0 ? Math.min(99, (sumLoaded / denominator) * 100) : 0;
    post("progress", {
      status: status || "progress",
      file: file || "",
      loaded: sumLoaded,
      total: denominator,
      percent,
    });
  };
}

async function disposeGenerator() {
  if (generator) {
    try {
      await generator.dispose?.();
    } catch {
      // 卸載失敗不阻擋後續流程，Worker 本身也會被主執行緒終止重建
    }
    generator = null;
    loadedKey = null;
  }
}

async function loadModel({ modelId, device, dtype, fallbackDtype, local, expectedBytes }) {
  // Solov v1 等自製模型放在網站同源 models/ 目錄；其餘模型由 Hugging Face 下載
  env.allowLocalModels = Boolean(local);
  env.allowRemoteModels = !local;
  if (local) {
    env.localModelPath = new URL("./models/", self.location.href).href;
    // Solov 權重曾改為張量分片格式；清掉快取中的舊版模型檔案強制重新抓取。
    // 用標記快取確保只清一次，之後正常使用模型快取不用重下載。
    try {
      const meta = await caches.open("solix-meta");
      const marker = new URL("./solov-shards-v4", self.location.href).href;
      if (!(await meta.match(marker))) {
        for (const name of await caches.keys()) {
          if (!/transformers/i.test(name)) continue;
          const cache = await caches.open(name);
          for (const req of await cache.keys()) {
            if (req.url.includes("/models/solov-v1/")) {
              await cache.delete(req);
            }
          }
        }
        await meta.put(marker, new Response("1"));
      }
    } catch (_) {
      // 快取清理失敗不阻擋載入
    }
  }
  const key = `${modelId}|${device}|${dtype}`;
  if (generator && loadedKey === key) {
    post("loaded", { modelId, device, dtype, cached: true });
    return;
  }
  await disposeGenerator();

  const attempts = [{ device, dtype }];
  // ORT WebGPU 圖優化在部分模型（Qwen3 Sqrt 節點）會 session 建立失敗：
  // 先同裝置關圖優化重試，再降級 WASM
  if (device === "webgpu") attempts.push({ device, dtype, noOpt: true });
  if (device === "webgpu" && fallbackDtype) {
    attempts.push({ device: "wasm", dtype: fallbackDtype });
  }

  let lastError = null;
  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    try {
      if (i > 0) {
        post("fallback", {
          message: attempt.noOpt ? "WebGPU 圖優化相容問題，關閉圖優化重試中…" : `WebGPU 載入失敗，改用 CPU（WASM · ${attempt.dtype}）重試，速度會慢一些…`,
        });
      }
      generator = await pipeline("text-generation", modelId, {
        device: attempt.device,
        dtype: attempt.dtype,
        progress_callback: makeProgressCallback(expectedBytes || 0),
        // 手機 WASM 初始化記憶體吃緊：關閉圖優化與記憶體池，降低 session 建立峰值
        ...(attempt.device === "wasm" || attempt.noOpt
          ? {
              session_options: {
                graphOptimizationLevel: "disabled",
                enableCpuMemArena: false,
                enableMemPattern: false,
                executionMode: "sequential",
              },
            }
          : {}),
      });
      // 本地模型有時 pipeline 沒帶 tokenizer，生成時 TextStreamer 會因
      // tokenizer 為 null 報 all_special_ids 錯誤；缺了就自己補載
      if (!generator.tokenizer) {
        const base = new URL(`./models/${modelId}/`, self.location.href);
        const [tokenizerJSON, tokenizerConfig] = await Promise.all([
          fetch(new URL("tokenizer.json", base)).then((r) => r.json()),
          fetch(new URL("tokenizer_config.json", base)).then((r) => r.json()),
        ]);
        generator.tokenizer = new PreTrainedTokenizer(tokenizerJSON, tokenizerConfig);
      }
      loadedKey = `${modelId}|${attempt.device}|${attempt.dtype}`;
      post("loaded", {
        modelId,
        device: attempt.device,
        dtype: attempt.dtype,
        fellBack: i > 0,
      });
      return;
    } catch (err) {
      lastError = err;
      generator = null;
      loadedKey = null;
    }
  }
  throw lastError || new Error("模型載入失敗");
}

async function generate({ messages, maxNewTokens, temperature, repetitionPenalty }) {
  if (!generator) throw new Error("模型尚未載入");
  stopper.reset();

  let tokenCount = 0;
  let firstTokenAt = null;
  const startedAt = performance.now();

  const streamer = new TextStreamer(generator.tokenizer, {
    skip_prompt: true,
    skip_special_tokens: true,
    callback_function: (text) => {
      if (firstTokenAt === null) firstTokenAt = performance.now();
      post("token", { text });
    },
    token_callback_function: (tokens) => {
      tokenCount += Array.isArray(tokens) ? tokens.length : 1;
    },
  });

  const doSample = temperature > 0;
  const output = await generator(messages, {
    max_new_tokens: maxNewTokens,
    do_sample: doSample,
    ...(doSample ? { temperature, top_p: 0.9 } : {}),
    repetition_penalty: repetitionPenalty || 1.1,
    streamer,
    stopping_criteria: stopper,
  });

  const generated = output?.[0]?.generated_text;
  const last = Array.isArray(generated) ? generated[generated.length - 1] : null;
  const text = typeof last?.content === "string" ? last.content : "";
  const elapsedMs = performance.now() - startedAt;
  const genMs = firstTokenAt ? performance.now() - firstTokenAt : elapsedMs;

  post("done", {
    text,
    tokenCount,
    elapsedMs,
    tokensPerSecond: genMs > 0 && tokenCount > 1 ? (tokenCount - 1) / (genMs / 1000) : 0,
  });
}

self.addEventListener("message", async (event) => {
  const { type, ...payload } = event.data || {};
  try {
    if (type === "load") {
      await loadModel(payload);
    } else if (type === "generate") {
      await generate(payload);
    } else if (type === "stop") {
      stopper.interrupt();
    } else if (type === "unload") {
      await disposeGenerator();
      post("unloaded");
    }
  } catch (err) {
    post("error", {
      message: err?.message ? String(err.message) : String(err),
      phase: type,
    });
  }
});
