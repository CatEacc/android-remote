package site.cateacc.androidremote.client;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * Android Remote Client — Fullscreen zero-chrome controller app for Phone B.
 * Remembers your LAN or VPS Relay URL + RELAY_TOKEN and opens your remote phone console in fullscreen.
 */
public final class MainActivity extends Activity {

    private static final String PREFS = "ar_client_prefs";
    private WebView webView;
    private LinearLayout setupOverlay;
    private EditText etUrl;
    private EditText etToken;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        SharedPreferences sp = getSharedPreferences(PREFS, MODE_PRIVATE);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#07080B"));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#07080B"));
        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setMediaPlaybackRequiresUserGesture(false);
        ws.setUseWideViewPort(true);
        ws.setLoadWithOverviewMode(true);
        ws.setSupportZoom(false);
        webView.setWebViewClient(new WebViewClient());
        webView.setWebChromeClient(new WebChromeClient());
        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        // Floating settings pill (bottom-right) to switch server URL / Token anytime
        Button btnCfg = new Button(this);
        btnCfg.setText("节点");
        btnCfg.setTextColor(Color.parseColor("#D4D4D8"));
        btnCfg.setTextSize(11.5f);
        btnCfg.setAllCaps(false);
        btnCfg.setPadding(dp(10), dp(4), dp(10), dp(4));
        btnCfg.setBackground(makeBg("#CC181A22", "#3A3E4C", 999));
        btnCfg.setOnClickListener(v -> showSetupDialog());
        FrameLayout.LayoutParams cfgLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT,
                Gravity.BOTTOM | Gravity.END);
        cfgLp.setMargins(0, 0, dp(12), dp(16));
        root.addView(btnCfg, cfgLp);

        // Initial setup overlay (shown on first launch when URL is empty)
        setupOverlay = buildSetupOverlay(sp);
        root.addView(setupOverlay, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        setContentView(root);

        String savedUrl = sp.getString("server_url", "").trim();
        String savedToken = sp.getString("relay_token", "").trim();
        if (!savedUrl.isEmpty()) {
            setupOverlay.setVisibility(View.GONE);
            openRemote(savedUrl, savedToken);
        }
    }

    private LinearLayout buildSetupOverlay(SharedPreferences sp) {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(Color.parseColor("#07080B"));
        box.setPadding(dp(24), dp(24), dp(24), dp(24));

        TextView title = new TextView(this);
        title.setText("Android Remote · 主控端");
        title.setTextColor(Color.parseColor("#F4F4F6"));
        title.setTextSize(22);
        title.setPadding(0, 0, 0, dp(8));
        box.addView(title);

        TextView sub = new TextView(this);
        sub.setText("填写你的局域网地址或 VPS 加密中继地址，全屏零地址栏操控远程手机。");
        sub.setTextColor(Color.parseColor("#989BA6"));
        sub.setTextSize(13);
        sub.setPadding(0, 0, 0, dp(20));
        box.addView(sub);

        etUrl = makeInput("例如 https://remote.example.com 或 http://192.168.1.13:8787", sp.getString("server_url", ""), false);
        box.addView(etUrl, lpMatchWrap(0, 0, 0, dp(12)));

        etToken = makeInput("RELAY_TOKEN 密钥（局域网未设密码可留空）", sp.getString("relay_token", ""), true);
        box.addView(etToken, lpMatchWrap(0, 0, 0, dp(18)));

        Button btnGo = new Button(this);
        btnGo.setText("连接并进入全屏控制台");
        btnGo.setTextColor(Color.parseColor("#090A0F"));
        btnGo.setTextSize(15);
        btnGo.setAllCaps(false);
        btnGo.setBackground(makeBg("#F4F4F6", "#FFFFFF", 12));
        btnGo.setOnClickListener(v -> {
            String u = etUrl.getText().toString().trim();
            String t = etToken.getText().toString().trim();
            if (u.isEmpty()) return;
            if (!u.startsWith("http://") && !u.startsWith("https://")) u = "https://" + u;
            getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                    .putString("server_url", u)
                    .putString("relay_token", t)
                    .apply();
            setupOverlay.setVisibility(View.GONE);
            openRemote(u, t);
        });
        box.addView(btnGo, lpMatchWrap(0, 0, 0, 0));
        return box;
    }

    private void showSetupDialog() {
        SharedPreferences sp = getSharedPreferences(PREFS, MODE_PRIVATE);
        etUrl.setText(sp.getString("server_url", ""));
        etToken.setText(sp.getString("relay_token", ""));
        setupOverlay.setVisibility(View.VISIBLE);
    }

    private void openRemote(String url, String token) {
        if (!token.isEmpty()) {
            CookieManager cm = CookieManager.getInstance();
            cm.setAcceptCookie(true);
            cm.setCookie(url, "ar_token=" + token + "; Path=/");
            cm.flush();
        }
        webView.loadUrl(url);
    }

    @Override
    public void onBackPressed() {
        if (setupOverlay.getVisibility() == View.VISIBLE && webView.getUrl() != null) {
            setupOverlay.setVisibility(View.GONE);
            return;
        }
        if (webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    private EditText makeInput(String hint, String value, boolean password) {
        EditText et = new EditText(this);
        et.setHint(hint);
        et.setText(value);
        et.setHintTextColor(Color.parseColor("#525560"));
        et.setTextColor(Color.parseColor("#F4F4F6"));
        et.setTextSize(14);
        et.setSingleLine(true);
        et.setPadding(dp(12), dp(11), dp(12), dp(11));
        et.setBackground(makeBg("#0E1016", "#2A2D38", 12));
        if (password) et.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        return et;
    }

    private GradientDrawable makeBg(String fillHex, String strokeHex, int radiusDp) {
        GradientDrawable gd = new GradientDrawable();
        gd.setColor(Color.parseColor(fillHex));
        gd.setCornerRadius(dp(radiusDp));
        gd.setStroke(dp(1), Color.parseColor(strokeHex));
        return gd;
    }

    private LinearLayout.LayoutParams lpMatchWrap(int l, int t, int r, int b) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.setMargins(l, t, r, b);
        return lp;
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }
}
