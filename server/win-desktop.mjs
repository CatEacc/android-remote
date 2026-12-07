// CatEacc/android-remote | https://github.com/CatEacc/android-remote | Channel: https://t.me/CatCryptoMaster
/**
 * Zero-dependency Windows Desktop Remote Engine (screen stream + mouse/keyboard injection).
 * Uses built-in Windows PowerShell + in-memory C# (System.Drawing + user32.dll), 0 KB extra binaries.
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __deskDir = path.dirname(fileURLToPath(import.meta.url));
const DESK_BIN_DIR = path.resolve(__deskDir, "..", "bin");

const HELPER_PS = `
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -ReferencedAssemblies System.Drawing,System.Windows.Forms @"
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

public static class WinDeskHelper {
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("user32.dll")] static extern bool SetCursorPos(int X, int Y);
    [DllImport("user32.dll")] static extern void mouse_event(uint dwFlags, int dx, int dy, int dwData, UIntPtr dwExtraInfo);
    [DllImport("user32.dll")] static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
    delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
    [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hWnd);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hWnd);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr hWnd, System.Text.StringBuilder lpString, int nMaxCount);
    [DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr hWnd);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint lpdwProcessId);
    [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
    [DllImport("user32.dll")] static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] static extern bool AllowSetForegroundWindow(int dwProcessId);
    [DllImport("user32.dll")] static extern bool MoveWindow(IntPtr hWnd, int X, int Y, int nWidth, int nHeight, bool bRepaint);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
    [StructLayout(LayoutKind.Sequential)] struct RECT { public int Left, Top, Right, Bottom; }
    static System.Collections.Generic.Dictionary<long, RECT> savedWinRects = new System.Collections.Generic.Dictionary<long, RECT>();

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Auto)]
    struct DEVMODE {
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmDeviceName;
        public short dmSpecVersion; public short dmDriverVersion; public short dmSize; public short dmDriverExtra;
        public int dmFields; public int dmPositionX; public int dmPositionY;
        public int dmDisplayOrientation; public int dmDisplayFixedOutput;
        public short dmColor; public short dmDuplex; public short dmYResolution; public short dmTTOption; public short dmCollate;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string dmFormName;
        public short dmLogPixels; public int dmBitsPerPel; public int dmPelsWidth; public int dmPelsHeight;
        public int dmDisplayFlags; public int dmDisplayFrequency;
        public int dmICMMethod; public int dmICMIntent; public int dmMediaType; public int dmDitherType;
        public int dmReserved1; public int dmReserved2; public int dmPanningWidth; public int dmPanningHeight;
    }
    [DllImport("user32.dll", CharSet = CharSet.Auto)] static extern bool EnumDisplaySettings(string deviceName, int modeNum, ref DEVMODE devMode);
    [DllImport("user32.dll", CharSet = CharSet.Auto)] static extern int ChangeDisplaySettings(ref DEVMODE devMode, int flags);
    static int origScreenW = 0;
    static int origScreenH = 0;

    const uint MOUSEEVENTF_LEFTDOWN = 0x0002;
    const uint MOUSEEVENTF_LEFTUP = 0x0004;
    const uint MOUSEEVENTF_RIGHTDOWN = 0x0008;
    const uint MOUSEEVENTF_RIGHTUP = 0x0010;
    const uint MOUSEEVENTF_MIDDLEDOWN = 0x0020;
    const uint MOUSEEVENTF_MIDDLEUP = 0x0040;
    const uint MOUSEEVENTF_WHEEL = 0x0800;
    const uint KEYEVENTF_KEYUP = 0x0002;

    static ImageCodecInfo jpegCodec;
    static int activeScreenIdx = 0;
    static int screenX = 0;
    static int screenY = 0;
    static int screenW = 1920;
    static int screenH = 1080;
    static bool vpEnabled = false;
    static int vpX = 0;
    static int vpY = 0;
    static int vpW = 0;
    static int vpH = 0;
    static int EffX() { return vpEnabled ? vpX : screenX; }
    static int EffY() { return vpEnabled ? vpY : screenY; }
    static int EffW() { return vpEnabled ? vpW : screenW; }
    static int EffH() { return vpEnabled ? vpH : screenH; }
    static Bitmap rawBmp;
    static Graphics rawG;
    static Bitmap scaledBmp;
    static Graphics scaledG;
    static int lastDstW = 0;
    static int lastDstH = 0;

    static void BindScreenBounds(int idx) {
        var all = Screen.AllScreens;
        if (all == null || all.Length == 0) return;
        if (idx < 0 || idx >= all.Length) idx = 0;
        activeScreenIdx = idx;
        var b = all[idx].Bounds;
        screenX = b.X;
        screenY = b.Y;
        screenW = b.Width;
        screenH = b.Height;
        try {
            if (rawG != null) rawG.Dispose();
            if (rawBmp != null) rawBmp.Dispose();
            rawBmp = new Bitmap(screenW, screenH, PixelFormat.Format32bppArgb);
            rawG = Graphics.FromImage(rawBmp);
        } catch {}
    }

    public static void Init() {
        try { SetProcessDPIAware(); } catch {}
        var all = Screen.AllScreens;
        int primaryIdx = 0;
        for (int i = 0; i < all.Length; i++) { if (all[i].Primary) { primaryIdx = i; break; } }
        BindScreenBounds(primaryIdx);
        origScreenW = screenW;
        origScreenH = screenH;
        foreach (var c in ImageCodecInfo.GetImageEncoders()) {
            if (c.MimeType == "image/jpeg") { jpegCodec = c; break; }
        }
    }

    public static string GetInfo() {
        return screenW + "x" + screenH + "@" + screenX + "," + screenY + "#" + activeScreenIdx;
    }

    public static string ListScreensJson() {
        var all = Screen.AllScreens;
        var list = new System.Collections.Generic.List<string>();
        string q = ((char)34).ToString();
        for (int i = 0; i < all.Length; i++) {
            var s = all[i];
            var b = s.Bounds;
            bool portrait = b.Height > b.Width;
            list.Add("{" + q + "index" + q + ":" + i + "," + q + "name" + q + ":" + q + EscJson(s.DeviceName) + q + "," + q + "x" + q + ":" + b.X + "," + q + "y" + q + ":" + b.Y + "," + q + "width" + q + ":" + b.Width + "," + q + "height" + q + ":" + b.Height + "," + q + "primary" + q + ":" + (s.Primary ? "true" : "false") + "," + q + "portrait" + q + ":" + (portrait ? "true" : "false") + "}");
        }
        return "[" + string.Join(",", list.ToArray()) + "]";
    }

    public static string SelectScreen(int idx) {
        BindScreenBounds(idx);
        return GetInfo();
    }

    public static string SetViewport(int x, int y, int w, int h) {
        if (w <= 0 || h <= 0) {
            vpEnabled = false;
            vpX = 0; vpY = 0; vpW = 0; vpH = 0;
        } else {
            int cw = Math.Max(360, Math.Min(screenW, (w / 2) * 2));
            int ch = Math.Max(480, Math.Min(screenH, (h / 2) * 2));
            int cx = screenX + Math.Max(0, Math.Min(screenW - cw, x));
            int cy = screenY + Math.Max(0, Math.Min(screenH - ch, y));
            vpEnabled = true;
            vpX = cx; vpY = cy; vpW = cw; vpH = ch;
        }
        try {
            if (rawG != null) rawG.Dispose();
            if (rawBmp != null) rawBmp.Dispose();
            rawBmp = new Bitmap(EffW(), EffH(), PixelFormat.Format32bppArgb);
            rawG = Graphics.FromImage(rawBmp);
        } catch {}
        return (vpEnabled ? "1 " : "0 ") + EffW() + "x" + EffH() + "@" + EffX() + "," + EffY();
    }

    public static string CaptureBase64(int maxWidth, long quality) {
        int ew = EffW();
        int eh = EffH();
        int dstW = ew;
        int dstH = eh;
        if (maxWidth > 0 && ew > maxWidth) {
            dstW = maxWidth;
            dstH = (int)Math.Round((double)eh * maxWidth / ew);
        }
        rawG.CopyFromScreen(EffX(), EffY(), 0, 0, new Size(ew, eh), CopyPixelOperation.SourceCopy);
        Bitmap target = rawBmp;
        if (dstW != ew) {
            if (scaledBmp == null || lastDstW != dstW || lastDstH != dstH) {
                if (scaledG != null) scaledG.Dispose();
                if (scaledBmp != null) scaledBmp.Dispose();
                scaledBmp = new Bitmap(dstW, dstH, PixelFormat.Format24bppRgb);
                scaledG = Graphics.FromImage(scaledBmp);
                scaledG.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.Low;
                scaledG.CompositingQuality = System.Drawing.Drawing2D.CompositingQuality.HighSpeed;
                lastDstW = dstW;
                lastDstH = dstH;
            }
            scaledG.DrawImage(rawBmp, 0, 0, dstW, dstH);
            target = scaledBmp;
        }
        using (var ms = new MemoryStream(65536)) {
            if (jpegCodec != null) {
                using (var ep = new EncoderParameters(1)) {
                    ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, quality);
                    target.Save(ms, jpegCodec, ep);
                }
            } else {
                target.Save(ms, ImageFormat.Jpeg);
            }
            return Convert.ToBase64String(ms.ToArray());
        }
    }

    public static void Click(int x, int y, bool right, bool dbl, bool middle) {
        SetCursorPos(EffX() + x, EffY() + y);
        Thread.Sleep(10);
        if (middle) {
            mouse_event(MOUSEEVENTF_MIDDLEDOWN, 0, 0, 0, UIntPtr.Zero);
            Thread.Sleep(15);
            mouse_event(MOUSEEVENTF_MIDDLEUP, 0, 0, 0, UIntPtr.Zero);
        } else if (right) {
            mouse_event(MOUSEEVENTF_RIGHTDOWN, 0, 0, 0, UIntPtr.Zero);
            Thread.Sleep(15);
            mouse_event(MOUSEEVENTF_RIGHTUP, 0, 0, 0, UIntPtr.Zero);
        } else {
            mouse_event(MOUSEEVENTF_LEFTDOWN, 0, 0, 0, UIntPtr.Zero);
            Thread.Sleep(15);
            mouse_event(MOUSEEVENTF_LEFTUP, 0, 0, 0, UIntPtr.Zero);
            if (dbl) {
                Thread.Sleep(40);
                mouse_event(MOUSEEVENTF_LEFTDOWN, 0, 0, 0, UIntPtr.Zero);
                Thread.Sleep(15);
                mouse_event(MOUSEEVENTF_LEFTUP, 0, 0, 0, UIntPtr.Zero);
            }
        }
    }

    public static void Drag(int x1, int y1, int x2, int y2) {
        int ax1 = EffX() + x1, ay1 = EffY() + y1, ax2 = EffX() + x2, ay2 = EffY() + y2;
        SetCursorPos(ax1, ay1);
        Thread.Sleep(15);
        mouse_event(MOUSEEVENTF_LEFTDOWN, 0, 0, 0, UIntPtr.Zero);
        int steps = 10;
        for (int i = 1; i <= steps; i++) {
            int cx = ax1 + (ax2 - ax1) * i / steps;
            int cy = ay1 + (ay2 - ay1) * i / steps;
            SetCursorPos(cx, cy);
            Thread.Sleep(12);
        }
        mouse_event(MOUSEEVENTF_LEFTUP, 0, 0, 0, UIntPtr.Zero);
    }

    [DllImport("user32.dll")] static extern bool LockWorkStation();

    [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IAudioEndpointVolume {
        int RegisterControlChangeNotify(IntPtr pNotify);
        int UnregisterControlChangeNotify(IntPtr pNotify);
        int GetChannelCount(out uint pnChannelCount);
        int SetMasterVolumeLevel(float fLevelDB, ref Guid pguidEventContext);
        int SetMasterVolumeLevelScalar(float fLevel, ref Guid pguidEventContext);
        int GetMasterVolumeLevel(out float pfLevelDB);
        int GetMasterVolumeLevelScalar(out float pfLevel);
        int SetChannelVolumeLevel(uint nChannel, float fLevelDB, ref Guid pguidEventContext);
        int SetChannelVolumeLevelScalar(uint nChannel, float fLevel, ref Guid pguidEventContext);
        int GetChannelVolumeLevel(uint nChannel, out float pfLevelDB);
        int GetChannelVolumeLevelScalar(uint nChannel, out float pfLevel);
        int SetMute([MarshalAs(UnmanagedType.Bool)] bool bMute, ref Guid pguidEventContext);
        int GetMute(out bool pbMute);
    }
    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDevice {
        int Activate(ref Guid id, int clsCtx, IntPtr activationParams, [MarshalAs(UnmanagedType.IUnknown)] out object interfacePointer);
    }
    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IMMDeviceEnumerator {
        int EnumAudioEndpoints(int dataFlow, int stateMask, out IntPtr devices);
        int GetDefaultAudioEndpoint(int dataFlow, int role, out IMMDevice endpoint);
    }
    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator {}

    public static void Move(int x, int y) {
        SetCursorPos(EffX() + x, EffY() + y);
    }

    public static void SetMute(bool mute) {
        try {
            var enumerator = (IMMDeviceEnumerator)(new MMDeviceEnumerator());
            IMMDevice dev;
            enumerator.GetDefaultAudioEndpoint(0, 1, out dev);
            Guid iid = typeof(IAudioEndpointVolume).GUID;
            object o;
            dev.Activate(ref iid, 23, IntPtr.Zero, out o);
            var vol = (IAudioEndpointVolume)o;
            Guid ctx = Guid.Empty;
            vol.SetMute(mute, ref ctx);
        } catch {}
    }

    public static void LockScreen() {
        try { LockWorkStation(); } catch {}
    }

    public static void Scroll(int x, int y, int delta) {
        if (x >= 0 && y >= 0) SetCursorPos(EffX() + x, EffY() + y);
        mouse_event(MOUSEEVENTF_WHEEL, 0, 0, delta, UIntPtr.Zero);
    }

    public static void PressCombo(byte[] vks) {
        for (int i = 0; i < vks.Length; i++) keybd_event(vks[i], 0, 0, UIntPtr.Zero);
        Thread.Sleep(25);
        for (int i = vks.Length - 1; i >= 0; i--) keybd_event(vks[i], 0, KEYEVENTF_KEYUP, UIntPtr.Zero);
    }

    public static void TypeText(string text) {
        if (string.IsNullOrEmpty(text)) return;
        SetClipboardText(text);
        PressCombo(new byte[] { 0x11, 0x56 }); // Ctrl+V
    }

    public static void SetClipboardText(string text) {
        if (text == null) text = "";
        var t = new Thread(() => {
            try { Clipboard.SetText(text); } catch {}
        });
        t.SetApartmentState(ApartmentState.STA);
        t.Start();
        t.Join(500);
    }

    public static string GetClipboardText() {
        string result = "";
        var t = new Thread(() => {
            try {
                if (Clipboard.ContainsText()) result = Clipboard.GetText() ?? "";
            } catch {}
        });
        t.SetApartmentState(ApartmentState.STA);
        t.Start();
        t.Join(500);
        return result;
    }

    static string EscJson(string s) {
        if (s == null) return "";
        string bs = ((char)92).ToString();
        string qt = ((char)34).ToString();
        return s.Replace(bs, bs + bs).Replace(qt, bs + qt).Replace(((char)13).ToString(), " ").Replace(((char)10).ToString(), " ").Replace(((char)9).ToString(), " ");
    }

    public static string ListWindowsJson() {
        var list = new System.Collections.Generic.List<string>();
        EnumWindows((hWnd, lParam) => {
            if (!IsWindowVisible(hWnd)) return true;
            int len = GetWindowTextLength(hWnd);
            if (len <= 0 || len > 200) return true;
            var sb = new System.Text.StringBuilder(len + 1);
            GetWindowText(hWnd, sb, sb.Capacity);
            string title = sb.ToString().Trim();
            if (string.IsNullOrEmpty(title) || title == "Program Manager") return true;
            uint pid = 0;
            GetWindowThreadProcessId(hWnd, out pid);
            string procName = "";
            try { procName = System.Diagnostics.Process.GetProcessById((int)pid).ProcessName; } catch {}
            if (procName == "TextInputHost" || procName == "ShellExperienceHost") return true;
            string q = ((char)34).ToString();
            list.Add("{" + q + "hwnd" + q + ":" + q + hWnd.ToInt64() + q + "," + q + "title" + q + ":" + q + EscJson(title) + q + "," + q + "proc" + q + ":" + q + EscJson(procName) + q + "," + q + "minimized" + q + ":" + (IsIconic(hWnd) ? "true" : "false") + "}");
            return list.Count < 32;
        }, IntPtr.Zero);
        return "[" + string.Join(",", list.ToArray()) + "]";
    }

    public static string FocusWindow(long hwndVal, bool fitToScreen) {
        IntPtr h = new IntPtr(hwndVal);
        try { AllowSetForegroundWindow(-1); } catch {}
        if (IsIconic(h)) ShowWindow(h, 9); else ShowWindow(h, 5);
        if (fitToScreen) {
            RECT oldR;
            if (!savedWinRects.ContainsKey(hwndVal) && GetWindowRect(h, out oldR)) {
                savedWinRects[hwndVal] = oldR;
            }
            ShowWindow(h, 1); // SW_SHOWNORMAL so MoveWindow can cross monitors & resize freely
            MoveWindow(h, EffX(), EffY(), EffW(), EffH(), true);
            Thread.Sleep(80); // Wait for Qt/Electron apps (e.g. WeChat) to enforce their minimum window width
            // Snug-style min-width adaptation: if the app enforces a larger minimum width (e.g. WeChat ~800px), expand portrait viewport to fit the full window without clipping
            if (vpEnabled) {
                RECT actual;
                if (GetWindowRect(h, out actual)) {
                    int aw = Math.Max(vpW, Math.Min(screenW, ((actual.Right - actual.Left) / 2) * 2));
                    int ah = Math.Max(vpH, Math.Min(screenH, ((actual.Bottom - actual.Top) / 2) * 2));
                    if (aw > vpW || ah > vpH) {
                        vpX = screenX + Math.Max(0, Math.Min(screenW - aw, actual.Left - screenX));
                        vpY = screenY + Math.Max(0, Math.Min(screenH - ah, actual.Top - screenY));
                        vpW = aw;
                        vpH = ah;
                        MoveWindow(h, vpX, vpY, vpW, vpH, true);
                        try {
                            if (rawG != null) rawG.Dispose();
                            if (rawBmp != null) rawBmp.Dispose();
                            rawBmp = new Bitmap(vpW, vpH, PixelFormat.Format32bppArgb);
                            rawG = Graphics.FromImage(rawBmp);
                        } catch {}
                    }
                }
            }
        }
        SetForegroundWindow(h);
        return (vpEnabled ? "1 " : "0 ") + EffW() + "x" + EffH() + "@" + EffX() + "," + EffY();
    }

    public static int RestoreWindows() {
        int restored = 0;
        foreach (var kv in savedWinRects) {
            try {
                IntPtr h = new IntPtr(kv.Key);
                RECT r = kv.Value;
                int w = Math.Max(320, r.Right - r.Left);
                int hh = Math.Max(240, r.Bottom - r.Top);
                ShowWindow(h, 1);
                MoveWindow(h, r.Left, r.Top, w, hh, true);
                restored++;
            } catch {}
        }
        savedWinRects.Clear();
        return restored;
    }

    public static string SetResolution(int targetW, int targetH) {
        if (targetW <= 0 || targetH <= 0) {
            targetW = origScreenW;
            targetH = origScreenH;
        }
        DEVMODE dm = new DEVMODE();
        dm.dmSize = (short)Marshal.SizeOf(typeof(DEVMODE));
        DEVMODE best = new DEVMODE();
        bool found = false;
        int bestDiff = int.MaxValue;
        for (int i = 0; EnumDisplaySettings(null, i, ref dm); i++) {
            if (dm.dmBitsPerPel < 32) continue;
            int diff = Math.Abs(dm.dmPelsWidth - targetW) + Math.Abs(dm.dmPelsHeight - targetH);
            if (diff < bestDiff || (diff == bestDiff && dm.dmDisplayFrequency > best.dmDisplayFrequency)) {
                bestDiff = diff;
                best = dm;
                found = true;
            }
        }
        if (!found) return screenW + "x" + screenH;
        best.dmFields = 0x00080000 | 0x00100000; // DM_PELSWIDTH | DM_PELSHEIGHT
        int res = ChangeDisplaySettings(ref best, 0);
        if (res == 0) {
            screenW = best.dmPelsWidth;
            screenH = best.dmPelsHeight;
            try {
                if (rawG != null) rawG.Dispose();
                if (rawBmp != null) rawBmp.Dispose();
                rawBmp = new Bitmap(screenW, screenH, PixelFormat.Format32bppArgb);
                rawG = Graphics.FromImage(rawBmp);
            } catch {}
        }
        return screenW + "x" + screenH;
    }
}
"@

[WinDeskHelper]::Init()
[Console]::Out.WriteLine("READY " + [WinDeskHelper]::GetInfo())
[Console]::Out.Flush()

while (($line = [Console]::In.ReadLine()) -ne $null) {
    $parts = $line -split ' ', 6
    $cmd = $parts[0]
    try {
        if ($cmd -eq "CAP") {
            $mw = [int]$parts[1]
            $q = [long]$parts[2]
            $b64 = [WinDeskHelper]::CaptureBase64($mw, $q)
            [Console]::Out.WriteLine("FRAME " + $b64)
            [Console]::Out.Flush()
        } elseif ($cmd -eq "CLICK") {
            [WinDeskHelper]::Click([int]$parts[1], [int]$parts[2], ($parts[3] -eq "1"), ($parts[4] -eq "1"), ($parts.Length -gt 5 -and $parts[5] -eq "1"))
            [Console]::Out.WriteLine("OK")
            [Console]::Out.Flush()
        } elseif ($cmd -eq "DRAG") {
            [WinDeskHelper]::Drag([int]$parts[1], [int]$parts[2], [int]$parts[3], [int]$parts[4])
            [Console]::Out.WriteLine("OK")
            [Console]::Out.Flush()
        } elseif ($cmd -eq "MOVE") {
            [WinDeskHelper]::Move([int]$parts[1], [int]$parts[2])
            [Console]::Out.WriteLine("OK")
            [Console]::Out.Flush()
        } elseif ($cmd -eq "COMBO") {
            $hexList = $parts[1] -split ','
            $bytes = New-Object byte[] $hexList.Length
            for ($i = 0; $i -lt $hexList.Length; $i++) { $bytes[$i] = [byte]([int]$hexList[$i]) }
            [WinDeskHelper]::PressCombo($bytes)
            [Console]::Out.WriteLine("OK")
            [Console]::Out.Flush()
        } elseif ($cmd -eq "MUTE") {
            [WinDeskHelper]::SetMute($parts[1] -eq "1")
            [Console]::Out.WriteLine("OK")
            [Console]::Out.Flush()
        } elseif ($cmd -eq "SCROLL") {
            [WinDeskHelper]::Scroll([int]$parts[1], [int]$parts[2], [int]$parts[3])
            [Console]::Out.WriteLine("OK")
            [Console]::Out.Flush()
        } elseif ($cmd -eq "KEY") {
            $k = $parts[1]
            if ($k -eq "WIN_D") { [WinDeskHelper]::PressCombo([byte[]]@(0x5B, 0x44)) }
            elseif ($k -eq "WIN_TAB") { [WinDeskHelper]::PressCombo([byte[]]@(0x5B, 0x09)) }
            elseif ($k -eq "ALT_TAB") { [WinDeskHelper]::PressCombo([byte[]]@(0x12, 0x09)) }
            elseif ($k -eq "ENTER") { [WinDeskHelper]::PressCombo([byte[]]@(0x0D)) }
            elseif ($k -eq "BACKSPACE") { [WinDeskHelper]::PressCombo([byte[]]@(0x08)) }
            elseif ($k -eq "ESC") { [WinDeskHelper]::PressCombo([byte[]]@(0x1B)) }
            elseif ($k -eq "WIN") { [WinDeskHelper]::PressCombo([byte[]]@(0x5B)) }
            elseif ($k -eq "TASKMGR") { [WinDeskHelper]::PressCombo([byte[]]@(0x11, 0x10, 0x1B)) }
            elseif ($k -eq "LOCK") { [WinDeskHelper]::LockScreen() }
            [Console]::Out.WriteLine("OK")
            [Console]::Out.Flush()
        } elseif ($cmd -eq "TEXT") {
            $raw = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($parts[1]))
            [WinDeskHelper]::TypeText($raw)
            [Console]::Out.WriteLine("OK")
            [Console]::Out.Flush()
        } elseif ($cmd -eq "CLIPSET") {
            $raw = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($parts[1]))
            [WinDeskHelper]::SetClipboardText($raw)
            [Console]::Out.WriteLine("OK")
            [Console]::Out.Flush()
        } elseif ($cmd -eq "CLIPGET") {
            $txt = [WinDeskHelper]::GetClipboardText()
            $b64 = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($txt))
            [Console]::Out.WriteLine("CLIP " + $b64)
            [Console]::Out.Flush()
        } elseif ($cmd -eq "WINS") {
            $json = [WinDeskHelper]::ListWindowsJson()
            $b64 = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($json))
            [Console]::Out.WriteLine("WINS " + $b64)
            [Console]::Out.Flush()
        } elseif ($cmd -eq "FOCUS") {
            $fit = ($parts.Length -gt 2 -and $parts[2] -eq "1")
            $vpInfo = [WinDeskHelper]::FocusWindow([long]$parts[1], $fit)
            [Console]::Out.WriteLine("VP " + $vpInfo)
            [Console]::Out.Flush()
        } elseif ($cmd -eq "RESTOREWINS") {
            $n = [WinDeskHelper]::RestoreWindows()
            [Console]::Out.WriteLine("OK " + $n)
            [Console]::Out.Flush()
        } elseif ($cmd -eq "SCREENS") {
            $json = [WinDeskHelper]::ListScreensJson()
            $b64 = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($json))
            [Console]::Out.WriteLine("SCREENS " + $b64)
            [Console]::Out.Flush()
        } elseif ($cmd -eq "SETSCREEN") {
            $info = [WinDeskHelper]::SelectScreen([int]$parts[1])
            [Console]::Out.WriteLine("SCR " + $info)
            [Console]::Out.Flush()
        } elseif ($cmd -eq "SETVP") {
            $info = [WinDeskHelper]::SetViewport([int]$parts[1], [int]$parts[2], [int]$parts[3], [int]$parts[4])
            [Console]::Out.WriteLine("VP " + $info)
            [Console]::Out.Flush()
        } elseif ($cmd -eq "SETRES") {
            $sz = [WinDeskHelper]::SetResolution([int]$parts[1], [int]$parts[2])
            [Console]::Out.WriteLine("RES " + $sz)
            [Console]::Out.Flush()
        }
    } catch {
        [Console]::Out.WriteLine("ERR " + $_.Exception.Message)
        [Console]::Out.Flush()
    }
}
`;

let helperProc = null;
let readyPromise = null;
let activeScreenIdx = 0;
let screenX = 0;
let screenY = 0;
let screenWidth = 1920;
let screenHeight = 1080;
let vpEnabled = false;
let vpX = 0;
let vpY = 0;
let vpWidth = 0;
let vpHeight = 0;
let lineBuf = "";
const pendingQueue = [];

function parseScreenInfo(str) {
  const m = String(str || "").match(/(\d+)x(\d+)(?:@(-?\d+),(-?\d+)#(\d+))?/);
  if (m) {
    screenWidth = Number(m[1]) || screenWidth;
    screenHeight = Number(m[2]) || screenHeight;
    if (m[3] !== undefined) screenX = Number(m[3]) || 0;
    if (m[4] !== undefined) screenY = Number(m[4]) || 0;
    if (m[5] !== undefined) activeScreenIdx = Number(m[5]) || 0;
  }
}

export function isWindowsDesktopSupported() {
  return process.platform === "win32";
}

export function getWindowsDesktopDevice() {
  return {
    id: "win-desktop",
    name: `${os.hostname()} (Windows 电脑)`,
    transport: "win-desktop",
    platform: "win32",
    osLabel: "Windows",
    state: "online",
    width: screenWidth,
    height: screenHeight,
    displayId: 0,
    mock: false,
    isDesktop: true,
  };
}

function ensureHelper() {
  if (readyPromise && helperProc && !helperProc.killed) return readyPromise;
  readyPromise = new Promise((resolve, reject) => {
    const helperPath = path.join(os.tmpdir(), `ar-win-desk-helper-${process.pid}.ps1`);
    fs.writeFileSync(helperPath, HELPER_PS, "utf8");
    const proc = spawn("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-STA", "-File", helperPath], {
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
    });
    helperProc = proc;
    let isReady = false;

    proc.stdout.on("data", (chunk) => {
      lineBuf += chunk.toString("utf8");
      let nl;
      while ((nl = lineBuf.indexOf("\n")) >= 0) {
        const line = lineBuf.slice(0, nl).trim();
        lineBuf = lineBuf.slice(nl + 1);
        if (!isReady && line.startsWith("READY ")) {
          parseScreenInfo(line.slice(6));
          isReady = true;
          resolve();
          continue;
        }
        const waiter = pendingQueue.shift();
        if (waiter) waiter.resolve(line);
      }
    });

    proc.on("exit", () => {
      helperProc = null;
      readyPromise = null;
      while (pendingQueue.length) {
        pendingQueue.shift().reject(new Error("Windows desktop helper exited"));
      }
      if (!isReady) reject(new Error("Windows desktop helper failed to start"));
    });
  });
  return readyPromise;
}

let serialChain = Promise.resolve();
function sendCommand(cmdLine) {
  const run = async () => {
    await ensureHelper();
    return new Promise((resolve, reject) => {
      pendingQueue.push({ resolve, reject });
      helperProc.stdin.write(cmdLine + "\n");
    });
  };
  const next = serialChain.then(run, run);
  serialChain = next.catch(() => {});
  return next;
}

export async function captureDesktopJpeg(maxWidth = 1280, quality = 62) {
  const resp = await sendCommand(`CAP ${maxWidth} ${quality}`);
  if (!resp.startsWith("FRAME ")) throw new Error(resp || "Capture failed");
  return Buffer.from(resp.slice(6), "base64");
}

export async function desktopClick(x, y, { right = false, dbl = false, middle = false } = {}) {
  await sendCommand(`CLICK ${Math.round(x)} ${Math.round(y)} ${right ? 1 : 0} ${dbl ? 1 : 0} ${middle ? 1 : 0}`);
}

export async function desktopMove(x, y) {
  await sendCommand(`MOVE ${Math.round(x)} ${Math.round(y)}`);
}

export async function desktopDrag(x1, y1, x2, y2) {
  await sendCommand(`DRAG ${Math.round(x1)} ${Math.round(y1)} ${Math.round(x2)} ${Math.round(y2)}`);
}

export async function desktopScroll(x, y, delta) {
  await sendCommand(`SCROLL ${Math.round(x)} ${Math.round(y)} ${Math.round(delta)}`);
}

const VK_MAP = {
  CTRL: 0x11, SHIFT: 0x10, ALT: 0x12, WIN: 0x5B,
  ESC: 0x1B, TAB: 0x09, ENTER: 0x0D, BACKSPACE: 0x08, SPACE: 0x20,
  CAPS: 0x14, INS: 0x2D, DEL: 0x2E, HOME: 0x24, END: 0x23, PGUP: 0x21, PGDN: 0x22,
  LEFT: 0x25, UP: 0x26, RIGHT: 0x27, DOWN: 0x28,
  F1: 0x70, F2: 0x71, F3: 0x72, F4: 0x73, F5: 0x74, F6: 0x75,
  F7: 0x76, F8: 0x77, F9: 0x78, F10: 0x79, F11: 0x7A, F12: 0x7B,
  MINUS: 0xBD, EQUAL: 0xBB, LBRACKET: 0xDB, RBRACKET: 0xDD,
  BACKSLASH: 0xDC, SEMICOLON: 0xBA, QUOTE: 0xDE, COMMA: 0xBC, PERIOD: 0xBE, SLASH: 0xBF, GRAVE: 0xC0,
};

export async function desktopCombo(keys = []) {
  const vks = [];
  for (const raw of keys) {
    const k = String(raw || "").trim().toUpperCase();
    if (!k) continue;
    if (VK_MAP[k] !== undefined) {
      vks.push(VK_MAP[k]);
    } else if (/^[A-Z0-9]$/.test(k)) {
      vks.push(k.charCodeAt(0));
    }
  }
  if (!vks.length) return;
  await sendCommand(`COMBO ${vks.join(",")}`);
}

export async function desktopSetMute(mute) {
  await sendCommand(`MUTE ${mute ? 1 : 0}`);
}

export async function desktopPower(action) {
  const a = String(action || "").toLowerCase();
  if (a === "lock") {
    await sendCommand("KEY LOCK");
  } else if (a === "restart") {
    spawn("shutdown", ["/r", "/t", "2"], { windowsHide: true });
  } else if (a === "shutdown") {
    spawn("shutdown", ["/s", "/t", "2"], { windowsHide: true });
  }
}

export async function desktopKey(name) {
  await sendCommand(`KEY ${String(name || "ENTER").toUpperCase()}`);
}

export async function desktopTypeText(text) {
  const b64 = Buffer.from(String(text || ""), "utf8").toString("base64");
  await sendCommand(`TEXT ${b64}`);
}

export async function desktopClipboardGet() {
  const resp = await sendCommand("CLIPGET");
  if (!resp.startsWith("CLIP ")) return "";
  return Buffer.from(resp.slice(5), "base64").toString("utf8");
}

export async function desktopClipboardSet(text) {
  const b64 = Buffer.from(String(text || ""), "utf8").toString("base64");
  await sendCommand(`CLIPSET ${b64}`);
}

export async function desktopListWindows() {
  const resp = await sendCommand("WINS");
  if (!resp.startsWith("WINS ")) return [];
  try {
    return JSON.parse(Buffer.from(resp.slice(5), "base64").toString("utf8"));
  } catch {
    return [];
  }
}

export async function desktopFocusWindow(hwnd, { fit = false } = {}) {
  if (!/^-?\d+$/.test(String(hwnd || ""))) return null;
  const resp = await sendCommand(`FOCUS ${String(hwnd)} ${fit ? 1 : 0}`);
  const m = String(resp || "").match(/VP\s+(\d)\s+(\d+)x(\d+)@(-?\d+),(-?\d+)/);
  if (m && m[1] === "1") {
    const newW = Number(m[2]) || vpWidth;
    const newH = Number(m[3]) || vpHeight;
    const newX = Number(m[4]) || vpX;
    const newY = Number(m[5]) || vpY;
    const changed = (newW !== vpWidth || newH !== vpHeight || newX !== vpX || newY !== vpY);
    vpEnabled = true;
    vpWidth = newW; vpHeight = newH; vpX = newX; vpY = newY;
    return { enabled: true, width: vpWidth, height: vpHeight, x: vpX, y: vpY, changed };
  }
  return { enabled: vpEnabled, width: vpEnabled ? vpWidth : screenWidth, height: vpEnabled ? vpHeight : screenHeight, changed: false };
}

export async function desktopRestoreWindows() {
  const resp = await sendCommand("RESTOREWINS");
  return Number(String(resp || "").split(" ")[1]) || 0;
}

export async function desktopListScreens() {
  const resp = await sendCommand("SCREENS");
  if (!resp.startsWith("SCREENS ")) return [];
  try {
    return JSON.parse(Buffer.from(resp.slice(8), "base64").toString("utf8"));
  } catch {
    return [];
  }
}

export async function desktopSetViewport({ enabled = false, ratio = 0.46 } = {}) {
  await ensureHelper();
  if (!enabled) {
    const resp = await sendCommand("SETVP 0 0 0 0");
    vpEnabled = false;
    vpX = 0; vpY = 0; vpWidth = 0; vpHeight = 0;
    return { enabled: false, width: screenWidth, height: screenHeight, portrait: screenHeight > screenWidth, raw: resp };
  }
  const r = Math.max(0.38, Math.min(0.75, Number(ratio) || 0.46));
  const h = Math.floor(screenHeight / 2) * 2;
  const w = Math.max(420, Math.min(screenWidth, Math.floor((h * r) / 2) * 2));
  const resp = await sendCommand(`SETVP 0 0 ${w} ${h}`);
  const m = String(resp || "").match(/VP\s+(\d)\s+(\d+)x(\d+)@(-?\d+),(-?\d+)/);
  if (m) {
    vpEnabled = m[1] === "1";
    vpWidth = Number(m[2]) || w;
    vpHeight = Number(m[3]) || h;
    vpX = Number(m[4]) || screenX;
    vpY = Number(m[5]) || screenY;
  }
  return {
    enabled: vpEnabled,
    x: vpX,
    y: vpY,
    width: vpEnabled ? vpWidth : screenWidth,
    height: vpEnabled ? vpHeight : screenHeight,
    portrait: (vpEnabled ? vpHeight : screenHeight) > (vpEnabled ? vpWidth : screenWidth),
  };
}

export async function desktopSelectScreen(idx) {
  const resp = await sendCommand(`SETSCREEN ${Math.max(0, Math.round(Number(idx) || 0))}`);
  if (resp.startsWith("SCR ")) parseScreenInfo(resp.slice(4));
  return {
    index: activeScreenIdx,
    x: screenX,
    y: screenY,
    width: screenWidth,
    height: screenHeight,
    portrait: screenHeight > screenWidth,
  };
}

const SAFE_LAUNCH_APPS = {
  explorer: ["explorer.exe", []],
  notepad: ["notepad.exe", []],
  calc: ["calc.exe", []],
  cmd: ["cmd.exe", ["/c", "start", "cmd.exe"]],
  powershell: ["cmd.exe", ["/c", "start", "powershell.exe"]],
  taskmgr: ["taskmgr.exe", []],
  settings: ["cmd.exe", ["/c", "start", "ms-settings:"]],
  edge: ["cmd.exe", ["/c", "start", "msedge"]],
  chrome: ["cmd.exe", ["/c", "start", "chrome"]],
};

export async function desktopLaunchApp(appKey) {
  const entry = SAFE_LAUNCH_APPS[String(appKey || "").toLowerCase()];
  if (!entry) throw new Error("Unsupported quick app");
  spawn(entry[0], entry[1], { windowsHide: true, detached: true, stdio: "ignore" }).unref();
}

export async function desktopSetResolution(width = 0, height = 0) {
  const resp = await sendCommand(`SETRES ${Math.round(Number(width) || 0)} ${Math.round(Number(height) || 0)}`);
  const m = resp.match(/RES\s+(\d+)x(\d+)/);
  if (m) {
    screenWidth = Number(m[1]) || screenWidth;
    screenHeight = Number(m[2]) || screenHeight;
  }
  return { width: screenWidth, height: screenHeight };
}

export function warmupDesktopHelper() {
  if (!isWindowsDesktopSupported()) return;
  ensureHelper().catch(() => {});
}

// ================= Hardware H.264 60 FPS Desktop Streaming (DXGI ddagrab / gdigrab + NVENC / QSV / AMF / x264) =================
let cachedFfmpegBin = "";
let cachedEncoder = "";
let cachedDdaGrab = null;
let ffmpegDownloadPromise = null;

export function findFfmpegBinary() {
  if (cachedFfmpegBin && fs.existsSync(cachedFfmpegBin)) return cachedFfmpegBin;
  const local = path.join(DESK_BIN_DIR, process.platform === "win32" ? "ffmpeg.exe" : "ffmpeg");
  if (fs.existsSync(local) && fs.statSync(local).size > 5_000_000) {
    cachedFfmpegBin = local;
    return local;
  }
  const probe = spawnSync(process.platform === "win32" ? "where" : "which", ["ffmpeg"], {
    encoding: "utf8",
    windowsHide: true,
  });
  if (probe.status === 0 && probe.stdout) {
    const first = probe.stdout.split(/\r?\n/)[0].trim();
    if (first && fs.existsSync(first)) {
      cachedFfmpegBin = first;
      return first;
    }
  }
  return "";
}

export function ensureFfmpegInBackground() {
  if (process.platform !== "win32") return Promise.resolve("");
  const existing = findFfmpegBinary();
  if (existing) return Promise.resolve(existing);
  if (ffmpegDownloadPromise) return ffmpegDownloadPromise;

  ffmpegDownloadPromise = (async () => {
    try {
      fs.mkdirSync(DESK_BIN_DIR, { recursive: true });
      const zipPath = path.join(DESK_BIN_DIR, "ffmpeg-essentials.zip");
      const url = "https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip";
      const resp = await fetch(url, { redirect: "follow" });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      fs.writeFileSync(zipPath, Buffer.from(await resp.arrayBuffer()));
      const ps = [
        `Add-Type -AssemblyName System.IO.Compression.FileSystem`,
        `$z = [System.IO.Compression.ZipFile]::OpenRead('${zipPath.replace(/'/g, "''")}')`,
        `$e = $z.Entries | Where-Object { $_.FullName -like '*/bin/ffmpeg.exe' } | Select-Object -First 1`,
        `if ($e) { [System.IO.Compression.ZipFileExtensions]::ExtractToFile($e, '${path.join(DESK_BIN_DIR, "ffmpeg.exe").replace(/'/g, "''")}', $true) }`,
        `$z.Dispose()`,
      ].join("; ");
      spawnSync("powershell", ["-NoProfile", "-Command", ps], { windowsHide: true });
      try { fs.unlinkSync(zipPath); } catch {}
      return findFfmpegBinary();
    } catch {
      return "";
    } finally {
      ffmpegDownloadPromise = null;
    }
  })();
  return ffmpegDownloadPromise;
}

