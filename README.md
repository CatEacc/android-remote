<div align="center">

<img src="android_banner.svg" alt="CatEacc android-remote Banner" width="100%" />

<br />

[![Release](https://img.shields.io/github/v/release/CatEacc/android-remote?style=flat-square&color=10b981&label=Release)](https://github.com/CatEacc/android-remote/releases)
[![Stars](https://img.shields.io/github/stars/CatEacc/android-remote?style=flat-square&color=06b6d4&label=Stars)](https://github.com/CatEacc/android-remote/stargazers)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-3b82f6?style=flat-square)](https://nodejs.org/)
[![APK](https://img.shields.io/badge/Android%20APK-40%20KB-10b981?style=flat-square)](https://github.com/CatEacc/android-remote/releases/latest)
[![Build APK](https://github.com/CatEacc/android-remote/actions/workflows/build-apks.yml/badge.svg)](https://github.com/CatEacc/android-remote/actions/workflows/build-apks.yml)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache--2.0-f59e0b?style=flat-square)](LICENSE)
[![Telegram](https://img.shields.io/badge/Telegram-%E7%8C%ABe%2Facc-26A5E4?style=flat-square&logo=telegram&logoColor=white)](https://t.me/CatCryptoMaster)

<p>
  <a href="#一键启动电脑端免装手机-apk"><b>一键脚本</b></a> ·
  <a href="#手机端二合一-apk主控--被控仅-40-kb"><b>手机 APK 下载</b></a> ·
  <a href="docs/MCP_GUIDE.md"><b>AI MCP 接入教程</b></a> ·
  <a href="docs/VPS_RELAY_GUIDE.md"><b>Tailscale / VPS 跨网教程</b></a> ·
  <a href="https://github.com/CatEacc/vps-xray-runbook">Xray 脚本</a> ·
  <a href="https://github.com/CatEacc/vps-singbox-runbook">sing-box 脚本</a> ·
  <a href="https://github.com/CatEacc/vps-clash-runbook">Clash 客户端</a> ·
  <a href="https://github.com/CatEacc/vps-linux-tuning">Linux 内核调优</a> ·
  <a href="https://github.com/CatEacc/vps-ip-check">IP 体检</a>
</p>

<sub><b>零第三方依赖的开源 Android 远控与 AI Phone-Use MCP 平台</b> — 浏览器即开即控，支持 <b>60 FPS 硬件 H.264（流畅 2M / 高清 4M / 原画 8M）</b>、<b>原生二维码无线配对</b>、<b>48kHz 立体声转发</b>、<b>仅息屏防偷窥</b>、<b>真实彩色图标应用抽屉</b>、<b>10 个标准 AI MCP 工具（含控件树精准定位）</b>、<b>40 KB 主控/被控二合一 APK</b> 以及 <b>Tailscale 免费 P2P / 自建 VPS 加密中继</b></sub>

</div>

> - **纯开源零遥测承诺**：100% 明文 Node.js ESM + 纯 Java 源码可审计，零 `npm` 第三方依赖、零广告 SDK；默认仅绑定 `127.0.0.1` 本机访问，画面流、声音流与应用图标只在本地或你自己的私有中继中流转。
> - **新手教程直达**：[**AI MCP 接入通用教程（Claude Code / Cursor / Antigravity）**](docs/MCP_GUIDE.md) · [**跨网远程教程（Tailscale 免费 P2P 打洞 + 自建 VPS 加密中继）**](docs/VPS_RELAY_GUIDE.md)
> - **双端开箱即用**：电脑端跑一行一键脚本即可用浏览器控手机（手机端免装任何 App）；需要在另一部手机上全屏操控或手机直连中继时，直接安装 Release 里的 **40 KB 二合一 `android-remote.apk`**。

---

## 一键启动（电脑端，免装手机 APK）

前置要求：**Node.js 20+**（无需 `git`，无需 `npm install`）。一键脚本会自动拉取源码、Google 官方 `adb` 与云端编译版 `android-remote-agent.dex` 并直接打开浏览器控制台：

### Windows（PowerShell 一行搞定）

```powershell
irm https://raw.githubusercontent.com/CatEacc/android-remote/main/install.ps1 | iex
```

### Linux / macOS（一行搞定）

```bash
bash <(curl -Ls https://raw.githubusercontent.com/CatEacc/android-remote/main/install.sh)
```

<details>
<summary><b>自定义端口（不一定是 8787）/ 开放局域网或 Tailscale 访问 / 手动运行</b></summary>

```powershell
# 1. 自定义任意端口（例如 9000）
$env:PORT = "9000"; irm https://raw.githubusercontent.com/CatEacc/android-remote/main/install.ps1 | iex

# 2. 已有本地目录时直接启动（支持 --port 和 --host 参数）
node server/index.mjs --port 9000

# 3. 开放给局域网或 Tailscale 里的另一部手机访问（强烈建议设置密码）
$env:ANDROID_REMOTE_TOKEN = "换成你的强密码"
node server/index.mjs --host 0.0.0.0 --port 8787
```

</details>

---

## 手机端二合一 APK（主控 + 被控，仅 40 KB）

直接前往 [**Releases 最新版**](https://github.com/CatEacc/android-remote/releases/latest) 下载已签名的 **`android-remote.apk`**（约 40 KB，纯原生系统 API，零第三方 SDK）：

- **主控模式（手机控手机）**：在首页点 **`+ 添加主控设备`**，填入家里电脑或 VPS 的地址（支持 **Tailscale P2P / 局域网 / VPS 加密中继**）与密钥，点一下直接全屏无地址栏 60 FPS 操控。
- **被控模式（手机直连中继）**：在首页点右上角开关，将本机直接接入你的 VPS 加密中继，前台常驻保活并显示实时运行计时与日志。

---

## 核心特性与桌面操控速查

| 能力 / 操作 | 说明 |
| --- | --- |
| **60 FPS 硬件 H.264** | 浏览器 WebCodecs 硬件解码，支持顶部 **`流畅 2M / 高清 4M / 原画 8M`** 三档码率实时切换 |
| **扫码无线配对** | 手机进入 `开发者选项 -> 无线调试 -> 使用二维码配对设备`，扫网页二维码自动配对并连接，支持 mDNS 局域网一键重连 |
| **48kHz 立体声转发** | 免 Root 采集手机系统媒体音频，网页右上角 **`声音: 开`** 一键播放 |
| **仅熄灭实体屏** | 点底部 **`仅息屏`** 关闭手机实体 OLED 屏幕供电（Android 14/15/16 兼容），手机全黑不断连，按手机电源键即可亮屏 |
| **真实图标应用抽屉** | 拉开左侧 3 列搜索抽屉，实时读取手机全部 App 的真实高清 PNG 图标与中文名称，搜索秒开 |
| **自然桌面交互** | 左键轻点 = Tap · 按住 >= 0.42s = 长按选字复制 · 拖拽 = Swipe · 滚轮 = 平滑翻页 · 右键 = 返回 · 直接敲电脑键盘 = 走手机原生输入法（支持中文联想、防风控） |

---

## AI MCP 接入（Claude Code / Cursor / Antigravity）

服务启动后自动在 `/mcp` 暴露 **10 个标准 MCP 工具**（`list_devices`、`list_apps`、`launch_app`、`dump_ui_tree`、`screenshot`、`tap`、`swipe`、`type_text`、`press_key`、`get_logcat`），其中 `dump_ui_tree` 可直接读取界面按钮的精确文字与中心坐标，大幅提升点击准确率并节省视觉 Token。详细配置见 **[AI MCP 接入通用教程](docs/MCP_GUIDE.md)**。

```json
{
  "mcpServers": {
    "android-remote": {
      "url": "http://127.0.0.1:8787/mcp"
    }
  }
}
```

<details>
<summary><b>Claude Code 一行命令接入 / Stdio 桥接配置</b></summary>

```bash
# Claude Code HTTP 一行接入
claude mcp add --transport http android-remote http://127.0.0.1:8787/mcp
```

```json
{
  "mcpServers": {
    "android-remote": {
      "command": "node",
      "args": ["/path/to/android-remote/server/mcp-stdio.mjs"]
    }
  }
}
```

</details>

---

## 跨网远程操控（Tailscale 免费打洞 / 自建 VPS 中继）

提供两条跨网路线，完整步骤见 **[Tailscale 与 VPS 加密中继教程](docs/VPS_RELAY_GUIDE.md)**：

- **方案 A：Tailscale 免费 P2P 打洞（推荐）**：家里电脑与随身手机装免费 Tailscale 组虚拟局域网，零 VPS 流量费直接跑满 8 Mbps 原画 60 FPS。
- **方案 B：自建 VPS 加密中继**：在自己的 VPS 上零依赖运行 `relay/relay-server.mjs`（强制 `RELAY_TOKEN` 认证 + HTTPS/WSS），外出用任何浏览器或 VPS 上的 Claude Code 都能安全操控家里手机。

---

## 目录结构与开源协议

```text
android-remote/
├── install.ps1 / install.sh   # Windows / Linux / macOS 免 Git 一键安装启动脚本
├── server/                    # 零依赖 Node.js 服务端、ADB 驱动、二维码与 10 个 MCP 工具
├── web/                       # 暗色钛金属双抽屉控制台（WebCodecs H.264 + Web Audio）
├── android-agent/             # 14 KB 手机端 DEX 源码（Actions 云端自动编译）
├── android-app/unified/       # 40 KB 主控/被控二合一 APK 源码（Actions 云端自动签名编译）
├── relay/                     # 零依赖自建 VPS 加密中继服务端与家庭客户端
└── docs/                      # AI MCP 接入教程 & Tailscale / VPS 跨网远程教程
```

本项目采用 **Apache License 2.0** 开源协议，详见 [LICENSE](LICENSE)。
