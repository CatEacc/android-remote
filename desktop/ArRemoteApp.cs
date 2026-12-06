// CatEacc/android-remote | https://github.com/CatEacc/android-remote | Channel: https://t.me/CatCryptoMaster
// Native Windows x64 Desktop Application Host (WebView2 + Single-Instance + Modern System Tray + Auto-Start)

using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Net.Sockets;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;

namespace ArRemoteDesktop
{
    static class NativeMethods
    {
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        public static extern bool SetDllDirectory(string lpPathName);

        [DllImport("user32.dll")]
        public static extern bool SetProcessDpiAwarenessContext(IntPtr value);

        [DllImport("user32.dll")]
        public static extern bool SetProcessDPIAware();

        [DllImport("user32.dll")]
        public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

        [DllImport("user32.dll")]
        public static extern bool SetForegroundWindow(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern bool AllowSetForegroundWindow(int dwProcessId);

        public const int SW_RESTORE = 9;
        public const int ASFW_ANY = -1;

        [DllImport("dwmapi.dll", CharSet = CharSet.Unicode, PreserveSig = true)]
        public static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

        public static void EnableHighDpi()
        {
            try
            {
                // DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = -4
                if (!SetProcessDpiAwarenessContext(new IntPtr(-4)))
                {
                    SetProcessDPIAware();
                }
            }
            catch
            {
                try { SetProcessDPIAware(); } catch { }
            }
        }

        public static void EnableRoundedCorners(IntPtr hwnd)
        {
            try
            {
                int pref = 2; // DWMWCP_ROUND
                DwmSetWindowAttribute(hwnd, 33, ref pref, sizeof(int));
            }
            catch { }
        }
    }

    static class ArTrayIcons
    {
        public static Bitmap Create(string kind, Color color)
        {
            var bmp = new Bitmap(20, 20);
            using (var g = Graphics.FromImage(bmp))
            {
                g.SmoothingMode = SmoothingMode.AntiAlias;
                g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                using (var pen = new Pen(color, 1.65f))
                {
                    pen.StartCap = LineCap.Round;
                    pen.EndCap = LineCap.Round;
                    pen.LineJoin = LineJoin.Round;
                    if (kind == "home")
                    {
                        var p = new GraphicsPath();
                        p.AddLines(new PointF[] {
                            new PointF(3.2f, 8.6f),
                            new PointF(10f, 3.2f),
                            new PointF(16.8f, 8.6f),
                            new PointF(16.8f, 15.6f),
                            new PointF(3.2f, 15.6f)
                        });
                        p.CloseFigure();
                        g.DrawPath(pen, p);
                        g.DrawLine(pen, 8.2f, 13.5f, 11.8f, 13.5f);
                    }
                    else if (kind == "autostart")
                    {
                        g.DrawEllipse(pen, 3f, 3f, 14f, 14f);
                        g.DrawLines(pen, new PointF[] { new PointF(6.5f, 10.2f), new PointF(9.1f, 12.8f), new PointF(13.8f, 7.6f) });
                    }
                    else if (kind == "autostart_off")
                    {
                        g.DrawEllipse(pen, 3f, 3f, 14f, 14f);
                        g.DrawLine(pen, 10f, 6.2f, 10f, 10.2f);
                        g.DrawLine(pen, 10f, 10.2f, 12.8f, 11.8f);
                    }
                    else if (kind == "update")
                    {
                        g.DrawArc(pen, 3.2f, 3.2f, 13.6f, 13.6f, 25, 300);
                        g.DrawLines(pen, new PointF[] { new PointF(13.2f, 3.5f), new PointF(16.6f, 4.4f), new PointF(15.6f, 7.8f) });
                    }
                    else if (kind == "power")
                    {
                        g.DrawArc(pen, 3.5f, 4f, 13f, 13f, -55, 290);
                        g.DrawLine(pen, 10f, 2.5f, 10f, 9.5f);
                    }
                }
            }
            return bmp;
        }
    }

    class ArModernMenuRenderer : ToolStripProfessionalRenderer
    {
        protected override void OnRenderToolStripBackground(ToolStripRenderEventArgs e)
        {
            using (var b = new SolidBrush(Color.White))
                e.Graphics.FillRectangle(b, e.AffectedBounds);
        }

