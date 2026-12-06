# android-remote — Windows One-Click Installer & Launcher
# Usage: irm https://raw.githubusercontent.com/CatEacc/android-remote/main/install.ps1 | iex
$ErrorActionPreference = "Stop"

$InstallDir = if ($env:ANDROID_REMOTE_DIR) { $env:ANDROID_REMOTE_DIR } else { Join-Path $HOME "android-remote" }
$Port = if ($env:PORT) { $env:PORT } else { "8787" }
$RepoZip = "https://github.com/CatEacc/android-remote/archive/refs/heads/main.zip"
$DexUrl = "https://github.com/CatEacc/android-remote/releases/latest/download/android-remote-agent.dex"

Write-Host ""
Write-Host "=== android-remote One-Click Installer (Windows) ===" -ForegroundColor Cyan

# 1. Verify Node.js 20+
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
  Write-Host "[!] Node.js 20+ is required. Installing via winget (or install from https://nodejs.org)..." -ForegroundColor Yellow
  if (Get-Command winget -ErrorAction SilentlyContinue) {
    winget install -e --id OpenJS.NodeJS.LTS --accept-source-agreements --accept-package-agreements
    Write-Host "[i] Please reopen PowerShell and re-run this one-click command." -ForegroundColor Green
    exit 0
  }
  throw "Node.js 20+ not found. Please install Node.js LTS from https://nodejs.org/"
}
$nodeVer = (& node -v).Trim()
Write-Host "[OK] Node.js detected: $nodeVer" -ForegroundColor Green

# 2. Download & extract android-remote (no git required)
$tmpZip = Join-Path $env:TEMP "android-remote-main.zip"
$tmpExtract = Join-Path $env:TEMP "android-remote-extract"
Write-Host "[*] Downloading android-remote..."
Invoke-WebRequest -Uri $RepoZip -OutFile $tmpZip -UseBasicParsing
if (Test-Path $tmpExtract) { Remove-Item -Recurse -Force $tmpExtract }
Expand-Archive -Path $tmpZip -DestinationPath $tmpExtract -Force

New-Item -ItemType Directory -Force -Path $InstallDir | Out-Null
$srcRoot = Join-Path $tmpExtract "android-remote-main"
Copy-Item -Path (Join-Path $srcRoot "*") -Destination $InstallDir -Recurse -Force
Remove-Item -Force $tmpZip -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force $tmpExtract -ErrorAction SilentlyContinue
Write-Host "[OK] Installed to: $InstallDir" -ForegroundColor Green

# 3. Install official Google adb.exe into ./bin if missing
$adbBin = Join-Path $InstallDir "bin\adb.exe"
if (-not (Test-Path $adbBin)) {
  Write-Host "[*] Downloading official Google platform-tools (adb.exe)..."
  & powershell -ExecutionPolicy Bypass -File (Join-Path $InstallDir "scripts\setup-adb.ps1")
} else {
  Write-Host "[OK] adb.exe already present." -ForegroundColor Green
}

# 4. Download prebuilt android-remote-agent.dex from latest Release
$dexBin = Join-Path $InstallDir "bin\android-remote-agent.dex"
Write-Host "[*] Downloading android-remote-agent.dex..."
try {
  Invoke-WebRequest -Uri $DexUrl -OutFile $dexBin -UseBasicParsing
  Write-Host "[OK] android-remote-agent.dex ready." -ForegroundColor Green
} catch {
  Write-Host "[!] Could not download android-remote-agent.dex (basic streaming & MCP still work): $($_.Exception.Message)" -ForegroundColor Yellow
}

# 5. Launch server & open browser
$url = "http://127.0.0.1:$Port"
Write-Host ""
Write-Host "[OK] Starting android-remote on $url ..." -ForegroundColor Green
Start-Process $url
Set-Location $InstallDir
& node (Join-Path $InstallDir "server\index.mjs") --port $Port
