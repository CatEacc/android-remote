#!/usr/bin/env bash
# android-remote — Linux / macOS One-Click Installer & Launcher
# Usage: bash <(curl -Ls https://raw.githubusercontent.com/CatEacc/android-remote/main/install.sh)
set -euo pipefail

INSTALL_DIR="${ANDROID_REMOTE_DIR:-$HOME/android-remote}"
PORT="${PORT:-8787}"
REPO_TAR="https://github.com/CatEacc/android-remote/archive/refs/heads/main.tar.gz"
DEX_URL="https://github.com/CatEacc/android-remote/releases/latest/download/android-remote-agent.dex"

while [[ $# -gt 0 ]]; do
  case "$1" in
    -p|--port) PORT="$2"; shift 2 ;;
    --dir) INSTALL_DIR="$2"; shift 2 ;;
    *) shift ;;
  esac
done

echo "=== android-remote One-Click Installer (Linux / macOS) ==="

if ! command -v node >/dev/null 2>&1; then
  echo "[!] Node.js 20+ is required. Please install Node.js LTS from https://nodejs.org/ and re-run."
  exit 1
fi
echo "[OK] Node.js detected: $(node -v)"

if ! command -v adb >/dev/null 2>&1; then
  echo "[!] adb not found on PATH. Installing android-tools-adb if possible..."
  if command -v apt-get >/dev/null 2>&1; then
    sudo apt-get update -y && sudo apt-get install -y adb
  elif command -v brew >/dev/null 2>&1; then
    brew install android-platform-tools
  else
    echo "[!] Please install Android platform-tools (adb) manually."
  fi
else
  echo "[OK] adb detected: $(adb version | head -n 1)"
fi

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

echo "[*] Downloading android-remote..."
curl -fsSL "$REPO_TAR" -o "$TMP_DIR/repo.tar.gz"
tar -xzf "$TMP_DIR/repo.tar.gz" -C "$TMP_DIR"

mkdir -p "$INSTALL_DIR/bin"
cp -a "$TMP_DIR/android-remote-main/." "$INSTALL_DIR/"
echo "[OK] Installed to: $INSTALL_DIR"

echo "[*] Downloading android-remote-agent.dex..."
if curl -fsSL "$DEX_URL" -o "$INSTALL_DIR/bin/android-remote-agent.dex"; then
  echo "[OK] android-remote-agent.dex ready."
else
  echo "[!] Could not download android-remote-agent.dex (basic streaming & MCP still work)."
fi

echo ""
echo "[OK] Starting android-remote on http://127.0.0.1:${PORT}"
cd "$INSTALL_DIR"
exec node server/index.mjs --port "$PORT"
