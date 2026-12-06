package site.cateacc.androidremote.host;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

/**
 * Android Remote Host — Runs on the controlled Android phone.
 * Connects outbound via WSS to your self-hosted VPS Relay so no home PC is required.
 */
public final class MainActivity extends Activity {

    private static final String PREFS = "ar_host_prefs";
    private EditText etRelayUrl;
    private EditText etToken;
    private TextView tvStatus;
    private TextView tvLogs;
    private Button btnToggle;
    private final Handler uiHandler = new Handler(Looper.getMainLooper());
    private final Runnable statusPoller = new Runnable() {
        @Override
        public void run() {
            refreshStatus();
            uiHandler.postDelayed(this, 1000);
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        SharedPreferences sp = getSharedPreferences(PREFS, MODE_PRIVATE);

        ScrollView scroll = new ScrollView(this);
        scroll.setBackgroundColor(Color.parseColor("#07080B"));
        scroll.setFillViewport(true);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(20), dp(42), dp(20), dp(28));
        scroll.addView(root);

        TextView title = new TextView(this);
        title.setText("Android Remote · 被控端");
        title.setTextColor(Color.parseColor("#F4F4F6"));
        title.setTextSize(22);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        root.addView(title);

        TextView sub = new TextView(this);
        sub.setText("手机直连自建 VPS 加密中继，无需开电脑；外出用另一部手机浏览器即可远程操控本机。");
        sub.setTextColor(Color.parseColor("#989BA6"));
        sub.setTextSize(13);
        sub.setPadding(0, dp(6), 0, dp(18));
        root.addView(sub);

        tvStatus = new TextView(this);
        tvStatus.setText("状态：未连接");
        tvStatus.setTextColor(Color.parseColor("#FBBF24"));
        tvStatus.setTextSize(13.5f);
        tvStatus.setTypeface(Typeface.MONOSPACE);
        tvStatus.setPadding(dp(14), dp(12), dp(14), dp(12));
        tvStatus.setBackground(makeCardBg("#14161D", "#2A2D38"));
        root.addView(tvStatus, lpMatchWrap(0, 0, 0, dp(14)));

        root.addView(makeLabel("VPS 中继地址 (wss://your-domain/_tunnel)"));
        etRelayUrl = makeInput("wss://remote.example.com/_tunnel", sp.getString("relay_url", ""), false);
        root.addView(etRelayUrl, lpMatchWrap(0, dp(6), 0, dp(14)));

        root.addView(makeLabel("RELAY_TOKEN 密钥"));
        etToken = makeInput("输入你 VPS 上设置的 RELAY_TOKEN", sp.getString("relay_token", ""), true);
        root.addView(etToken, lpMatchWrap(0, dp(6), 0, dp(18)));

        btnToggle = new Button(this);
        btnToggle.setText("启动中继直连");
        btnToggle.setTextColor(Color.parseColor("#090A0F"));
        btnToggle.setTextSize(15);
        btnToggle.setTypeface(Typeface.DEFAULT_BOLD);
        btnToggle.setAllCaps(false);
        btnToggle.setBackground(makeCardBg("#F4F4F6", "#FFFFFF"));
        btnToggle.setOnClickListener(v -> toggleService());
        root.addView(btnToggle, lpMatchWrap(0, 0, 0, dp(18)));

        TextView tip = new TextView(this);
        tip.setText("提示：本机画面采集与触控需通过无线调试 / Shizuku 或已授权的 shell 通道；连接中继后，在另一部手机浏览器打开你的 VPS 域名即可操控。");
        tip.setTextColor(Color.parseColor("#656975"));
        tip.setTextSize(12);
        tip.setPadding(0, 0, 0, dp(14));
        root.addView(tip);

        root.addView(makeLabel("实时运行日志"));
        tvLogs = new TextView(this);
        tvLogs.setTextColor(Color.parseColor("#A1A1AA"));
        tvLogs.setTextSize(11.5f);
        tvLogs.setTypeface(Typeface.MONOSPACE);
        tvLogs.setPadding(dp(12), dp(12), dp(12), dp(12));
        tvLogs.setMinHeight(dp(200));
        tvLogs.setBackground(makeCardBg("#0E1016", "#232630"));
        root.addView(tvLogs, lpMatchWrap(0, dp(6), 0, 0));

        setContentView(scroll);
    }

    @Override
    protected void onResume() {
        super.onResume();
        uiHandler.post(statusPoller);
    }

    @Override
    protected void onPause() {
        super.onPause();
        uiHandler.removeCallbacks(statusPoller);
    }

    private void toggleService() {
        if (HostTunnelService.isRunning()) {
            stopService(new Intent(this, HostTunnelService.class));
            refreshStatus();
            return;
        }
        String url = etRelayUrl.getText().toString().trim();
        String token = etToken.getText().toString().trim();
        if (url.isEmpty() || token.isEmpty()) {
            tvStatus.setText("请先填写 VPS 中继地址和 RELAY_TOKEN");
            tvStatus.setTextColor(Color.parseColor("#F87171"));
            return;
        }
        getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                .putString("relay_url", url)
                .putString("relay_token", token)
                .apply();

        Intent svc = new Intent(this, HostTunnelService.class);
        svc.putExtra("relay_url", url);
        svc.putExtra("relay_token", token);
        if (Build.VERSION.SDK_INT >= 26) {
            startForegroundService(svc);
        } else {
            startService(svc);
        }
        refreshStatus();
    }

    private void refreshStatus() {
        boolean running = HostTunnelService.isRunning();
        tvStatus.setText("状态：" + HostTunnelService.getStatusText());
        tvStatus.setTextColor(Color.parseColor(HostTunnelService.isConnected() ? "#4ADE80" : (running ? "#FBBF24" : "#989BA6")));
        btnToggle.setText(running ? "断开并停止服务" : "启动中继直连");
        tvLogs.setText(HostTunnelService.getRecentLogs());
    }

    private TextView makeLabel(String text) {
        TextView tv = new TextView(this);
        tv.setText(text);
        tv.setTextColor(Color.parseColor("#989BA6"));
        tv.setTextSize(12.5f);
        return tv;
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
        et.setBackground(makeCardBg("#0E1016", "#2A2D38"));
        if (password) {
            et.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        }
        return et;
    }

    private GradientDrawable makeCardBg(String fillHex, String strokeHex) {
        GradientDrawable gd = new GradientDrawable();
        gd.setColor(Color.parseColor(fillHex));
        gd.setCornerRadius(dp(12));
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
