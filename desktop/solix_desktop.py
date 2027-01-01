#!/usr/bin/env python3
"""Solix AI Windows 桌面版：以 WebView2 載入最新版網站（solix-49b.pages.dev），
功能與網站同步（模型、來源、自訂伺服器等），免安裝。"""
import sys
import webbrowser

URL = "https://solix-49b.pages.dev"

def main():
    if "--cli" in sys.argv:
        print("Solix AI 桌面版請直接執行開啟視窗；網站：" + URL)
        return
    try:
        import webview
        webview.create_window("Solix AI", URL, width=1200, height=820)
        webview.start()
    except Exception:
        webbrowser.open(URL)

if __name__ == "__main__":
    main()
