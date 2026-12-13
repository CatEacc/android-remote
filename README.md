<div align="center">
  <img src="./android_banner.svg" alt="AR远控 — CatEacc" width="100%" />

  <h1>AR远控 (android-remote)</h1>
  <p><b>零依赖开源全平台 60 FPS 远控与 Computer-Use + Phone-Use AI MCP 平台</b></p>
  <p>原生 Windows <code>AR远控.exe</code> · <b>Win 控 Win / macOS / Ubuntu / Debian</b>（DXGI 硬编 / 防堆帧低延迟画布 / 窗口切换器 / 双指滚轮手势 / 剪贴板同步）· 电脑 60 FPS 控安卓 · 18 个全栈 AI MCP 工具</p>

  <p>
    <a href="https://github.com/CatEacc/android-remote/releases/latest"><img src="https://img.shields.io/github/v/release/CatEacc/android-remote?style=flat-square&color=111111" alt="Release" /></a>
    <a href="https://github.com/CatEacc/android-remote/stargazers"><img src="https://img.shields.io/github/stars/CatEacc/android-remote?style=flat-square&color=14b8a6&label=Stars" alt="Stars" /></a>
    <a href="https://github.com/CatEacc/android-remote/actions/workflows/build-win-bundle.yml"><img src="https://img.shields.io/github/actions/workflow/status/CatEacc/android-remote/build-win-bundle.yml?style=flat-square&label=Windows%20EXE" alt="Windows EXE CI" /></a>
    <a href="https://github.com/CatEacc/android-remote/actions/workflows/build-apks.yml"><img src="https://img.shields.io/github/actions/workflow/status/CatEacc/android-remote/build-apks.yml?style=flat-square&label=Android%20APK" alt="Android APK CI" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-Apache--2.0-ffd600?style=flat-square&labelColor=111111" alt="Apache-2.0" /></a>
    <a href="https://mcpservers.org/servers/cateacc/android-remote"><img src="https://mcpservers.org/badge.svg" alt="Listed on mcpservers.org" height="20" /></a>
    <a href="https://t.me/CatCryptoMaster"><img src="https://img.shields.io/badge/Telegram-%E7%8C%ABe%2Facc-26A5E4?style=flat-square&logo=telegram&logoColor=white" alt="Telegram" /></a>
  </p>

  <p>
    <a href="https://github.com/CatEacc/android-remote/releases/latest">下载最新版客户端</a> ·
    <a href="./README_EN.md">English</a> ·
    <a href="./docs/MCP_GUIDE.md">AI MCP 接入详细教程</a> ·
    <a href="./docs/VPS_RELAY_GUIDE.md">自建加密中继教程</a> ·
    <a href="https://cateacc.github.io/">CatEacc 门户</a> ·
    <a href="https://t.me/CatCryptoMaster">Telegram 频道</a>
  </p>
</div>

---

## 界面实拍预览

<div align="center">
  <img src="./docs/preview_desktop.png" alt="AR远控 Windows 桌面控制台界面预览" width="92%" />
  <br /><br />
  <img src="./docs/preview_mobile.png" alt="AR远控 Android 统一版 APK 双主题界面预览" width="92%" />
</div>

---

## 核心特性一览

