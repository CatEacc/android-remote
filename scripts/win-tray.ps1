# CatEacc/android-remote | https://github.com/CatEacc/android-remote | Channel: https://t.me/CatCryptoMaster
# Windows System Tray Host (Zero-Console Background Mode + Modern Rounded Menu + Auto-Start)
param(
  [switch]$Silent
)

Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

# Enable High-DPI awareness & custom modern white card ToolStrip renderer + Win11 rounded corners
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -TypeDefinition @"
using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;
using System.Windows.Forms;

public static class ArTrayUi {
  [DllImport("dwmapi.dll", CharSet = CharSet.Unicode, PreserveSig = true)]
  private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

  public static void EnableRoundedCorners(IntPtr hwnd) {
    try {
      int pref = 2; // DWMWCP_ROUND
      DwmSetWindowAttribute(hwnd, 33, ref pref, sizeof(int));
    } catch {}
  }

  public static Bitmap CreateIcon(string kind, Color color) {
    var bmp = new Bitmap(20, 20);
    using (var g = Graphics.FromImage(bmp)) {
      g.SmoothingMode = SmoothingMode.AntiAlias;
      g.PixelOffsetMode = PixelOffsetMode.HighQuality;
      using (var pen = new Pen(color, 1.65f)) {
        pen.StartCap = LineCap.Round;
        pen.EndCap = LineCap.Round;
        pen.LineJoin = LineJoin.Round;
        if (kind == "home") {
          g.DrawPath(pen, RoundedHome());
          g.DrawLine(pen, 8.2f, 13.5f, 11.8f, 13.5f);
        } else if (kind == "autostart") {
          g.DrawEllipse(pen, 3f, 3f, 14f, 14f);
          g.DrawLines(pen, new PointF[] { new PointF(6.5f, 10.2f), new PointF(9.1f, 12.8f), new PointF(13.8f, 7.6f) });
        } else if (kind == "autostart_off") {
          g.DrawEllipse(pen, 3f, 3f, 14f, 14f);
          g.DrawLine(pen, 10f, 6.2f, 10f, 10.2f);
          g.DrawLine(pen, 10f, 10.2f, 12.8f, 11.8f);
        } else if (kind == "update") {
          g.DrawArc(pen, 3.2f, 3.2f, 13.6f, 13.6f, 25, 300);
          g.DrawLines(pen, new PointF[] { new PointF(13.2f, 3.5f), new PointF(16.6f, 4.4f), new PointF(15.6f, 7.8f) });
        } else if (kind == "power") {
          g.DrawArc(pen, 3.5f, 4f, 13f, 13f, -55, 290);
          g.DrawLine(pen, 10f, 2.5f, 10f, 9.5f);
        }
      }
    }
    return bmp;
  }

  private static GraphicsPath RoundedHome() {
    var p = new GraphicsPath();
    p.AddLines(new PointF[] {
      new PointF(3.2f, 8.6f),
      new PointF(10f, 3.2f),
      new PointF(16.8f, 8.6f),
      new PointF(16.8f, 15.6f),
      new PointF(3.2f, 15.6f)
    });
    p.CloseFigure();
    return p;
  }
}

public class ArModernRenderer : ToolStripProfessionalRenderer {
  protected override void OnRenderToolStripBackground(ToolStripRenderEventArgs e) {
    using (var b = new SolidBrush(Color.White)) {
      e.Graphics.FillRectangle(b, e.AffectedBounds);
    }
  }

  protected override void OnRenderImageMargin(ToolStripRenderEventArgs e) {
    using (var b = new SolidBrush(Color.White)) {
      e.Graphics.FillRectangle(b, e.AffectedBounds);
    }
  }

  protected override void OnRenderToolStripBorder(ToolStripRenderEventArgs e) {
    using (var pen = new Pen(Color.FromArgb(229, 231, 235), 1f)) {
      var r = new Rectangle(0, 0, e.AffectedBounds.Width - 1, e.AffectedBounds.Height - 1);
      e.Graphics.DrawRectangle(pen, r);
    }
  }

  protected override void OnRenderMenuItemBackground(ToolStripItemRenderEventArgs e) {
    if (!e.Item.Selected) return;
    e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
    var rect = new Rectangle(6, 2, e.Item.Width - 12, e.Item.Height - 4);
    using (var path = new GraphicsPath()) {
      int d = 12;
      path.AddArc(rect.X, rect.Y, d, d, 180, 90);
      path.AddArc(rect.Right - d, rect.Y, d, d, 270, 90);
      path.AddArc(rect.Right - d, rect.Bottom - d, d, d, 0, 90);
      path.AddArc(rect.X, rect.Bottom - d, d, d, 90, 90);
      path.CloseFigure();
      using (var b = new SolidBrush(Color.FromArgb(243, 244, 246))) {
        e.Graphics.FillPath(b, path);
      }
    }
  }

  protected override void OnRenderSeparator(ToolStripSeparatorRenderEventArgs e) {
    int y = e.Item.Height / 2;
    using (var pen = new Pen(Color.FromArgb(236, 238, 242), 1f)) {
      e.Graphics.DrawLine(pen, 12, y, e.Item.Width - 12, y);
    }
  }
}
"@

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RootDir = Split-Path -Parent $ScriptDir
$NodeExe = Join-Path $RootDir "bin\node.exe"
$ServerJs = Join-Path $RootDir "server\index.mjs"
$ConfigPath = Join-Path $RootDir "ar-config.json"
$IconPath = Join-Path $ScriptDir "ar.ico"
$RunRegPath = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run"
$RunRegName = "ARRemoteTray"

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

