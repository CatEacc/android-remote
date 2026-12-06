# android-remote

零第三方依赖的开源 Android 远程操控面板 + 手机音频转发 + 原生应用抽屉 + 内置 AI Phone-Use MCP Server（Apache-2.0）。

## 核心特性

- **60 FPS 硬件 H.264 投屏**：基于手机原生硬件编码与浏览器 WebCodecs `VideoDecoder`，无需安装任何手机 APK 或 FFmpeg，低延迟流畅操控。
- **原生扫码无线配对**：内置零依赖二维码生成器 + `adb mdns` 自动发现，手机开启 `无线调试 -> 使用二维码配对设备` 一扫即连，支持局域网已配对设备一键直连。
- **48kHz 立体声实时转发**：免 Root 采集手机系统媒体音频，通过浏览器 Web Audio API 实时播放，一键开关。
- **仅熄灭实体屏（不休眠不断连）**：通过底层 `SurfaceControl` 关闭实体 OLED 屏幕供电，手机全黑省电防偷窥，电脑端保持 60 FPS 操控且无线不断连。
- **真实 App 图标与中文名抽屉**：左侧可收起 3 列应用抽屉，通过轻量 `android-remote-agent.dex` 实时读取手机全部已安装应用的高清 PNG 图标与本地化名称，支持实时搜索一键启动。
- **自然桌面交互**：支持鼠标滚轮平滑翻页、右键返回、长按选字复制（`>= 420ms`），以及电脑物理键盘直连手机原生输入法（兼容中文联想与防风控）。
- **内置 AI MCP Server (`POST /mcp`)**：开箱即用暴露 10 个标准工具（含 `dump_ui_tree` 控件树精准定位与 `get_logcat` 调试日志），支持 HTTP 直连与 Stdio 双模式，详见 [AI MCP 接入通用教程](docs/MCP_GUIDE.md)。
- **自建 VPS 加密中继**：内置零依赖 `relay/` 反向 WebSocket 隧道 + Token 认证，外出时通过自己 VPS 的 HTTPS 域名远程操控家里手机，详见 [VPS 中继部署教程](docs/VPS_RELAY_GUIDE.md)。

## 快速开始

需要 **Node.js 20+**（零 `npm install` 依赖）。

1. 安装 Google 官方 `adb`（Windows 一键拉取到 `./bin/`）：
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts/setup-adb.ps1
   ```
2. 下载 GitHub Actions 编译的 `android-remote-agent.dex` 放到 `./bin/android-remote-agent.dex`（用于真实应用图标、音频转发与仅息屏）。
3. 启动服务（默认端口 `8787`，可自由自定义任意端口）：
   ```bash
   # 默认端口 8787
   npm start

   # 自定义端口（例如 9000）
   node server/index.mjs --port 9000
   # 或使用环境变量：PORT=9000 npm start（PowerShell: $env:PORT=9000; npm start）
   ```
4. 浏览器打开 `http://127.0.0.1:<端口>`（默认仅绑定本机 `127.0.0.1`，外网无法访问；如需远程鉴权可设置环境变量 `ANDROID_REMOTE_TOKEN`）。

## MCP 接入配置

```json
{
  "mcpServers": {
    "android-remote": {
      "url": "http://127.0.0.1:8787/mcp"
    }
  }
}
```

## 开源协议

Apache License 2.0
