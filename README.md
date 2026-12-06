# android-remote

**100% 原创极简 Android 真机远程矩阵 + AI Phone-Use MCP 控制平台**

> 零第三方 npm 依赖（纯 Node.js 20+）· 单套暗黑钛金 Web 控制台通吃 Windows / macOS / iOS / Android · 原生内置标准 MCP Server（支持 Claude Code / Cursor / Antigravity）· 支持 USB ADB / 无线 ADB / 锁屏虚拟屏扩展。

---

## 架构概览

```text
+-------------------------------------------------------------------+
|  控制端（任意设备浏览器 / AI Agent）                               |
|  - Web 多机矩阵面板 (Windows / macOS / iOS / Android)              |
|  - AI MCP 客户端 (Claude / Antigravity / Cursor -> POST /mcp)     |
+---------------------------------+---------------------------------+
                                  | HTTP / SSE / JSON-RPC 2.0
                                  v
+-------------------------------------------------------------------+
|  android-remote Server (Node.js 零依赖, 可跑本机或 CN2 GIA VPS)          |
|  - 多机设备管理 & 实时画面帧流                                     |
|  - 内置标准 MCP Server (8 个 Phone-Use 工具)                       |
|  - USB ADB / 无线 ADB 配对与直连驱动                               |
+---------------------------------+---------------------------------+
                                  | ADB (USB / Wi-Fi) / Reverse Tunnel
                                  v
+-------------------------------------------------------------------+
|  Android 真机矩阵 (Android 11+ / 通用 AOSP 与主流定制系统)         |
|  - 支持普通屏幕实时控制 & 锁屏后台独立 VirtualDisplay 虚拟屏        |
+-------------------------------------------------------------------+
```

## 快速启动（本地 / VPS）

```bash
cd android-remote
npm start
```

启动后浏览器打开：`http://127.0.0.1:8787`

- 未连接真机时会自动开启 **Demo 模拟设备**，可直接体验暗黑钛金多机矩阵、点击/滑动交互与 MCP 工具调用。
- 连接真实安卓机（Android 11+）：
  1. 手机开启 **开发者选项 -> USB 调试**（以及 **无线调试**、**USB 调试（安全设置）**）。
  2. 将 Google 官方 `platform-tools` 中的 `adb` 加入 `PATH`（或放到项目根目录 `bin/adb.exe`）。
  3. 插上 USB 数据线，或在 Web 面板右上角点 **「无线 ADB 配对」** 输入手机配对码即可秒连。

## MCP 接入配置（Claude Code / Antigravity / Cursor）

### 方式 A：Streamable HTTP（推荐，支持远程 VPS）
```json
{
  "mcpServers": {
    "android-remote": {
      "url": "http://127.0.0.1:8787/mcp"
    }
  }
}
```

### 方式 B：Stdio 本地模式
```json
{
  "mcpServers": {
    "android-remote": {
      "command": "node",
      "args": ["C:/Users/1/.gemini/antigravity/scratch/android-remote/server/mcp-stdio.mjs"],
      "env": {
        "ANDROID_REMOTE_URL": "http://127.0.0.1:8787"
      }
    }
  }
}
```

### 内置 MCP 工具列表
- `list_devices`：列出所有在线安卓真机（含型号、分辨率、连接方式、虚拟屏 ID）
- `screenshot`：截取指定设备当前画面（返回 Base64 PNG 供视觉大模型直接看屏）
- `tap`：点击屏幕指定坐标 `(x, y)`
- `swipe`：执行滑动手势 `(x1, y1) -> (x2, y2)`
- `type_text`：向当前焦点输入框输入文本
- `press_key`：发送系统按键（`HOME` / `BACK` / `ENTER` / `APP_SWITCH` / `WAKEUP`）
- `list_apps`：列出已安装的第三方应用包名
- `launch_app`：通过包名直接启动指定应用

## License

Apache License 2.0
