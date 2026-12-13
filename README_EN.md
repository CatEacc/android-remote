<div align="center">
  <img src="./android_banner.svg" alt="AR Remote — CatEacc" width="100%" />

  <h1>AR Remote (android-remote)</h1>
  <p><b>Zero-Dependency Cross-Platform 60 FPS Remote Control & Computer-Use + Phone-Use AI MCP Platform</b></p>
  <p>Native Windows <code>AR远控.exe</code> (135 KB) · <b>Win <-> Win / macOS / Ubuntu / Debian</b> · Phone <-> PC · PC <-> Android (60 FPS + 48kHz Audio) · <b>18 AI MCP Tools</b></p>

  <p>
    <a href="https://github.com/CatEacc/android-remote/releases/latest"><img src="https://img.shields.io/github/v/release/CatEacc/android-remote?style=flat-square&color=111111" alt="Release" /></a>
    <a href="https://github.com/CatEacc/android-remote/stargazers"><img src="https://img.shields.io/github/stars/CatEacc/android-remote?style=flat-square&color=14b8a6&label=Stars" alt="Stars" /></a>
    <a href="https://github.com/CatEacc/android-remote/actions/workflows/build-win-bundle.yml"><img src="https://img.shields.io/github/actions/workflow/status/CatEacc/android-remote/build-win-bundle.yml?style=flat-square&label=Windows%20EXE" alt="Windows EXE CI" /></a>
    <a href="https://github.com/CatEacc/android-remote/actions/workflows/build-apks.yml"><img src="https://img.shields.io/github/actions/workflow/status/CatEacc/android-remote/build-apks.yml?style=flat-square&label=Android%20APK" alt="Android APK CI" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-Apache--2.0-ffd600?style=flat-square&labelColor=111111" alt="Apache-2.0" /></a>
    <a href="https://mcpservers.org/servers/cateacc/android-remote"><img src="https://mcpservers.org/badge.svg" alt="Listed on mcpservers.org" height="20" /></a>
  </p>

  <p>
    <a href="./README.md">简体中文</a> ·
    <a href="https://github.com/CatEacc/android-remote/releases/latest">Download Latest</a> ·
    <a href="./docs/MCP_GUIDE.md">AI MCP Guide</a> ·
    <a href="./docs/VPS_RELAY_GUIDE.md">Self-Hosted Relay</a>
  </p>
</div>

---

## UI Preview

<div align="center">
  <img src="./docs/preview_desktop.png" alt="AR Remote Desktop Workbench Preview" width="92%" />
  <br /><br />
  <img src="./docs/preview_mobile.png" alt="AR Remote Android Dual-Theme APK Preview" width="92%" />
</div>

---

## Highlights

- **Cross-Platform PC-to-PC (Windows / macOS / Ubuntu / Debian)**:
  - Hardware-accelerated 60 FPS H.264 streaming: **Windows DXGI `ddagrab` + NVENC / QSV / AMF**, **macOS `avfoundation` + VideoToolbox + zero-dependency CoreGraphics input**, **Linux (Ubuntu/Debian X11) `x11grab` + `xdotool`**.
  - **No lag build-up**: WebCodecs hardware decoder drops stale delta frames when `decodeQueueSize > 2` and renders onto a `desynchronized` low-latency canvas.
  - Built-in **Remote PC Host Book**, physical mouse hover/left/middle/right/drag/wheel passthrough, physical keyboard & shortcut passthrough, bidirectional clipboard sync, and active remote viewer kick guard.
- **Phone -> PC Ergonomics**:
  - **Native touch gestures**: two-finger scroll for mouse wheel, single-finger long-press for right-click.
  - **Desktop Window Switcher & Quick App Launcher**: switch open PC windows or launch apps with large mobile-friendly cards instead of tapping tiny taskbar icons.
  - **One-tap mobile-friendly resolution (720p)**: automatically restores the host's original resolution upon disconnect.
  - Floating draggable virtual mouse, 3-tab PC soft keyboard, bidirectional file transfer, host mute while connected, and auto-lock on exit.
- **PC -> Android (60 FPS + 48kHz Audio)**:
  - Hardware H.264 (2M / 4M / 12M 1080p), 48kHz stereo audio forwarding, screen-off privacy mode, wireless ADB QR pairing + mDNS auto-reconnect, and 369 KB zero-SDK dual-theme Android APK with native one-tap in-app updater.
- **Computer-Use + Phone-Use Dual-Stack AI MCP Server (18 Tools)**:
  - Built-in Streamable HTTP (`POST /mcp`) and Stdio MCP server compatible with **Antigravity, Claude Code, Cursor, Windsurf, and Cline**.
  - **10 Android Phone-Use tools**: `list_devices`, `screenshot`, `tap`, `swipe`, `type_text`, `press_key`, `list_apps`, `launch_app`, `dump_ui_tree`, `get_logcat`.
  - **8 Cross-Platform Desktop Computer-Use tools**: `desktop_screenshot`, `desktop_click`, `desktop_drag`, `desktop_scroll`, `desktop_type`, `desktop_combo`, `desktop_list_windows`, `desktop_focus_window`.
- **Zero Central Server / Privacy First**:
  - Self-hosted on your own machine (`Apache-2.0`). Supports LAN direct, **BYO Cloudflare Named Tunnel** (stored locally in `ar-config.json`), **Tailscale / ZeroTier P2P**, or your own `relay/` VPS.

---

## Quick Start

### Windows (Zero-Install Portable Bundle)
Download `android-remote-win-x64.zip` from [Releases](https://github.com/CatEacc/android-remote/releases/latest), unzip, and double-click **`AR远控.exe`** (bundles portable Node.js, ADB, and WebView2 runtime).

### Ubuntu / Debian / Linux (X11 Desktop Host)
```bash
git clone https://github.com/CatEacc/android-remote.git && cd android-remote
bash scripts/start-linux-desktop.sh
```

### macOS (Apple Silicon & Intel Host)
```bash
git clone https://github.com/CatEacc/android-remote.git && cd android-remote
bash scripts/start-mac-desktop.sh
```

### Connect AI Clients via MCP
```json
{
  "mcpServers": {
    "android-remote": {
      "url": "http://127.0.0.1:8787/mcp"
    }
  }
}
```
*(When using the portable Windows bundle, copy the exact assigned port from **AI MCP / Logs** in the left sidebar.)*

---

## License

Licensed under [Apache-2.0](./LICENSE). Intended solely for authorized personal device management, remote assistance, and automated testing.
