# android-remote

<p align="left">
  <a href="https://github.com/CatEacc/android-remote/releases/latest"><img src="https://img.shields.io/github/v/release/CatEacc/android-remote?style=flat-square&color=0969da" alt="Release" /></a>
  <img src="https://img.shields.io/badge/Node.js-20%2B-2da44e?style=flat-square" alt="Node.js 20+" />
  <img src="https://img.shields.io/badge/Dependencies-Zero-0e75b6?style=flat-square" alt="Zero Dependencies" />
  <a href="https://github.com/CatEacc/android-remote/blob/main/LICENSE"><img src="https://img.shields.io/github/license/CatEacc/android-remote?style=flat-square&color=8250df" alt="License" /></a>
</p>

**零第三方依赖、免装手机 APK 的开源 Android 浏览器远控与 AI Phone-Use MCP 平台。**

在浏览器里直接以 **60 FPS 硬件 H.264** 操控真实 Android 手机，支持 **原生扫码无线配对、48kHz 立体声音频转发、仅息屏防偷窥、真实彩色图标应用抽屉**，内置 **10 个标准 AI MCP 工具**（含控件树精准定位）以及 **自建 VPS 加密中继**。

---

## 核心特性

| 模块 | 能力说明 |
| --- | --- |
| **60 FPS 硬件投屏** | 手机原生硬件 H.264 编码 + 浏览器 WebCodecs 硬件解码，免装手机 APK、免 FFmpeg |
| **扫码无线配对** | 内置零依赖二维码生成器 + `adb mdns` 自动发现，手机扫一扫自动配对并直连 |
| **48kHz 音频转发** | 免 Root 采集系统媒体音频，浏览器 Web Audio API 实时播放，一键开关 |
| **仅熄灭实体屏** | 底层关闭实体 OLED 屏幕供电（Android 14/15/16 兼容），手机全黑省电不断连，电脑照常 60 FPS 操控 |
| **真实图标抽屉** | 左侧可收起 3 列应用抽屉，实时读取手机全部已安装 App 的真实高清 PNG 图标与本地化名称，支持搜索秒开 |
| **桌面自然交互** | 鼠标滚轮翻页、右键返回、长按选字复制（`>= 420ms`）、电脑物理键盘直连手机原生输入法（兼容中文与防风控） |
| **AI MCP 引擎** | 内置 10 个标准 MCP 工具（含 `dump_ui_tree` 控件树精准定位与 `get_logcat`），支持 HTTP 直连与 Stdio 双模式 |
| **VPS 加密中继** | 内置零依赖反向 WebSocket 隧道 + Token 认证，外出时通过自己 VPS 的 HTTPS 域名远程操控家里手机 |

---

## 一键安装启动（免 Git / 自动配好 ADB 与 DEX）

**Windows（PowerShell 一行搞定）：**

```powershell
irm https://raw.githubusercontent.com/CatEacc/android-remote/main/install.ps1 | iex
```

**Linux / macOS（一行搞定）：**

```bash
bash <(curl -Ls https://raw.githubusercontent.com/CatEacc/android-remote/main/install.sh)
```

> 自动拉取项目代码、官方 `adb`、云端编译版 `android-remote-agent.dex` 并直接启动控制台（如需自定义端口，运行前设置 `PORT=9000` 或启动时加 `--port 9000`）。

---

## 手动部署（3 步上手）

前置要求：**Node.js 20+**（无需 `npm install`，零第三方依赖）。

### 1. 获取项目与官方 ADB

```bash
git clone https://github.com/CatEacc/android-remote.git
cd android-remote
```

Windows 可一键从 Google 官方拉取 `adb.exe` 到 `./bin/`（Linux / macOS 安装系统 `adb` 即可）：

```powershell
powershell -ExecutionPolicy Bypass -File scripts/setup-adb.ps1
```

### 2. 放入手机端辅助组件（推荐）

