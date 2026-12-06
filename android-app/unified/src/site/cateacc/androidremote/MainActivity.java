package site.cateacc.androidremote;

import android.Manifest;
import android.app.Activity;
import android.app.PendingIntent;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Android Remote Unified App (Controller + Host in one APK).
 * - Home screen: Clean light 3-tab UI with built-in QR scanner (assets/home.html)
 * - Controller mode: Zero-chrome fullscreen WebView with auto-landscape immersive mode for Windows Desktop
 * - Host mode: Starts/stops foreground HostTunnelService directly from the Host tab
 */
public final class MainActivity extends Activity {

    private static final String PREFS = "ar_unified_prefs";
    private static final String HOME_URL = "file:///android_asset/home.html";
    private static final String ACTION_INSTALL_COMMIT = "site.cateacc.androidremote.INSTALL_COMMIT";
    private static final int REQ_CAMERA = 101;
    private WebView webView;
    private boolean inRemoteMode = false;
    private boolean lastLoadFailed = false;
    private PermissionRequest pendingWebPermission = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#F5F7FA"));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#F5F7FA"));
        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setMediaPlaybackRequiresUserGesture(false);
        ws.setUseWideViewPort(true);
        ws.setLoadWithOverviewMode(true);
        ws.setSupportZoom(false);
        webView.addJavascriptInterface(new Bridge(), "AndroidBridge");
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                super.onPageStarted(view, url, favicon);
                lastLoadFailed = false;
                if (url != null && url.startsWith("file:///android_asset/")) {
                    inRemoteMode = false;
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                boolean isHome = (url == null || url.startsWith("file:///android_asset/"));
                if (isHome || lastLoadFailed) {
                    inRemoteMode = false;
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
                    applySystemBars(true, false);
                    webView.setBackgroundColor(Color.parseColor("#F5F7FA"));
                } else {
                    inRemoteMode = true;
                    applySystemBars(false, false);
                    webView.setBackgroundColor(Color.parseColor("#06070B"));
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (request != null && request.isForMainFrame()) {
                    String failedUrl = request.getUrl() != null ? request.getUrl().toString() : "";
                    if (!failedUrl.startsWith("file:///android_asset/")) {
                        lastLoadFailed = true;
                        runOnUiThread(() -> {
                            Toast.makeText(
                                    MainActivity.this,
                                    "无法连接设备，请检查网络或重新扫码",
                                    Toast.LENGTH_LONG
                            ).show();
                            showHome();
                        });
                    }
                }
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public Bitmap getDefaultVideoPoster() {
                return Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888);
            }

            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(() -> {
                    if (Build.VERSION.SDK_INT >= 23 &&
                            checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                        pendingWebPermission = request;
                        requestPermissions(new String[]{Manifest.permission.CAMERA}, REQ_CAMERA);
                    } else {
                        request.grant(request.getResources());
                    }
                });
            }
        });
        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        setContentView(root);
        showHome();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        if (intent == null || !ACTION_INSTALL_COMMIT.equals(intent.getAction())) return;
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirm = intent.getParcelableExtra(Intent.EXTRA_INTENT);
            if (confirm != null) {
                try {
                    startActivity(confirm);
                } catch (Throwable t) {
                    notifyUpdateStatus("无法拉起系统安装界面");
                }
            }
        } else if (status == PackageInstaller.STATUS_SUCCESS) {
            notifyUpdateStatus("更新完成");
            Toast.makeText(this, "AR远控 更新完成", Toast.LENGTH_SHORT).show();
        } else {
            String msg = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
            notifyUpdateStatus("安装取消或失败");
            if (msg != null && !msg.isEmpty()) {
                Toast.makeText(this, "更新未完成: " + msg, Toast.LENGTH_LONG).show();
            }
        }
    }

    private void notifyUpdateStatus(final String text) {
        runOnUiThread(() -> {
            if (webView == null) return;
            String safe = text.replace("\\", "\\\\").replace("'", "\\'");
            webView.evaluateJavascript("window.__onUpdateStatus && window.__onUpdateStatus('" + safe + "')", null);
        });
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_CAMERA && pendingWebPermission != null) {
            PermissionRequest req = pendingWebPermission;
            pendingWebPermission = null;
            if (grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED) {
                req.grant(req.getResources());
            } else {
                req.deny();
            }
        }
    }

    private void applySystemBars(boolean lightMode, boolean immersiveFullscreen) {
        if (Build.VERSION.SDK_INT < 21) return;
        if (immersiveFullscreen) {
            getWindow().setStatusBarColor(Color.parseColor("#000000"));
            getWindow().setNavigationBarColor(Color.parseColor("#000000"));
            getWindow().getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_FULLSCREEN
            );
            return;
        }
        if (lightMode) {
            getWindow().setStatusBarColor(Color.parseColor("#F5F7FA"));
            getWindow().setNavigationBarColor(Color.parseColor("#FFFFFF"));
            int flags = 0;
            if (Build.VERSION.SDK_INT >= 23) flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            if (Build.VERSION.SDK_INT >= 26) flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
            getWindow().getDecorView().setSystemUiVisibility(flags);
        } else {
            getWindow().setStatusBarColor(Color.parseColor("#06070B"));
            getWindow().setNavigationBarColor(Color.parseColor("#06070B"));
            getWindow().getDecorView().setSystemUiVisibility(0);
        }
    }

    private void showHome() {
        inRemoteMode = false;
        setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
        applySystemBars(true, false);
        webView.setBackgroundColor(Color.parseColor("#F5F7FA"));
        webView.loadUrl(HOME_URL);
    }

    @Override
    public void onBackPressed() {
        if (inRemoteMode) {
            showHome();
            return;
        }
        super.onBackPressed();
    }

    final class Bridge {
        @JavascriptInterface
        public String getDevicesJson() {
            return getSharedPreferences(PREFS, MODE_PRIVATE).getString("devices_json", "[]");
        }

        @JavascriptInterface
        public void saveDevicesJson(String json) {
            getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString("devices_json", json).apply();
        }

        @JavascriptInterface
        public void exitRemote() {
            runOnUiThread(() -> showHome());
        }

        @JavascriptInterface
        public void setImmersiveLandscape(boolean enable) {
            runOnUiThread(() -> {
                if (enable) {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
                    applySystemBars(false, true);
                } else {
                    setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_PORTRAIT);
                    applySystemBars(!inRemoteMode, false);
                }
            });
        }

        @JavascriptInterface
        public void openDevSettings() {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Settings.ACTION_APPLICATION_DEVELOPMENT_SETTINGS));
                } catch (Throwable ignored) {
                    try { startActivity(new Intent(Settings.ACTION_SETTINGS)); } catch (Throwable ignored2) {}
                }
            });
        }

        @JavascriptInterface
        public String getClipboardText() {
            try {
                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                if (cm != null && cm.hasPrimaryClip()) {
                    ClipData clip = cm.getPrimaryClip();
                    if (clip != null && clip.getItemCount() > 0) {
                        CharSequence cs = clip.getItemAt(0).coerceToText(MainActivity.this);
                        return cs != null ? cs.toString().trim() : "";
                    }
                }
            } catch (Throwable ignored) {}
            return "";
        }

        @JavascriptInterface
        public boolean probeOnline(String baseUrl) {
            try {
                JSONObject info = new JSONObject(probeDeviceInfo(baseUrl, ""));
                return info.optBoolean("online", false);
            } catch (Throwable ignored) {
                return false;
            }
        }

        @JavascriptInterface
        public String probeDeviceInfo(String baseUrl, String token) {
            HttpURLConnection conn = null;
            try {
                String clean = baseUrl == null ? "" : baseUrl.trim();
                while (clean.endsWith("/")) clean = clean.substring(0, clean.length() - 1);
                if (clean.isEmpty()) return "{\"online\":false}";
                URL u = new URL(clean + "/api/health");
                conn = (HttpURLConnection) u.openConnection();
                conn.setConnectTimeout(1800);
                conn.setReadTimeout(1800);
                conn.setRequestMethod("GET");
                if (token != null && !token.trim().isEmpty()) {
                    conn.setRequestProperty("Authorization", "Bearer " + token.trim());
                }
                int code = conn.getResponseCode();
                if (code >= 200 && code < 300) {
                    BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), "UTF-8"));
                    StringBuilder sb = new StringBuilder();
                    String line;
                    while ((line = br.readLine()) != null) sb.append(line);
                    br.close();
                    JSONObject body = new JSONObject(sb.toString());
                    return new JSONObject()
                            .put("online", true)
                            .put("hostname", body.optString("hostname", ""))
                            .toString();
                }
                return new JSONObject().put("online", code >= 200 && code < 500).put("hostname", "").toString();
            } catch (Throwable ignored) {
                return "{\"online\":false}";
            } finally {
                if (conn != null) conn.disconnect();
            }
        }

        @JavascriptInterface
        public void openRemote(String url, String token) {
            runOnUiThread(() -> {
                if (token != null && !token.trim().isEmpty()) {
                    CookieManager cm = CookieManager.getInstance();
                    cm.setAcceptCookie(true);
                    cm.setCookie(url, "ar_token=" + token.trim() + "; Path=/");
                    cm.flush();
                }
                webView.loadUrl(url);
            });
        }

        @JavascriptInterface
        public String getHostStatusJson() {
            SharedPreferences sp = getSharedPreferences(PREFS, MODE_PRIVATE);
            try {
                return new JSONObject()
                        .put("running", HostTunnelService.isRunning())
                        .put("connected", HostTunnelService.isConnected())
                        .put("statusText", HostTunnelService.getStatusText())
                        .put("uptime", HostTunnelService.getUptimeText())
                        .put("relayUrl", sp.getString("host_relay_url", ""))
                        .put("hasToken", !sp.getString("host_relay_token", "").isEmpty())
                        .toString();
            } catch (Throwable t) {
                return "{}";
            }
        }

        @JavascriptInterface
        public String getHostLogs() {
            return HostTunnelService.getRecentLogs();
        }

        @JavascriptInterface
        public void startHost(String relayUrl, String token) {
            SharedPreferences sp = getSharedPreferences(PREFS, MODE_PRIVATE);
            String finalToken = (token != null && !token.trim().isEmpty())
                    ? token.trim()
                    : sp.getString("host_relay_token", "");
            if (relayUrl == null || relayUrl.trim().isEmpty() || finalToken.isEmpty()) return;

            sp.edit()
                    .putString("host_relay_url", relayUrl.trim())
                    .putString("host_relay_token", finalToken)
                    .apply();

            Intent svc = new Intent(MainActivity.this, HostTunnelService.class);
            svc.putExtra("relay_url", relayUrl.trim());
            svc.putExtra("relay_token", finalToken);
            if (Build.VERSION.SDK_INT >= 26) startForegroundService(svc);
            else startService(svc);
        }

        @JavascriptInterface
        public void stopHost() {
            stopService(new Intent(MainActivity.this, HostTunnelService.class));
        }

        @JavascriptInterface
        public void installUpdateApk(final String primaryUrl) {
            if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
                runOnUiThread(() -> {
                    Toast.makeText(MainActivity.this, "请先开启「允许安装未知应用」，再点一次一键更新", Toast.LENGTH_LONG).show();
                    try {
                        Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                                Uri.parse("package:" + getPackageName()));
                        startActivity(i);
                    } catch (Throwable ignored) {}
                });
                notifyUpdateStatus("需先授权安装权限");
                return;
            }
            new Thread(() -> {
                String baseUrl = (primaryUrl != null && !primaryUrl.trim().isEmpty())
                        ? primaryUrl.trim()
                        : "https://github.com/CatEacc/android-remote/releases/latest/download/android-remote.apk";
                String[] mirrors = new String[]{
                        baseUrl,
                        "https://gh-proxy.com/" + baseUrl
                };
                PackageInstaller.Session session = null;
                try {
                    HttpURLConnection conn = null;
                    for (String candidate : mirrors) {
                        try {
                            notifyUpdateStatus("连接更新源...");
                            HttpURLConnection c = (HttpURLConnection) new URL(candidate).openConnection();
                            c.setConnectTimeout(10000);
                            c.setReadTimeout(20000);
                            c.setInstanceFollowRedirects(true);
                            c.setRequestProperty("User-Agent", "ARRemote-Android");
                            if (c.getResponseCode() >= 200 && c.getResponseCode() < 300) {
                                conn = c;
                                break;
                            }
                            c.disconnect();
                        } catch (Throwable ignored) {}
                    }
                    if (conn == null) {
                        notifyUpdateStatus("下载失败，请检查网络");
                        return;
                    }
                    long total = conn.getContentLengthLong();
                    PackageInstaller pi = getPackageManager().getPackageInstaller();
                    PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(
                            PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                    int sessionId = pi.createSession(params);
                    session = pi.openSession(sessionId);

                    long copied = 0;
                    int lastPct = -1;
                    try (InputStream in = conn.getInputStream();
                         OutputStream out = session.openWrite("ar_update.apk", 0, total > 0 ? total : -1)) {
                        byte[] buf = new byte[16384];
                        int n;
                        while ((n = in.read(buf)) > 0) {
                            out.write(buf, 0, n);
                            copied += n;
                            if (total > 0) {
                                int pct = (int) Math.min(99, (copied * 100L) / total);
                                if (pct != lastPct && (pct % 5 == 0 || pct >= 95)) {
                                    lastPct = pct;
                                    notifyUpdateStatus("下载中 " + pct + "%");
                                }
                            } else if (copied % 65536 < 16384) {
                                notifyUpdateStatus("下载中 " + (copied / 1024) + " KB");
                            }
                        }
                        session.fsync(out);
                    } finally {
                        conn.disconnect();
                    }

                    notifyUpdateStatus("正在调起系统更新...");
                    Intent cb = new Intent(MainActivity.this, MainActivity.class);
                    cb.setAction(ACTION_INSTALL_COMMIT);
                    int flags = PendingIntent.FLAG_UPDATE_CURRENT;
                    if (Build.VERSION.SDK_INT >= 31) flags |= PendingIntent.FLAG_MUTABLE;
                    PendingIntent pending = PendingIntent.getActivity(MainActivity.this, sessionId, cb, flags);
                    session.commit(pending.getIntentSender());
                    session.close();
                    session = null;
                } catch (Throwable t) {
                    notifyUpdateStatus("更新失败: " + (t.getMessage() != null ? t.getMessage() : "未知错误"));
                } finally {
                    if (session != null) {
                        try { session.abandon(); } catch (Throwable ignored) {}
                    }
                }
            }).start();
        }
    }
}
