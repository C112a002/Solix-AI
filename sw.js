// Solix AI Service Worker
// 只快取網站外殼（HTML/CSS/JS），讓 PWA 能離線開啟。
// 模型檔案由 Transformers.js 自己用 Cache API 快取，這裡不攔截跨網域請求，
// 避免把上百 MB 的模型下載捲進 Service Worker。

const CACHE_NAME = "solix-shell-v12";
const SHELL_FILES = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./worker.js",
  "./manifest.webmanifest",
  "./icon.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_FILES))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith("solix-shell-") && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  // 跨網域（Hugging Face 模型、CDN 程式庫）直接放行，不經手
  if (url.origin !== self.location.origin) return;

  // 同網域：先用快取快速開啟，背景再更新（stale-while-revalidate）
  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    })
  );
});