function detectBestEncoder(ffmpegBin) {
  if (cachedEncoder) return cachedEncoder;
  // Probe hardware encoders with a 1-frame null encode to verify actual GPU driver support
  const candidates = ["h264_nvenc", "h264_qsv", "h264_amf", "libx264"];
  for (const enc of candidates) {
    const test = spawnSync(
      ffmpegBin,
      ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=black:s=256x256:d=0.05", "-frames:v", "1", "-c:v", enc, "-f", "null", "-"],
      { windowsHide: true, timeout: 4000 }
    );
    if (test.status === 0) {
      cachedEncoder = enc;
      return enc;
    }
  }
  cachedEncoder = "libx264";
  return cachedEncoder;
}

function detectDdaGrab(ffmpegBin) {
  if (cachedDdaGrab !== null) return cachedDdaGrab;
  const test = spawnSync(
    ffmpegBin,
    ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "ddagrab=output_idx=0:framerate=30:draw_mouse=1", "-frames:v", "1", "-vf", "hwdownload,format=bgra,format=yuv420p", "-f", "null", "-"],
    { windowsHide: true, timeout: 4000 }
  );
  cachedDdaGrab = test.status === 0;
  return cachedDdaGrab;
}

export function spawnDesktopH264({ maxWidth = 1600, fps = 60, bitrate = 5_000_000 } = {}) {
  const bin = findFfmpegBinary();
  if (!bin) {
    ensureFfmpegInBackground();
    return null;
  }
  const enc = detectBestEncoder(bin);
  const useDda = detectDdaGrab(bin);
  const w = Math.max(640, Math.min(1920, Math.floor(maxWidth / 2) * 2));
  const rate = Math.max(15, Math.min(60, Number(fps) || 60));
  const brKbps = Math.round(Math.max(1_000_000, Math.min(16_000_000, bitrate)) / 1000);
  const br = `${brKbps}k`;
  const buf = `${Math.max(400, Math.round(brKbps / 3))}k`;
  const gop = String(Math.max(20, Math.round(rate / 2)));

  const encArgs =
    enc === "h264_nvenc"
      ? ["-c:v", "h264_nvenc", "-preset", "p1", "-tune", "ull", "-rc", "cbr", "-zerolatency", "1", "-b:v", br, "-maxrate", br, "-bufsize", buf, "-g", gop]
      : enc === "h264_qsv"
      ? ["-c:v", "h264_qsv", "-preset", "veryfast", "-low_power", "1", "-b:v", br, "-g", gop]
      : enc === "h264_amf"
      ? ["-c:v", "h264_amf", "-usage", "ultralowlatency", "-quality", "speed", "-b:v", br, "-g", gop]
      : ["-c:v", "libx264", "-preset", "ultrafast", "-tune", "zerolatency", "-b:v", br, "-maxrate", br, "-bufsize", buf, "-g", gop];

  const effX = vpEnabled ? vpX : screenX;
  const effY = vpEnabled ? vpY : screenY;
  const effW = vpEnabled ? vpWidth : screenWidth;
  const effH = vpEnabled ? vpHeight : screenHeight;
  const relX = Math.max(0, effX - screenX);
  const relY = Math.max(0, effY - screenY);
  const isPortrait = effH > effW;
  const cropFilter = vpEnabled ? `crop=${effW}:${effH}:${relX}:${relY},` : "";
  const scaleFilter = isPortrait
    ? `scale=-2:'min(${w},ih)'`
    : `scale='min(${w},iw)':-2`;

  const inputArgs = useDda
    ? ["-f", "lavfi", "-i", `ddagrab=output_idx=${activeScreenIdx}:framerate=${rate}:draw_mouse=1`, "-vf", `hwdownload,format=bgra,${cropFilter}${scaleFilter},format=yuv420p`]
    : ["-f", "gdigrab", "-framerate", String(rate), "-draw_mouse", "1", "-offset_x", String(effX), "-offset_y", String(effY), "-video_size", `${effW}x${effH}`, "-i", "desktop", "-vf", `${scaleFilter},format=yuv420p`];

  const args = [
    "-hide_banner",
    "-loglevel", "error",
    "-fflags", "+nobuffer",
    "-flags", "+low_delay",
    ...inputArgs,
    "-fps_mode", "cfr",
    ...encArgs,
    "-bf", "0",
    "-flush_packets", "1",
    "-f", "h264",
    "pipe:1",
  ];
  const child = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  return { child, encoder: `${enc}${useDda ? "+ddagrab" : "+gdigrab"}` };
}

export function shutdownDesktopHelper() {
  if (helperProc) {
    try { helperProc.kill(); } catch {}
    helperProc = null;
    readyPromise = null;
  }
  try { fs.unlinkSync(path.join(os.tmpdir(), `ar-win-desk-helper-${process.pid}.ps1`)); } catch {}
}

process.on("exit", shutdownDesktopHelper);