从 [Releases](https://github.com/CatEacc/android-remote/releases/latest) 下载 **`android-remote-agent.dex`**（约 14 KB），放到项目目录的 `./bin/android-remote-agent.dex` 即可解锁 **真实 App 图标、声音转发与仅息屏**（不放也能直接跑基础投屏与 AI MCP）。

### 3. 启动本地控制台

```bash
# 默认端口 8787
npm start

# 自定义任意端口（例如 9000）
node server/index.mjs --port 9000
# 或环境变量：PORT=9000 npm start（PowerShell: $env:PORT=9000; npm start）
```

浏览器打开 `http://127.0.0.1:<端口>` 即可使用。

---

## 连接手机

先在手机 `开发者选项` 中开启 **USB 调试**（部分定制系统需同时开启 **USB 调试（安全设置）** 才允许注入触控）：

- **方式 A：USB 数据线**：插上电脑，手机点击“允许 USB 调试”即可自动识别。
- **方式 B：Wi-Fi 扫码无线连接（推荐，Android 11+）**：
  1. 手机与电脑连同一个 Wi-Fi，进入 `开发者选项 -> 无线调试`；
  2. 在网页点击右上角 **`扫码配对`**，手机点击 **`使用二维码配对设备`** 对准屏幕扫一下，自动完成配对与连接；
  3. 后续重连直接点弹窗底部的 **局域网已发现设备 -> 直连**。

---

## 桌面操控速查

| 操作 | 手机端效果 |
| --- | --- |
| 左键轻点 | 点击屏幕（Tap） |
| 左键按住 >= 0.42 秒 | 原地长按（选字复制 / 长按图标） |
| 左键拖拽 | 滑动屏幕（Swipe） |
| 鼠标滚轮上下滚 | 平滑上下翻页 |
| 鼠标右键 | 返回上一页（BACK） |
| 直接敲电脑键盘 | 映射为安卓硬件按键直连手机原生输入法（支持中文联想） |
| 点击底部 `仅息屏` | 仅熄灭手机实体屏，系统保持唤醒不断连；按手机电源键即可亮屏 |

---

## AI MCP 接入（Claude Code / Cursor / Antigravity）

启动 `android-remote` 后，MCP 服务自动就绪（端口跟随 `--port` 自动变化），完整配置与 10 个工具说明见 **[AI MCP 接入通用教程](docs/MCP_GUIDE.md)**。

**方式 A：HTTP 直连（推荐）**

```json
{
  "mcpServers": {
    "android-remote": {
      "url": "http://127.0.0.1:8787/mcp"
    }
  }
}
```

Claude Code 一行命令接入：

```bash
claude mcp add --transport http android-remote http://127.0.0.1:8787/mcp
```

**方式 B：Stdio 模式**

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

---

## 跨网远程操控（自建 VPS 加密中继）

外出时可通过自己的 VPS 搭建加密反向隧道，无需家里有公网 IP，完整部署步骤见 **[VPS 加密中继部署教程](docs/VPS_RELAY_GUIDE.md)**：

```text
外出浏览器 / VPS 上的 AI 客户端  --(HTTPS/WSS + Token)-->  你的 VPS (relay-server.mjs)
                                                               ^  单条加密出站隧道
                                                               |
                                                      家里电脑 (relay-client.mjs) -> Android 手机
```

---

## 安全与目录结构

- **默认仅本机可访问**：服务端默认监听 `127.0.0.1`，不对外网暴露端口；如需局域网或远程鉴权可设置 `ANDROID_REMOTE_TOKEN`。
- **数据不出本地**：画面流、音频流、应用图标与控件树均只在本地内存或你自己的私有中继中流转，不经过任何第三方服务器。

```text
android-remote/
├── server/          # 零依赖 Node.js 服务端、ADB 驱动、二维码生成与 MCP Server
├── web/             # 双抽屉暗色液态玻璃 Web 控制台（WebCodecs H.264 + Web Audio）
├── android-agent/   # 手机端轻量 DEX 源码（GitHub Actions 云端编译，本地免装 Java）
├── relay/           # 零依赖自建 VPS 加密中继服务端与家庭客户端
├── scripts/         # Windows 官方 Google platform-tools (adb.exe) 一键拉取脚本
└── docs/            # AI MCP 接入教程与 VPS 中继部署教程
```

## 开源协议

本项目基于 **Apache License 2.0** 开源，详见 [LICENSE](LICENSE)。