function Get-AutoStartEnabled {
  try {
    $val = Get-ItemPropertyValue -Path $RunRegPath -Name $RunRegName -ErrorAction Stop
    return (-not [string]::IsNullOrWhiteSpace($val))
  } catch {
    return $false
  }
}

function Set-AutoStartEnabled([bool]$Enable) {
  try {
    if ($Enable) {
      $cmd = "powershell.exe -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$ScriptDir\win-tray.ps1`" -Silent"
      Set-ItemProperty -Path $RunRegPath -Name $RunRegName -Value $cmd
    } else {
      Remove-ItemProperty -Path $RunRegPath -Name $RunRegName -ErrorAction SilentlyContinue
    }
  } catch {}
}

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

# Build Modern Rounded White Card ContextMenuStrip
$menu = New-Object System.Windows.Forms.ContextMenuStrip
$menu.Renderer = New-Object ArModernRenderer
$menu.Font = New-Object System.Drawing.Font("Microsoft YaHei UI", 9.5)
$menu.ForeColor = [System.Drawing.Color]::FromArgb(24, 24, 27)
$menu.BackColor = [System.Drawing.Color]::White
$menu.Padding = New-Object System.Windows.Forms.Padding(2, 6, 2, 6)
$menu.ImageScalingSize = New-Object System.Drawing.Size(20, 20)
$menu.ShowCheckMargin = $false
$menu.ShowImageMargin = $true
$menu.Add_HandleCreated({ [ArTrayUi]::EnableRoundedCorners($menu.Handle) })
$menu.Add_Opened({ [ArTrayUi]::EnableRoundedCorners($menu.Handle) })

$inkColor = [System.Drawing.Color]::FromArgb(39, 39, 42)
$okColor = [System.Drawing.Color]::FromArgb(5, 150, 105)
$dangerColor = [System.Drawing.Color]::FromArgb(220, 38, 38)

function New-ModernMenuItem([string]$Text, [System.Drawing.Image]$Icon, [System.Drawing.Color]$Fore) {
  $it = New-Object System.Windows.Forms.ToolStripMenuItem
  $it.Text = $Text
  $it.Image = $Icon
  $it.ForeColor = $Fore
  $it.AutoSize = $false
  $it.Size = New-Object System.Drawing.Size(188, 36)
  $it.Padding = New-Object System.Windows.Forms.Padding(6, 4, 10, 4)
  $it.ImageAlign = [System.Drawing.ContentAlignment]::MiddleLeft
  $it.TextAlign = [System.Drawing.ContentAlignment]::MiddleLeft
  return $it
}

$itemOpen = New-ModernMenuItem "显示主界面" ([ArTrayUi]::CreateIcon("home", $inkColor)) $inkColor
$itemOpen.Add_Click({ Open-ArWindow })
$menu.Items.Add($itemOpen) | Out-Null

$isAuto = Get-AutoStartEnabled
$itemAuto = New-ModernMenuItem ($(if ($isAuto) { "开机自启：已开启" } else { "开机自启：未开启" })) ([ArTrayUi]::CreateIcon($(if ($isAuto) { "autostart" } else { "autostart_off" }), $(if ($isAuto) { $okColor } else { $inkColor }))) $inkColor
$itemAuto.Add_Click({
  $next = -not (Get-AutoStartEnabled)
  Set-AutoStartEnabled $next
  $itemAuto.Text = if ($next) { "开机自启：已开启" } else { "开机自启：未开启" }
  $itemAuto.Image = [ArTrayUi]::CreateIcon($(if ($next) { "autostart" } else { "autostart_off" }), $(if ($next) { $okColor } else { $inkColor }))
})
$menu.Items.Add($itemAuto) | Out-Null

$itemUpdate = New-ModernMenuItem "检查更新" ([ArTrayUi]::CreateIcon("update", $inkColor)) $inkColor
$itemUpdate.Add_Click({ Start-Process "https://github.com/CatEacc/android-remote/releases/latest" })
$menu.Items.Add($itemUpdate) | Out-Null

$sep = New-Object System.Windows.Forms.ToolStripSeparator
$sep.AutoSize = $false
$sep.Size = New-Object System.Drawing.Size(188, 10)
$menu.Items.Add($sep) | Out-Null

$itemExit = New-ModernMenuItem "退出" ([ArTrayUi]::CreateIcon("power", $dangerColor)) $dangerColor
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
$menu.Items.Add($itemExit) | Out-Null

$tray.ContextMenuStrip = $menu
$tray.Add_MouseClick({
  param($s, $e)
  if ($e.Button -eq [System.Windows.Forms.MouseButtons]::Left) { Open-ArWindow }
})

# Wait briefly for server listen then open standalone window (unless launched with -Silent at Windows boot)
if (-not $Silent) {
  Start-Sleep -Milliseconds 900
  Open-ArWindow
}

[System.Windows.Forms.Application]::Run()
