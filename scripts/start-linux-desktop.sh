#!/usr/bin/env bash
# CatEacc/android-remote — Linux (Ubuntu / Debian / Fedora / Arch) Desktop Host Launcher
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

echo "=== AR远控 (android-remote) Linux 桌面被控端 ==="

if ! command -v node >/dev/null 2>&1; then
  echo "[错误] 未检测到 Node.js (需要 v20+)。请先安装 Node.js 20+ 后重试。"
  exit 1
fi

MISSING=()
for bin in ffmpeg xdotool xclip xdpyinfo; do
  command -v "$bin" >/dev/null 2>&1 || MISSING+=("$bin")
done

if [ "${#MISSING[@]}" -gt 0 ]; then
  echo "[提示] 缺少桌面远控依赖: ${MISSING[*]}"
  if command -v apt-get >/dev/null 2>&1; then
    echo "[安装] 正在通过 apt 安装 ffmpeg xdotool xclip x11-utils ..."
    sudo apt-get update -y && sudo apt-get install -y ffmpeg xdotool xclip x11-utils
  elif command -v dnf >/dev/null 2>&1; then
    sudo dnf install -y ffmpeg xdotool xclip xdpyinfo
  elif command -v pacman >/dev/null 2>&1; then
    sudo pacman -Sy --noconfirm ffmpeg xdotool xclip xorg-xdpyinfo
  else
    echo "[提示] 请手动安装上述依赖后重新运行。"
  fi
fi

if [ "${XDG_SESSION_TYPE:-}" = "wayland" ]; then
  echo "[注意] 检测到当前为 Wayland 会话。若遇到黑屏或键鼠无法注入，请在登录界面右下角齿轮切换为 'Ubuntu on Xorg (X11)'。"
fi

if [ -z "${DISPLAY:-}" ]; then
  FIRST_X=$(ls /tmp/.X11-unix/ 2>/dev/null | grep -E '^X[0-9]+$' | head -n 1 || true)
  if [ -n "$FIRST_X" ]; then
    export DISPLAY=":${FIRST_X#X}"
    echo "[信息] 自动绑定图形显示: DISPLAY=${DISPLAY}"
  else
    export DISPLAY=":0"
  fi
fi

cd "$ROOT_DIR"
exec node server/index.mjs "$@"
