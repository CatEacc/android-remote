# CatEacc/android-remote | https://github.com/CatEacc/android-remote | Channel: https://t.me/CatCryptoMaster
# android-remote Helper — Download official Google Android Platform Tools (adb.exe) into ./bin
$ErrorActionPreference = "Stop"

$RootDir = Split-Path -Parent $PSScriptRoot
$BinDir = Join-Path $RootDir "bin"
$ZipPath = Join-Path $env:TEMP "platform-tools-latest-windows.zip"
$ExtractDir = Join-Path $env:TEMP "android-remote-platform-tools"
$Url = "https://dl.google.com/android/repository/platform-tools-latest-windows.zip"

Write-Host "Downloading official Google platform-tools from $Url ..."
Invoke-WebRequest -Uri $Url -OutFile $ZipPath -UseBasicParsing

if (Test-Path $ExtractDir) { Remove-Item -Recurse -Force $ExtractDir }
Expand-Archive -Path $ZipPath -DestinationPath $ExtractDir -Force

New-Item -ItemType Directory -Force -Path $BinDir | Out-Null
$Files = @("adb.exe", "AdbWinApi.dll", "AdbWinUsbApi.dll")
foreach ($f in $Files) {
  Copy-Item -Path (Join-Path $ExtractDir "platform-tools\$f") -Destination (Join-Path $BinDir $f) -Force
}

Remove-Item -Force $ZipPath -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force $ExtractDir -ErrorAction SilentlyContinue

Write-Host "Done. Verifying adb version:"
& (Join-Path $BinDir "adb.exe") version