        protected override void OnRenderImageMargin(ToolStripRenderEventArgs e)
        {
            using (var b = new SolidBrush(Color.White))
                e.Graphics.FillRectangle(b, e.AffectedBounds);
        }

        protected override void OnRenderToolStripBorder(ToolStripRenderEventArgs e)
        {
            using (var pen = new Pen(Color.FromArgb(229, 231, 235), 1f))
                e.Graphics.DrawRectangle(pen, new Rectangle(0, 0, e.AffectedBounds.Width - 1, e.AffectedBounds.Height - 1));
        }

        protected override void OnRenderMenuItemBackground(ToolStripItemRenderEventArgs e)
        {
            if (!e.Item.Selected) return;
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            var rect = new Rectangle(6, 2, e.Item.Width - 12, e.Item.Height - 4);
            using (var path = new GraphicsPath())
            {
                int d = 12;
                path.AddArc(rect.X, rect.Y, d, d, 180, 90);
                path.AddArc(rect.Right - d, rect.Y, d, d, 270, 90);
                path.AddArc(rect.Right - d, rect.Bottom - d, d, d, 0, 90);
                path.AddArc(rect.X, rect.Bottom - d, d, d, 90, 90);
                path.CloseFigure();
                using (var b = new SolidBrush(Color.FromArgb(243, 244, 246)))
                    e.Graphics.FillPath(b, path);
            }
        }

        protected override void OnRenderSeparator(ToolStripSeparatorRenderEventArgs e)
        {
            int y = e.Item.Height / 2;
            using (var pen = new Pen(Color.FromArgb(236, 238, 242), 1f))
                e.Graphics.DrawLine(pen, 12, y, e.Item.Width - 12, y);
        }
    }

    class MainWindow : Form
    {
        private readonly string _rootDir;
        private readonly string _binDir;
        private readonly int _port;
        private readonly string _baseUrl;
        private readonly bool _startSilent;
        private readonly EventWaitHandle _showEvent;

        private Process _nodeProc;
        private WebView2 _webView;
        private NotifyIcon _tray;
        private ToolStripMenuItem _itemAutoStart;
        private bool _exiting;
        private bool _shownOnce;
        private bool _webReady;

        private const string RunRegSubKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string RunRegName = "ARRemoteDesktop";

        private static readonly string LogPath = Path.Combine(Path.GetTempPath(), "ar-desktop.log");
        private static void Log(string msg)
        {
            try { File.AppendAllText(LogPath, DateTime.Now.ToString("HH:mm:ss.fff") + " " + msg + "\r\n"); } catch { }
        }

        public MainWindow(string rootDir, int port, bool startSilent, EventWaitHandle showEvent)
        {
            Log("MainWindow ctor port=" + port + " silent=" + startSilent);
            _rootDir = rootDir;
            _binDir = Path.Combine(rootDir, "bin");
            _port = port;
            _baseUrl = "http://127.0.0.1:" + port + "/";
            _startSilent = startSilent;
            _showEvent = showEvent;

            Text = "AR远控 — CatEacc 桌面工作台";
            StartPosition = FormStartPosition.CenterScreen;
            Size = new Size(1220, 790);
            MinimumSize = new Size(920, 620);
            BackColor = Color.FromArgb(243, 242, 236);

            string icoPath = Path.Combine(rootDir, "scripts", "ar.ico");
            if (File.Exists(icoPath))
            {
                try { Icon = new Icon(icoPath); } catch { }
            }
            else
            {
                try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
            }

            _webView = new WebView2
            {
                Dock = DockStyle.Fill,
                DefaultBackgroundColor = Color.FromArgb(243, 242, 236)
            };
            Controls.Add(_webView);

            InitTray();
            StartBackendServer();
            StartShowSignalListener();

            Load += async (s, e) => await InitWebViewAsync();
            FormClosing += OnWindowClosing;
        }

        protected override void SetVisibleCore(bool value)
        {
            if (_startSilent && !_shownOnce)
            {
                _shownOnce = true;
                base.SetVisibleCore(false);
                if (!IsHandleCreated) CreateHandle();
                var initTask = InitWebViewAsync();
                return;
            }
            base.SetVisibleCore(value);
        }

