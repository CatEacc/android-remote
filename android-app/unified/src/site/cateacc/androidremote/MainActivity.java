package site.cateacc.androidremote;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.Gravity;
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
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.Toast;

import org.json.JSONObject;

import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Android Remote Unified App (Controller + Host in one APK).
 * - Home screen: Clean light card UI with 3-tab navigation & built-in QR scanner (assets/home.html)
 * - Controller mode: Zero-chrome fullscreen 60 FPS WebView with automatic token cookie
 * - Host mode: Starts/stops foreground HostTunnelService directly from the Host tab
 */
public final class MainActivity extends Activity {

    private static final String PREFS = "ar_unified_prefs";
    private static final String HOME_URL = "file:///android_asset/home.html";
    private static final int REQ_CAMERA = 101;
    private WebView webView;
    private Button btnHomePill;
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
                if (url != null && url.startsWith("file:///android_asset/")) {
                    lastLoadFailed = false;
                    inRemoteMode = false;
                    btnHomePill.setVisibility(View.GONE);
                } else {
                    lastLoadFailed = false;
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                boolean isHome = (url == null || url.startsWith("file:///android_asset/"));
                if (isHome || lastLoadFailed) {
                    inRemoteMode = false;
                    applySystemBars(true);
                    webView.setBackgroundColor(Color.parseColor("#F5F7FA"));
                    btnHomePill.setVisibility(View.GONE);
                } else {
                    inRemoteMode = true;
                    applySystemBars(false);
                    webView.setBackgroundColor(Color.parseColor("#06070B"));
                    btnHomePill.setVisibility(View.VISIBLE);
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
                            btnHomePill.setVisibility(View.GONE);
                            Toast.makeText(
                                    MainActivity.this,
                                    "无法连接设备，请检查网络或使用公网直连扫码",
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

        // Floating pill visible only when actually inside remote control page (placed mid-right so it never blocks bottom tabs)
        btnHomePill = new Button(this);
        btnHomePill.setText("返回首页");
        btnHomePill.setTextColor(Color.parseColor("#FFFFFF"));
        btnHomePill.setTextSize(11.5f);
        btnHomePill.setAllCaps(false);
        btnHomePill.setPadding(dp(11), dp(4), dp(11), dp(4));
        GradientDrawable gd = new GradientDrawable();
        gd.setColor(Color.parseColor("#B8111827"));
        gd.setCornerRadius(dp(999));
        gd.setStroke(dp(1), Color.parseColor("#475569"));
        btnHomePill.setBackground(gd);
        btnHomePill.setVisibility(View.GONE);
        btnHomePill.setOnClickListener(v -> showHome());
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER_VERTICAL | Gravity.END);
        lp.setMargins(0, 0, dp(8), 0);
        root.addView(btnHomePill, lp);

        setContentView(root);
        showHome();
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

    private void applySystemBars(boolean lightMode) {
        if (Build.VERSION.SDK_INT < 21) return;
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
        applySystemBars(true);
        webView.setBackgroundColor(Color.parseColor("#F5F7FA"));
        btnHomePill.setVisibility(View.GONE);
        webView.loadUrl(HOME_URL);
    }

    @Override
    public void onBackPressed() {
        if (inRemoteMode) {
            if (webView.canGoBack()) webView.goBack();
            else showHome();
            return;
        }
        super.onBackPressed();
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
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
            HttpURLConnection conn = null;
            try {
                String clean = baseUrl == null ? "" : baseUrl.trim();
                while (clean.endsWith("/")) clean = clean.substring(0, clean.length() - 1);
                if (clean.isEmpty()) return false;
                URL u = new URL(clean + "/api/health");
                conn = (HttpURLConnection) u.openConnection();
                conn.setConnectTimeout(1500);
                conn.setReadTimeout(1500);
                conn.setRequestMethod("GET");
                int code = conn.getResponseCode();
                return code >= 200 && code < 500;
            } catch (Throwable ignored) {
                return false;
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
                Toast.makeText(MainActivity.this, "正在连接 " + url + " ...", Toast.LENGTH_SHORT).show();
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
    }
}