| 模块 | 能力说明 |
| :--- | :--- |
| **原生 Windows 桌面端 (`AR远控.exe`)** | 135 KB 原生 64 位 WebView2 壳（内嵌钛灰 AR 图标），单实例防多开、点 `X` 缩回系统托盘、现代圆角托盘菜单、开机静默自启 |
| **电脑 <-> 电脑全平台互控（Win / macOS / Ubuntu / Debian）** | 支持 **Win 控 Win / macOS / Ubuntu / Debian** 与任意浏览器直连：内置 **远程电脑地址簿**、**DXGI `ddagrab` + NVENC/QSV/AMF 硬编**、**WebCodecs 防堆帧 + `desynchronized` 低延迟画布**、**物理键鼠与快捷键直通**、**剪贴板双向同步**、**在线远控连接提醒与一键断开踢出** |
| **手机 -> 电脑远控（Win / macOS / Linux）** | **原生触屏手势**（双指上下滑滚轮 / 单指长按右键）、**电脑窗口切换器与快捷软件启动**、**一键大字适配分辨率 720p（断开自动还原）**、触控板指针 + 悬浮虚拟鼠标、三栏电脑软键盘、双向文件互传、被控端静音运行 / 断开自动锁屏 |
| **电脑 -> Android 真机远控** | 60 FPS 硬件 H.264（流畅 2M / 高清 4M / 原画 12M 1080p）、48kHz 系统音频转发、横屏旋转 90° 与全屏看片放大、仅息屏防窥、无线 ADB mDNS 自动重连、应用抽屉一键启动 |
| **手机统一版 APK (`v1.0.11`)** | 369 KB 零第三方 SDK，工业毛玻璃双主题（纸白 / 哑光碳黑）+ 悬浮滑动胶囊底栏 + 内置相机扫码 + **应用内一键自动更新** |
| **永久固定公网 / 免配置直连** | 支持 **BYO 自有 Cloudflare 永久域名**（仅存本机 `ar-config.json`，启动自动挂载）、官方免配置临时公网隧道、自动识别 **Tailscale / ZeroTier P2P 固定 IP**，零第三方中心服务器 |
| **Computer-Use + Phone-Use 双栈 AI MCP** | 内置标准 Streamable HTTP (`POST /mcp`) 与 Stdio MCP 服务端，提供 **18 个原子操控工具**（10 个 Android 真机工具 + 8 个 Windows/macOS/Linux 电脑桌面工具：截屏、点击、拖拽、滚轮、输入、快捷键、窗口列表与切换） |

---

## 快速上手

### 1. Windows 桌面端（免安装，解压即用）