        private void InitTray()
        {
            var inkColor = Color.FromArgb(39, 39, 42);
            var okColor = Color.FromArgb(5, 150, 105);
            var dangerColor = Color.FromArgb(220, 38, 38);

            var menu = new ContextMenuStrip
            {
                Renderer = new ArModernMenuRenderer(),
                Font = new Font("Microsoft YaHei UI", 9.5f),
                ForeColor = Color.FromArgb(24, 24, 27),
                BackColor = Color.White,
                Padding = new Padding(2, 6, 2, 6),
                ImageScalingSize = new Size(20, 20),
                ShowCheckMargin = false,
                ShowImageMargin = true
            };
            menu.HandleCreated += (s, e) => NativeMethods.EnableRoundedCorners(menu.Handle);
            menu.Opened += (s, e) => NativeMethods.EnableRoundedCorners(menu.Handle);

            var itemOpen = MakeMenuItem("显示主界面", ArTrayIcons.Create("home", inkColor), inkColor);
            itemOpen.Click += (s, e) => ShowAndActivate();
            menu.Items.Add(itemOpen);

            bool autoOn = IsAutoStartEnabled();
            _itemAutoStart = MakeMenuItem(
                autoOn ? "开机自启：已开启" : "开机自启：未开启",
                ArTrayIcons.Create(autoOn ? "autostart" : "autostart_off", autoOn ? okColor : inkColor),
                inkColor
            );
            _itemAutoStart.Click += (s, e) =>
            {
                bool next = !IsAutoStartEnabled();
                SetAutoStartEnabled(next);
                _itemAutoStart.Text = next ? "开机自启：已开启" : "开机自启：未开启";
                _itemAutoStart.Image = ArTrayIcons.Create(next ? "autostart" : "autostart_off", next ? okColor : inkColor);
            };
            menu.Items.Add(_itemAutoStart);

            var itemUpdate = MakeMenuItem("检查更新", ArTrayIcons.Create("update", inkColor), inkColor);
            itemUpdate.Click += (s, e) =>
            {
                try { Process.Start(new ProcessStartInfo("https://github.com/CatEacc/android-remote/releases/latest") { UseShellExecute = true }); } catch { }
            };
            menu.Items.Add(itemUpdate);

            menu.Items.Add(new ToolStripSeparator { AutoSize = false, Size = new Size(192, 10) });

            var itemExit = MakeMenuItem("退出", ArTrayIcons.Create("power", dangerColor), dangerColor);
            itemExit.Click += (s, e) => ExitApplication();
            menu.Items.Add(itemExit);

            _tray = new NotifyIcon
            {
                Icon = Icon ?? SystemIcons.Application,
                Text = "AR远控 (CatEacc) - 端口 " + _port,
                ContextMenuStrip = menu,
                Visible = true
            };
            _tray.MouseClick += (s, e) =>
            {
                if (e.Button == MouseButtons.Left) ShowAndActivate();
            };
        }

        private static ToolStripMenuItem MakeMenuItem(string text, Image icon, Color fore)
        {
            return new ToolStripMenuItem
            {
                Text = text,
                Image = icon,
                ForeColor = fore,
                AutoSize = false,
                Size = new Size(192, 36),
                Padding = new Padding(6, 4, 10, 4),
                ImageAlign = ContentAlignment.MiddleLeft,
                TextAlign = ContentAlignment.MiddleLeft
            };
        }

        private bool IsAutoStartEnabled()
        {
            try
            {
                using (var key = Registry.CurrentUser.OpenSubKey(RunRegSubKey, false))
                {
                    if (key == null) return false;
                    var v = key.GetValue(RunRegName) as string;
                    return !string.IsNullOrWhiteSpace(v);
                }
            }
            catch { return false; }
        }

        private void SetAutoStartEnabled(bool enable)
        {
            try
            {
                using (var key = Registry.CurrentUser.OpenSubKey(RunRegSubKey, true))
                {
                    if (key == null) return;
                    if (enable)
                    {
                        key.SetValue(RunRegName, "\"" + Application.ExecutablePath + "\" --silent");
                        // Remove legacy PS1 tray startup entry if present
                        try { key.DeleteValue("ARRemoteTray", false); } catch { }
                    }
                    else
                    {
                        key.DeleteValue(RunRegName, false);
                        try { key.DeleteValue("ARRemoteTray", false); } catch { }
                    }
                }
            }
            catch { }
        }

