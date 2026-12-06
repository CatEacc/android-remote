package site.cateacc.androidremote;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;

import org.json.JSONObject;

/**
 * Android Remote Unified App (Controller + Host in one APK).
 * - Home screen: Monochrome Titanium Dark Glass dashboard (assets/home.html)
 * - Controller mode: Zero-chrome fullscreen 60 FPS WebView with automatic token cookie
 * - Host mode: Starts/stops foreground HostTunnelService directly from the home toggle
 */
public final class MainActivity extends Activity {

    private static final String PREFS = "ar_unified_prefs";
    private WebView webView;
    private Button btnHomePill;
    private boolean inRemoteMode = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (Build.VERSION.SDK_INT >= 21) {
            getWindow().setStatusBarColor(Color.parseColor("#06070B"));
            getWindow().setNavigationBarColor(Color.parseColor("#06070B"));
        }

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#06070B"));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#07080B"));
        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setMediaPlaybackRequiresUserGesture(false);
        ws.setUseWideViewPort(true);
        ws.setLoadWithOverviewMode(true);
        ws.setSupportZoom(false);
        webView.addJavascriptInterface(new Bridge(), "AndroidBridge");
        webView.setWebViewClient(new WebViewClient());
        webView.setWebChromeClient(new WebChromeClient());
        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        // Floating pill visible only when controlling a remote device to return to APK Home
        btnHomePill = new Button(this);
        btnHomePill.setText("返回首页");
        btnHomePill.setTextColor(Color.parseColor("#E4E4E7"));
        btnHomePill.setTextSize(11.5f);
        btnHomePill.setAllCaps(false);
        btnHomePill.setPadding(dp(11), dp(4), dp(11), dp(4));
        GradientDrawable gd = new GradientDrawable();
        gd.setColor(Color.parseColor("#CC181A22"));
        gd.setCornerRadius(dp(999));
        gd.setStroke(dp(1), Color.parseColor("#3F4454"));
        btnHomePill.setBackground(gd);
        btnHomePill.setVisibility(View.GONE);
        btnHomePill.setOnClickListener(v -> showHome());
        FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM | Gravity.END);
        lp.setMargins(0, 0, dp(12), dp(16));
        root.addView(btnHomePill, lp);

        setContentView(root);
        showHome();
    }

    private void showHome() {
        inRemoteMode = false;
        btnHomePill.setVisibility(View.GONE);
        webView.loadUrl("file:///android_asset/home.html");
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
        public void openRemote(String url, String token) {
            runOnUiThread(() -> {
                if (token != null && !token.trim().isEmpty()) {
                    CookieManager cm = CookieManager.getInstance();
                    cm.setAcceptCookie(true);
                    cm.setCookie(url, "ar_token=" + token.trim() + "; Path=/");
                    cm.flush();
                }
                inRemoteMode = true;
                btnHomePill.setVisibility(View.VISIBLE);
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
