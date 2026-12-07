# CatEacc/android-remote — Windows Portrait Virtual Display Setup (Snug-style 9:20 Phone Screen)
# Downloads official open-source VirtualDrivers/Virtual-Display-Driver (IddCx) and adds phone portrait modes (720x1600, 1080x2400, 540x1200, 828x1792).
# Run in Administrator PowerShell.

$ErrorActionPreference = "Stop"

$isAdmin = ([Security.Principal.WindowsPrincipal] [Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
    Write-Host "[提示] 需要管理员权限安装 Windows 虚拟显示器驱动，请右键 PowerShell 选择「以管理员身份运行」后再执行本脚本。" -ForegroundColor Yellow
    exit 1
}

$vddDir = "C:\VirtualDisplayDriver"
New-Item -ItemType Directory -Force -Path $vddDir | Out-Null

Write-Host "[1/3] 正在写入手机竖屏 (9:20 / 9:19.5) 与平板虚拟屏分辨率配置..."
$xml = @"
<?xml version="1.0" encoding="UTF-8"?>
<vdd_settings>
  <monitors>
    <count>1</count>
  </monitors>
  <gpu>
    <friendlyname>default</friendlyname>
  </gpu>
  <global>
    <g_refresh_rate>60</g_refresh_rate>
  </global>
  <resolutions>
    <resolution><width>720</width><height>1600</height><refresh_rate>60</refresh_rate></resolution>
    <resolution><width>540</width><height>1200</height><refresh_rate>60</refresh_rate></resolution>
    <resolution><width>1080</width><height>2400</height><refresh_rate>60</refresh_rate></resolution>
    <resolution><width>828</width><height>1792</height><refresh_rate>60</refresh_rate></resolution>
    <resolution><width>1200</width><height>1920</height><refresh_rate>60</refresh_rate></resolution>
    <resolution><width>1920</width><height>1080</height><refresh_rate>60</refresh_rate></resolution>
  </resolutions>
  <options>
    <CustomEdid>false</CustomEdid>
    <PreventSpoof>false</PreventSpoof>
    <HardwareCursor>true</HardwareCursor>
    <SDR10bit>false</SDR10bit>
    <HDRPlus>false</HDRPlus>
    <logging>false</logging>
    <debuglogging>false</debuglogging>
  </options>
</vdd_settings>
"@
[System.IO.File]::WriteAllText("$vddDir\vdd_settings.xml", $xml, [System.Text.UTF8Encoding]::new($false))

Write-Host "[2/3] 正在从 GitHub 下载官方 VirtualDisplayDriver-x64.Driver.Only.zip (~189 KB)..."
$api = Invoke-RestMethod -Uri "https://api.github.com/repos/VirtualDrivers/Virtual-Display-Driver/releases/latest" -Headers @{ "User-Agent" = "AR-Remote-VDD" }
$asset = $api.assets | Where-Object { $_.name -eq "VirtualDisplayDriver-x64.Driver.Only.zip" } | Select-Object -First 1
if (-not $asset) { throw "未找到 VirtualDisplayDriver-x64.Driver.Only.zip" }
$zipPath = "$env:TEMP\VirtualDisplayDriver-x64.zip"
Invoke-WebRequest -Uri $asset.browser_download_url -OutFile $zipPath
Expand-Archive -Path $zipPath -DestinationPath $vddDir -Force
Remove-Item -Force $zipPath -ErrorAction SilentlyContinue

Write-Host "[3/3] 正在安装虚拟显示器驱动 (pnputil)..."
$inf = Get-ChildItem -Path $vddDir -Recurse -Filter "*.inf" | Select-Object -First 1
if (-not $inf) { throw "解压目录中未找到 .inf 驱动文件" }
$cer = Get-ChildItem -Path $vddDir -Recurse -Filter "*.cer" | Select-Object -First 1
if ($cer) {
    certutil -addstore -f Root $cer.FullName | Out-Null
    certutil -addstore -f TrustedPublisher $cer.FullName | Out-Null
}
pnputil /add-driver $inf.FullName /install

Write-Host ""
Write-Host "=== 安装完成！===" -ForegroundColor Green
Write-Host "1. 打开 Windows「设置 -> 系统 -> 屏幕」，找到新增的虚拟显示器（通常为显示器 2），将分辨率设为 720x1600（或 540x1200）并选「扩展这些显示器」。"
Write-Host "2. 手机连上 AR远控 后，点侧边栏「操作 -> 专属屏幕选择」，切到「竖屏虚拟屏 720x1600」，即可获得与 Snug 同款的手机竖屏 100% 铺满无黑边体验！"
