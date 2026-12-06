# CatEacc/android-remote | https://github.com/CatEacc/android-remote | Channel: https://t.me/CatCryptoMaster
# Windows System Tray Host (Zero-Console Background Mode)
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RootDir = Split-Path -Parent $ScriptDir
$NodeExe = Join-Path $RootDir "bin\node.exe"
$ServerJs = Join-Path $RootDir "server\index.mjs"
$ConfigPath = Join-Path $RootDir "ar-config.json"
$IconPath = Join-Path $ScriptDir "ar.ico"

# Read saved port or pick a free random port
$Port = 0
if (Test-Path $ConfigPath) {
  try {
    $cfg = Get-Content $ConfigPath -Raw | ConvertFrom-Json
    if ($cfg.port -ge 1024 -and $cfg.port -le 65535) { $Port = [int]$cfg.port }
  } catch {}
}
if ($Port -eq 0) {
  $Port = Get-Random -Minimum 20000 -Maximum 55000
  @{ port = $Port } | ConvertTo-Json | Set-Content -Path $ConfigPath -Encoding UTF8
}

$Url = "http://127.0.0.1:$Port"

function Open-ArWindow {
  $candidates = @(
    "$env:ProgramFiles (x86)\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe",
    "$env:ProgramFiles\Google\Chrome\Application\chrome.exe",
    "$env:ProgramFiles (x86)\Google\Chrome\Application\chrome.exe",
    "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe"
  )
  $bin = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
  if ($bin) {
    $profile = Join-Path $env:TEMP "ar-remote-desktop-profile"
    Start-Process $bin -ArgumentList "--app=$Url", "--window-size=1180,760", "--user-data-dir=$profile", "--disable-extensions", "--no-first-run", "--no-default-browser-check"
  } else {
    Start-Process $Url
  }
}

# Start Node.js server silently without console window
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $NodeExe
$psi.Arguments = "`"$ServerJs`" --host 0.0.0.0 --port $Port"
$psi.WorkingDirectory = $RootDir
$psi.UseShellExecute = $false
$psi.CreateNoWindow = $true
$nodeProc = [System.Diagnostics.Process]::Start($psi)

# Build System Tray NotifyIcon
$tray = New-Object System.Windows.Forms.NotifyIcon
if (Test-Path $IconPath) {
  $tray.Icon = New-Object System.Drawing.Icon($IconPath)
} else {
  $tray.Icon = [System.Drawing.SystemIcons]::Application
}
$tray.Text = "AR远控 (CatEacc) - 端口 $Port"
$tray.Visible = $true

$menu = New-Object System.Windows.Forms.ContextMenuStrip
$itemOpen = $menu.Items.Add("打开 AR远控 窗口")
$itemOpen.Add_Click({ Open-ArWindow })
$menu.Items.Add("-") | Out-Null
$itemExit = $menu.Items.Add("退出 AR远控")
$itemExit.Add_Click({
  $tray.Visible = $false
  $tray.Dispose()
  if ($nodeProc -and -not $nodeProc.HasExited) { try { $nodeProc.Kill() } catch {} }
  try {
    Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
      Where-Object { $_.CommandLine -like '*ar-remote-desktop-profile*' -or $_.ExecutablePath -like "$RootDir\bin\*" } |
      ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  } catch {}
  [System.Windows.Forms.Application]::Exit()
})
$tray.ContextMenuStrip = $menu
$tray.Add_MouseClick({
  param($s, $e)
  if ($e.Button -eq [System.Windows.Forms.MouseButtons]::Left) { Open-ArWindow }
})

# Wait briefly for server listen then open standalone window
Start-Sleep -Milliseconds 900
Open-ArWindow

[System.Windows.Forms.Application]::Run()
