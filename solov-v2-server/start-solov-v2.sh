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
if command -v cloudflared >/dev/null; then
  echo "把下面 https://xxxx.trycloudflare.com 位址填回 Solix 設定端點"
  cloudflared tunnel --url http://localhost:8080
else
  echo "未安裝 cloudflared：到 https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/ 安裝後重跑；本機 API 已在 http://localhost:8080"
  wait
fi
