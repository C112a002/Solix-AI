#!/bin/bash
# Solov AI v2 自己的裝置伺服器（macOS/Linux）
# 把下面 API_KEY 換成你在 Solix 設定建立的那把
API_KEY="solov-把這裡換成你的key"
set -e
cd "$(dirname "$0")"
[ -f solov-v2-q4_k_m.gguf ] || curl -L "https://huggingface.co/C112a002/solov-ai-v2/resolve/main/solov-v2-q4_k_m.gguf" -o solov-v2-q4_k_m.gguf
if [ ! -x llama.cpp/build/bin/llama-server ]; then
  command -v cmake >/dev/null || { echo "請先安裝 cmake 與編譯工具（macOS: xcode-select --install && brew install cmake；Ubuntu: sudo apt install build-essential cmake git curl）"; exit 1; }
  [ -d llama.cpp ] || git clone --depth 1 https://github.com/ggml-org/llama.cpp
  cmake -S llama.cpp -B llama.cpp/build -DCMAKE_BUILD_TYPE=Release
  cmake --build llama.cpp/build -j4 --target llama-server
fi
./llama.cpp/build/bin/llama-server -m solov-v2-q4_k_m.gguf --host 127.0.0.1 --port 8080 -c 4096 --api-key "$API_KEY" &
sleep 5
if ! command -v cloudflared >/dev/null && [ ! -x ./cloudflared ]; then
  OS=$(uname -s); ARCH=$(uname -m)
  case "$OS-$ARCH" in
    Darwin-arm64) CF=cloudflared-darwin-arm64.tgz ;;
    Darwin-x86_64) CF=cloudflared-darwin-amd64.tgz ;;
    Linux-x86_64) CF=cloudflared-linux-amd64 ;;
    Linux-aarch64) CF=cloudflared-linux-arm64 ;;
    *) CF="" ;;
  esac
  if [ -n "$CF" ]; then
    echo "自動下載 cloudflared…"
    curl -L "https://github.com/cloudflare/cloudflared/releases/latest/download/$CF" -o cf-dl
    if [[ "$CF" == *.tgz ]]; then tar xzf cf-dl; else mv cf-dl cloudflared; fi
    chmod +x cloudflared 2>/dev/null || true
  fi
fi
CFBIN=$(command -v cloudflared || echo ./cloudflared)
if [ -x "$CFBIN" ]; then
  echo "開啟免費 https 通道，位址出現後會自動打開 Solix 並填好端點…"
  "$CFBIN" tunnel --url http://localhost:8080 2>&1 | while read -r line; do
    echo "$line"
    URL=$(echo "$line" | grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' | head -1)
    if [ -n "$URL" ]; then
      LINK="https://c112a002.github.io/Solix-AI/?solov_endpoint=$URL&solov_key=$API_KEY"
      echo "端點：$URL"
      echo "開啟這個連結會自動填好：$LINK"
      (command -v open >/dev/null && open "$LINK") || (command -v xdg-open >/dev/null && xdg-open "$LINK") || true
    fi
  done
else
  echo "cloudflared 下載失敗，本機 API 已在 http://localhost:8080"
  wait
fi