        private void StartBackendServer()
        {
            // If server is already listening on _port, reuse it
            if (IsPortOpen(_port)) return;
            string nodeExe = Path.Combine(_binDir, "node.exe");
            string serverJs = Path.Combine(_rootDir, "server", "index.mjs");
            if (!File.Exists(nodeExe) || !File.Exists(serverJs)) return;

            var psi = new ProcessStartInfo
            {
                FileName = nodeExe,
                Arguments = "\"" + serverJs + "\" --host 0.0.0.0 --port " + _port,
                WorkingDirectory = _rootDir,
                UseShellExecute = false,
                CreateNoWindow = true
            };
            try { _nodeProc = Process.Start(psi); } catch { }
        }

        private static bool IsPortOpen(int port)
        {
            try
            {
                using (var c = new TcpClient())
                {
                    var ar = c.BeginConnect("127.0.0.1", port, null, null);
                    bool ok = ar.AsyncWaitHandle.WaitOne(180);
                    if (ok && c.Connected) { c.EndConnect(ar); return true; }
                }
            }
            catch { }
            return false;
        }

        private async Task InitWebViewAsync()
        {
            if (_webReady) return;
            _webReady = true;

            await Task.Run(() =>
            {
                for (int i = 0; i < 40; i++)
                {
                    if (IsPortOpen(_port)) break;
                    Thread.Sleep(150);
                }
            });

            try
            {
                string userData = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                    "ARRemote",
                    "WebView2"
                );
                Directory.CreateDirectory(userData);
                var env = await CoreWebView2Environment.CreateAsync(null, userData);
                await _webView.EnsureCoreWebView2Async(env);

                var s = _webView.CoreWebView2.Settings;
                s.IsStatusBarEnabled = false;
                s.AreDefaultContextMenusEnabled = false;
                s.AreDevToolsEnabled = false;
                s.IsZoomControlEnabled = false;

                // Open external links (e.g. GitHub / Releases) in the user's system browser
                _webView.CoreWebView2.NewWindowRequested += (sender, args) =>
                {
                    args.Handled = true;
                    if (!string.IsNullOrEmpty(args.Uri))
                    {
                        try { Process.Start(new ProcessStartInfo(args.Uri) { UseShellExecute = true }); } catch { }
                    }
                };

                _webView.CoreWebView2.Navigate(_baseUrl);
                Log("WebView2 navigated to " + _baseUrl);
            }
            catch (Exception ex)
            {
                Log("WebView2 error: " + ex);
                MessageBox.Show(
                    "初始化 WebView2 内核失败：" + ex.Message + "\n请确认系统已安装 Microsoft Edge WebView2 Runtime。",
                    "AR远控",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Warning
                );
            }
        }

        private void StartShowSignalListener()
        {
            var t = new Thread(() =>
            {
                while (!_exiting)
                {
                    if (_showEvent.WaitOne(500))
                    {
                        if (_exiting) break;
                        try
                        {
                            if (IsHandleCreated)
                                BeginInvoke((Action)ShowAndActivate);
                        }
                        catch { }
                    }
                }
            })
            { IsBackground = true };
            t.Start();
        }

        public void ShowAndActivate()
        {
            Log("ShowAndActivate called, Visible=" + Visible + " State=" + WindowState);
            _shownOnce = true;
            if (!Visible) Show();
            if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
            NativeMethods.ShowWindow(Handle, NativeMethods.SW_RESTORE);
            NativeMethods.SetForegroundWindow(Handle);
            Activate();
        }

        private void OnWindowClosing(object sender, FormClosingEventArgs e)
        {
            if (!_exiting && e.CloseReason == CloseReason.UserClosing)
            {
                // Minimize to System Tray instead of quitting (just like UU Remote / WeChat)
                e.Cancel = true;
                Hide();
            }
        }