1. 前往 [Releases 最新版](https://github.com/CatEacc/android-remote/releases/latest) 下载 **`android-remote-win-x64.zip`** 并解压到任意目录。
2. 直接双击 **`AR远控.exe`** 启动（首次启动自动分配并记住随机端口至本机 `ar-config.json`）。
3. 右键右下角托盘 **AR 图标** 可开启 **开机自启**（开机静默驻留托盘）。

解压后目录结构（完全干净，不含任何个人配置）：

```text
android-remote-win-x64/
├── AR远控.exe              # 原生 64 位桌面端主程序（双击即用）
├── 双击启动_AR远控.bat     # 兼容备用启动与防火墙自动放行脚本
├── bin/                    # 内置便携版 node.exe、adb.exe、WebView2 运行时、agent.dex
├── server/                 # Node.js 零依赖后端与 MCP 服务端
├── web/                    # 桌面控制台与手机远控界面
├── scripts/                # 托盘与图标资源
├── relay/                  # 可选自建 VPS 加密中继
└── docs/                   # AI MCP 与跨网部署教程
```

### 2. Android 手机端（主控 / 被控二合一）

1. 在 [Releases 最新版](https://github.com/CatEacc/android-remote/releases/latest) 下载 **`android-remote.apk`** 安装。
2. 打开手机 App -> **快速远控 -> 扫一扫电脑二维码**，扫一次即可永久保存在「我的设备」。
3. 后续有新版时，直接在 App 内点 **本机 -> 应用版本 -> 一键检查更新** 即可自动下载并调起系统更新，无需再手动下载 APK。

### 3. Win 控 Win / macOS / Ubuntu / Debian（电脑互控）

1. **在被控电脑上启动服务**：
   - **Windows 被控端**：直接双击 `AR远控.exe`。
   - **Ubuntu / Debian / Linux (X11) 被控端**：
     ```bash
     git clone https://github.com/CatEacc/android-remote.git && cd android-remote
     bash scripts/start-linux-desktop.sh
     ```
     > 脚本会自动安装 `ffmpeg`、`xdotool`、`xclip`、`x11-utils` 并绑定 `DISPLAY`（Ubuntu 若使用 Wayland 会话遇到黑屏/无键鼠，在登录界面右下角切换为 `Ubuntu on Xorg` 即可）。
   - **macOS (Apple Silicon / Intel) 被控端**：
     ```bash
     git clone https://github.com/CatEacc/android-remote.git && cd android-remote
     bash scripts/start-mac-desktop.sh
     ```
     > 首次运行需在「系统设置 -> 隐私与安全性」为终端勾选 **屏幕录制** 与 **辅助功能**；内置 Apple VideoToolbox 60 FPS 硬编与零依赖 CoreGraphics 键鼠注入。
2. **在主控电脑上直连**：
   - 打开本机 `AR远控.exe`（或任意浏览器），点击左侧导航栏 **「远程电脑」**，填入被控电脑的局域网地址或永久域名链接（含 `?token=...` 自动提取），点 **「保存并直连」** 即可全屏 60 FPS 物理键鼠操控，支持剪贴板双向同步、文件互传与一键退出返回本机。

### 4. 像商业软件一样永久在线（两种零成本方案）

- **方案 A：绑定你自己的 Cloudflare 永久域名（推荐，手机端零额外软件）**
  - 点击桌面端底部 **「永久公网设置」**，填入你自己的 Cloudflare Tunnel 域名与 Token，勾选启动自动挂载；重启电脑自动重连，访问密钥永久保存于本机 `ar-config.json`。
- **方案 B：Tailscale / ZeroTier 虚拟局域网（免域名，P2P 低延迟）**
  - 电脑和手机各装一次免费的 Tailscale，桌面端会自动识别 `100.x.y.z` 网卡并在扫码卡片下方提供一键切换，扫一次永久保存。

---

## AI MCP 接入教程（让 AI 直接操作你的真机）

`AR远控` 启动后会自动在本地暴露标准 **Model Context Protocol (MCP)** 接口，可直接接入 **Antigravity、Claude Code、Cursor、Windsurf、Cline** 等任意 MCP 客户端。

### 第 1 步：确认电脑已连上手机并复制配置

1. 双击打开 **`AR远控.exe`**，通过 USB 线或无线调试连上你的 Android 手机（左侧「已连设备」出现机型即可）。
2. 点击左侧导航栏的 **「AI MCP / 日志」**，即可看到当前本机端口对应的标准 JSON 配置，点右上角 **「复制 JSON」**。

> 注意：绿色版首次运行会随机分配一个固定端口并保存在 `ar-config.json`（例如 `57486`），**直接从「AI MCP / 日志」复制即可自动带入你的实际端口**。如果是 `npm start` 源码运行，默认端口为 `8787`。

### 第 2 步：填入你的 AI 客户端

#### 1. Antigravity / Cursor / Windsurf / Cline（Streamable HTTP 直连，推荐）

打开客户端的 `mcp_config.json`（Cursor 路径：`Settings -> Tools & Integrations -> MCP Servers -> Add Custom MCP`），在 `mcpServers` 中粘贴：

```json
{
  "mcpServers": {
    "android-remote": {
      "url": "http://127.0.0.1:你的端口/mcp"
    }
  }
}
```

#### 2. Claude Code（命令行一行接入）

```bash
claude mcp add --transport http android-remote http://127.0.0.1:你的端口/mcp
```

#### 3. 仅支持 Stdio 的旧版客户端

```json
{
  "mcpServers": {
    "android-remote": {
      "command": "node",
      "args": ["D:/android-remote-win-x64/server/mcp-stdio.mjs"],
      "env": {
        "ANDROID_REMOTE_URL": "http://127.0.0.1:你的端口/mcp"
      }
    }
  }
}
```

### 第 3 步：直接用自然语言指挥 AI 操控手机

配置完成后刷新 MCP 工具列表，即可直接发指令，例如：
- `调用 list_devices 看看连了哪台手机，然后 screenshot 截一张图发我`
- `用 list_apps 找到设置并 launch_app 打开，再用 dump_ui_tree 查看当前页面结构`
- `帮我打开指定 App，点进登录页后用 get_logcat 排查有没有报错`

完整 10 个 MCP 工具参数说明见 [docs/MCP_GUIDE.md](./docs/MCP_GUIDE.md)。

---

## 隐私与开源承诺

- **100% 开源可审计（Apache-2.0）**：零 npm 第三方依赖，零广告统计 SDK。
- **零中心代管服务器**：所有画面流、文件传输、永久域名 Token 与访问密钥**仅存储在用户自己的本机 `ar-config.json`**，绝不经过作者任何服务器。

---

## 开发者源码运行

```bash
git clone https://github.com/CatEacc/android-remote.git
cd android-remote
npm start
# 默认监听 http://127.0.0.1:8787
```

由 **猫e/acc (CatEacc)** 维护 · 更多开源工具见 [cateacc.github.io](https://cateacc.github.io/)。

[![CatEacc/android-remote MCP server](https://glama.ai/mcp/servers/CatEacc/android-remote/badges/score.svg)](https://glama.ai/mcp/servers/CatEacc/android-remote)

> **免责声明**：本项目仅供个人设备合法远程办公、开发调试、自动化测试与技术学习使用，请遵守当地法律法规，切勿用于未经授权的设备访问。
