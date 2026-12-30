@echo off
rem Solov AI v2 自己的裝置伺服器（Windows）
rem 把下面 API_KEY 換成你在 Solix 設定建立的那把
set API_KEY=solov-把這裡換成你的key
cd /d %~dp0
if not exist solov-v2-q4_k_m.gguf curl -L "https://huggingface.co/C112a002/solov-ai-v2/resolve/main/solov-v2-q4_k_m.gguf" -o solov-v2-q4_k_m.gguf
if not exist llama-server.exe (
  echo 請到 https://github.com/ggml-org/llama.cpp/releases 下載 Windows 版 llama.cpp，解壓後把 llama-server.exe 放到這個資料夾再重跑
  pause & exit /b 1
)
start "Solov AI v2 API" llama-server.exe -m solov-v2-q4_k_m.gguf --host 127.0.0.1 --port 8080 -c 4096 --api-key %API_KEY%
timeout /t 5
where cloudflared >nul 2>nul && (
  echo 把下面 https://xxxx.trycloudflare.com 位址填回 Solix 設定端點
  cloudflared tunnel --url http://localhost:8080
) || (
  echo 未安裝 cloudflared：到 https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/ 安裝後重跑；本機 API 已在 http://localhost:8080
  pause
)