        private void ExitApplication()
        {
            _exiting = true;
            try { _showEvent.Set(); } catch { }
            try
            {
                if (_tray != null)
                {
                    _tray.Visible = false;
                    _tray.Dispose();
                }
            }
            catch { }

            try
            {
                if (_nodeProc != null && !_nodeProc.HasExited) _nodeProc.Kill();
            }
            catch { }

            // Cleanly stop any child tools running out of <RootDir>\bin\ (cloudflared.exe, ffmpeg.exe, node.exe)
            try
            {
                string binPrefix = _binDir.ToLowerInvariant();
                foreach (var p in Process.GetProcesses())
                {
                    try
                    {
                        if (p.Id == Process.GetCurrentProcess().Id) continue;
                        string path = p.MainModule.FileName.ToLowerInvariant();
                        if (path.StartsWith(binPrefix)) p.Kill();
                    }
                    catch { }
                }
            }
            catch { }

            try { Close(); } catch { }
            Application.Exit();
        }
    }

    static class Program
    {
        private static string _binDir;

        [STAThread]
        static void Main(string[] args)
        {
            NativeMethods.EnableHighDpi();

            string rootDir = Path.GetDirectoryName(Application.ExecutablePath);
            _binDir = Path.Combine(rootDir, "bin");
            NativeMethods.SetDllDirectory(_binDir);

            // Resolve WebView2 managed DLLs cleanly from .\bin\ so root folder stays clean
            AppDomain.CurrentDomain.AssemblyResolve += (sender, e) =>
            {
                string name = new AssemblyName(e.Name).Name + ".dll";
                string candidate = Path.Combine(_binDir, name);
                return File.Exists(candidate) ? Assembly.LoadFrom(candidate) : null;
            };

            RunApp(rootDir, args);
        }

        [MethodImpl(MethodImplOptions.NoInlining)]
        private static void RunApp(string rootDir, string[] args)
        {
            bool startSilent = false;
            foreach (var a in args)
            {
                if (string.Equals(a, "--silent", StringComparison.OrdinalIgnoreCase) ||
                    string.Equals(a, "-silent", StringComparison.OrdinalIgnoreCase))
                {
                    startSilent = true;
                }
            }

            bool createdNew;
            using (var mutex = new Mutex(true, "Local\\CatEacc_ARRemote_Desktop_Mutex", out createdNew))
            using (var showEvent = new EventWaitHandle(false, EventResetMode.AutoReset, "Local\\CatEacc_ARRemote_Desktop_Show"))
            {
                if (!createdNew)
                {
                    // Hand foreground permission to existing instance, then signal it to restore & focus
                    try { NativeMethods.AllowSetForegroundWindow(NativeMethods.ASFW_ANY); } catch { }
                    showEvent.Set();
                    return;
                }

                int port = ReadOrInitPort(rootDir);
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.Run(new MainWindow(rootDir, port, startSilent, showEvent));
            }
        }

        private static int ReadOrInitPort(string rootDir)
        {
            string cfgPath = Path.Combine(rootDir, "ar-config.json");
            if (File.Exists(cfgPath))
            {
                try
                {
                    string txt = File.ReadAllText(cfgPath, Encoding.UTF8);
                    var m = Regex.Match(txt, "\"port\"\\s*:\\s*(\\d+)");
                    if (m.Success)
                    {
                        int p = int.Parse(m.Groups[1].Value);
                        if (p >= 1024 && p <= 65535) return p;
                    }
                    // Preserve existing keys if file exists without a port field
                    int addedPort = new Random().Next(20000, 55000);
                    string trimmed = txt.Trim();
                    if (trimmed.StartsWith("{") && trimmed.EndsWith("}"))
                    {
                        string inner = trimmed.Substring(1, trimmed.Length - 2).Trim();
                        string updated = inner.Length > 0
                            ? "{\n  \"port\": " + addedPort + ",\n  " + inner + "\n}\n"
                            : "{\n  \"port\": " + addedPort + "\n}\n";
                        File.WriteAllText(cfgPath, updated, new UTF8Encoding(false));
                        return addedPort;
                    }
                }
                catch { return 8787; }
            }
            int randPort = new Random().Next(20000, 55000);
            try
            {
                File.WriteAllText(cfgPath, "{\n  \"port\": " + randPort + "\n}\n", new UTF8Encoding(false));
            }
            catch { }
            return randPort;
        }
    }
}
