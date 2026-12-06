#!/usr/bin/env bash
# CatEacc/android-remote — macOS (Apple Silicon & Intel) Desktop Host Launcher
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

echo "=== AR远控 (android-remote) macOS 桌面被控端 ==="

if ! command -v node >/dev/null 2>&1; then
  echo "[错误] 未检测到 Node.js (需要 v20+)。请先运行: brew install node"
  exit 1
fi

if ! command -v ffmpeg >/dev/null 2>&1 && [ ! -x /opt/homebrew/bin/ffmpeg ] && [ ! -x /usr/local/bin/ffmpeg ]; then
  echo "[提示] 未检测到 ffmpeg（用于 60 FPS VideoToolbox 硬件推流）。"
  if command -v brew >/dev/null 2>&1; then
    echo "[安装] 正在通过 Homebrew 安装 ffmpeg ..."
    brew install ffmpeg
  else
    echo "[提示] 请先安装 Homebrew 与 ffmpeg: brew install ffmpeg（未安装时会自动降级为低帧率截图流）"
  fi
fi

echo "[权限提醒] 首次在 macOS 被控时，请在「系统设置 -> 隐私与安全性」为当前终端勾选："
echo "  1) 屏幕录制与系统录音 (Screen Recording)"
echo "  2) 辅助功能 (Accessibility，用于键鼠操控)"

cd "$ROOT_DIR"
exec node server/index.mjs "$@"
