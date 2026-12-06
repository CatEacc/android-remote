package site.cateacc.androidremote.host;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.Drawable;
import android.os.Build;
import android.os.IBinder;
import android.util.Base64;
import android.util.DisplayMetrics;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Socket;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.text.SimpleDateFormat;
import java.util.ArrayDeque;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import javax.net.ssl.SSLSocketFactory;

/**
 * HostTunnelService — Foreground RFC 6455 WebSocket client that connects directly
 * from the Android phone to your self-hosted relay/relay-server.mjs (zero home PC needed).
 */
public final class HostTunnelService extends Service {

    private static final String CHANNEL_ID = "ar_host_channel";
    private static volatile boolean running = false;
    private static volatile boolean connected = false;
    private static volatile String statusText = "未连接";
    private static final ArrayDeque<String> logs = new ArrayDeque<>();

    private Thread workerThread;
    private volatile Socket currentSocket;
    private final ExecutorService reqPool = Executors.newCachedThreadPool();

    public static boolean isRunning() { return running; }
    public static boolean isConnected() { return connected; }
    public static String getStatusText() { return statusText; }

    public static synchronized String getRecentLogs() {
        StringBuilder sb = new StringBuilder();
        for (String line : logs) sb.append(line).append('\n');
        return sb.length() > 0 ? sb.toString() : "暂无日志";
    }

    private static synchronized void appendLog(String msg) {
        String ts = new SimpleDateFormat("HH:mm:ss", Locale.US).format(new Date());
        logs.addLast("[" + ts + "] " + msg);
        while (logs.size() > 30) logs.removeFirst();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String relayUrl = intent != null ? intent.getStringExtra("relay_url") : "";
        String token = intent != null ? intent.getStringExtra("relay_token") : "";
        startForegroundCompat();
        running = true;
        connected = false;
        statusText = "正在连接中继...";
        appendLog("启动直连服务 -> " + relayUrl);

        workerThread = new Thread(() -> connectLoop(relayUrl, token), "ar-host-ws");
        workerThread.start();
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        running = false;
        connected = false;
        statusText = "已停止";
        closeQuietly(currentSocket);
        if (workerThread != null) workerThread.interrupt();
        reqPool.shutdownNow();
        appendLog("服务已停止");
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void startForegroundCompat() {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "Android Remote Host", NotificationManager.IMPORTANCE_LOW);
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) nm.createNotificationChannel(ch);
            Notification n = new Notification.Builder(this, CHANNEL_ID)
                    .setContentTitle("Android Remote 被控端运行中")
                    .setContentText("已保持加密中继后台通道")
                    .setSmallIcon(android.R.drawable.stat_sys_data_bluetooth)
                    .build();
            startForeground(101, n);
        }
    }

    private void connectLoop(String wsUrl, String token) {
        while (running) {
            try {
                runSingleSession(wsUrl, token);
            } catch (Throwable t) {
                connected = false;
                statusText = "连接中断，3秒后重连";
                appendLog("连接异常: " + t.getMessage());
            }
            if (!running) break;
            try { Thread.sleep(3000); } catch (InterruptedException ignored) { break; }
        }
    }

    private void runSingleSession(String wsUrl, String token) throws Exception {
        URI uri = new URI(wsUrl);
        boolean tls = "wss".equalsIgnoreCase(uri.getScheme()) || "https".equalsIgnoreCase(uri.getScheme());
        String host = uri.getHost();
        int port = uri.getPort() > 0 ? uri.getPort() : (tls ? 443 : 80);
        String path = (uri.getRawPath() == null || uri.getRawPath().isEmpty()) ? "/_tunnel" : uri.getRawPath();
        if (uri.getRawQuery() != null) path += "?" + uri.getRawQuery();

        Socket sock = tls
                ? SSLSocketFactory.getDefault().createSocket(host, port)
                : new Socket(host, port);
        currentSocket = sock;
        sock.setTcpNoDelay(true);

        OutputStream rawOut = sock.getOutputStream();
        BufferedInputStream rawIn = new BufferedInputStream(sock.getInputStream());

        byte[] keyBytes = new byte[16];
        new SecureRandom().nextBytes(keyBytes);
        String wsKey = Base64.encodeToString(keyBytes, Base64.NO_WRAP);

        String req = "GET " + path + " HTTP/1.1\r\n"
                + "Host: " + host + ":" + port + "\r\n"
                + "Upgrade: websocket\r\n"
                + "Connection: Upgrade\r\n"
                + "Sec-WebSocket-Version: 13\r\n"
                + "Sec-WebSocket-Key: " + wsKey + "\r\n"
                + "Authorization: Bearer " + token + "\r\n\r\n";
        rawOut.write(req.getBytes(StandardCharsets.UTF_8));
        rawOut.flush();

        String statusLine = readLine(rawIn);
        if (statusLine == null || !statusLine.contains("101")) {
            throw new IOException("Handshake rejected: " + statusLine);
        }
        String hdr;
        while ((hdr = readLine(rawIn)) != null && !hdr.isEmpty()) { /* consume headers */ }

        connected = true;
        statusText = "已连接 VPS 中继 (" + host + ")";
        appendLog("中继隧道建立成功");

        final Object writeLock = new Object();

        while (running && !sock.isClosed()) {
            int b0 = rawIn.read();
            if (b0 < 0) break;
            int b1 = rawIn.read();
            if (b1 < 0) break;

            int opcode = b0 & 0x0f;
            boolean masked = (b1 & 0x80) != 0;
            long len = b1 & 0x7f;
            if (len == 126) {
                len = ((rawIn.read() & 0xff) << 8) | (rawIn.read() & 0xff);
            } else if (len == 127) {
                len = 0;
                for (int i = 0; i < 8; i++) len = (len << 8) | (rawIn.read() & 0xff);
            }
            byte[] mask = masked ? readExact(rawIn, 4) : null;
            byte[] payload = readExact(rawIn, (int) len);
            if (masked && mask != null) {
                for (int i = 0; i < payload.length; i++) payload[i] ^= mask[i & 3];
            }

            if (opcode == 0x8) {
                break;
            } else if (opcode == 0x9) {
                sendWsFrame(rawOut, writeLock, 0xA, payload); // Pong
            } else if (opcode == 0x1) {
                String text = new String(payload, StandardCharsets.UTF_8);
                reqPool.submit(() -> handleTunnelMessage(rawOut, writeLock, text));
            }
        }
    }

    private void handleTunnelMessage(OutputStream out, Object lock, String jsonText) {
        String reqId = "";
        try {
            JSONObject msg = new JSONObject(jsonText);
            if (!"req".equals(msg.optString("type"))) return;
            reqId = msg.getString("reqId");
            String method = msg.optString("method", "GET");
            String fullPath = msg.optString("path", "/");
            String path = fullPath.contains("?") ? fullPath.substring(0, fullPath.indexOf('?')) : fullPath;
            String bodyB64 = msg.optString("bodyB64", "");
            String bodyStr = bodyB64.isEmpty() ? "{}" : new String(Base64.decode(bodyB64, Base64.DEFAULT), StandardCharsets.UTF_8);

            if ("GET".equals(method) && ("/".equals(path) || "/index.html".equals(path))) {
                byte[] html = readAsset("index.html");
                sendHttpResponse(out, lock, reqId, 200, "text/html; charset=utf-8", html);
                return;
            }
            if ("GET".equals(method) && "/api/health".equals(path)) {
                JSONObject res = new JSONObject();
                res.put("ok", true);
                res.put("name", "android-remote");
                res.put("version", "1.0.0");
                res.put("mode", "android-host-apk");
                res.put("adb", new JSONObject().put("ok", true).put("version", "On-Device Host"));
                res.put("deviceCount", 1);
                sendHttpResponse(out, lock, reqId, 200, "application/json; charset=utf-8", res.toString().getBytes(StandardCharsets.UTF_8));
                return;
            }
            if ("GET".equals(method) && "/api/devices".equals(path)) {
                DisplayMetrics dm = getResources().getDisplayMetrics();
                JSONObject dev = new JSONObject();
                dev.put("id", "local-device");
                dev.put("name", Build.MODEL != null ? Build.MODEL : "Android");
                dev.put("transport", "host-apk");
                dev.put("state", "online");
                dev.put("width", dm.widthPixels);
                dev.put("height", dm.heightPixels);
                dev.put("mock", false);
                JSONObject res = new JSONObject().put("ok", true).put("devices", new JSONArray().put(dev));
                sendHttpResponse(out, lock, reqId, 200, "application/json; charset=utf-8", res.toString().getBytes(StandardCharsets.UTF_8));
                return;
            }
            if ("GET".equals(method) && path.endsWith("/apps")) {
                JSONArray apps = loadLocalApps();
                JSONObject res = new JSONObject().put("ok", true).put("apps", apps);
                sendHttpResponse(out, lock, reqId, 200, "application/json; charset=utf-8", res.toString().getBytes(StandardCharsets.UTF_8));
                return;
            }
            if ("POST".equals(method) && path.endsWith("/launch")) {
                String pkg = new JSONObject(bodyStr).optString("packageName", "");
                if (!pkg.isEmpty()) {
                    Intent launch = getPackageManager().getLaunchIntentForPackage(pkg);
                    if (launch != null) {
                        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(launch);
                    }
                }
                sendHttpResponse(out, lock, reqId, 200, "application/json", "{\"ok\":true}".getBytes(StandardCharsets.UTF_8));
                return;
            }
            if ("GET".equals(method) && path.endsWith("/frame")) {
                byte[] png = runShellBinary("screencap -p");
                if (png.length > 0) {
                    sendHttpResponse(out, lock, reqId, 200, "image/png", png);
                } else {
                    sendHttpResponse(out, lock, reqId, 503, "application/json", "{\"ok\":false,\"error\":\"screencap requires shell/Shizuku privilege\"}".getBytes(StandardCharsets.UTF_8));
                }
                return;
            }
            if ("POST".equals(method) && path.endsWith("/tap")) {
                JSONObject b = new JSONObject(bodyStr);
                runShellBinary("input tap " + Math.round(b.optDouble("x")) + " " + Math.round(b.optDouble("y")));
                sendHttpResponse(out, lock, reqId, 200, "application/json", "{\"ok\":true}".getBytes(StandardCharsets.UTF_8));
                return;
            }
            if ("POST".equals(method) && path.endsWith("/swipe")) {
                JSONObject b = new JSONObject(bodyStr);
                runShellBinary("input swipe " + Math.round(b.optDouble("x1")) + " " + Math.round(b.optDouble("y1")) + " "
                        + Math.round(b.optDouble("x2")) + " " + Math.round(b.optDouble("y2")) + " " + b.optInt("durationMs", 240));
                sendHttpResponse(out, lock, reqId, 200, "application/json", "{\"ok\":true}".getBytes(StandardCharsets.UTF_8));
                return;
            }
            if ("POST".equals(method) && path.endsWith("/key")) {
                String key = new JSONObject(bodyStr).optString("key", "HOME");
                runShellBinary("input keyevent " + key);
                sendHttpResponse(out, lock, reqId, 200, "application/json", "{\"ok\":true}".getBytes(StandardCharsets.UTF_8));
                return;
            }

            sendHttpResponse(out, lock, reqId, 404, "application/json", "{\"ok\":false,\"error\":\"Not Found\"}".getBytes(StandardCharsets.UTF_8));
        } catch (Throwable t) {
            if (!reqId.isEmpty()) {
                try {
                    JSONObject err = new JSONObject().put("type", "res-err").put("reqId", reqId).put("error", String.valueOf(t.getMessage()));
                    sendWsFrame(out, lock, 0x1, err.toString().getBytes(StandardCharsets.UTF_8));
                } catch (Throwable ignored) {}
            }
        }
    }

    private JSONArray loadLocalApps() {
        JSONArray arr = new JSONArray();
        PackageManager pm = getPackageManager();
        Intent main = new Intent(Intent.ACTION_MAIN, null);
        main.addCategory(Intent.CATEGORY_LAUNCHER);
        List<ResolveInfo> list = pm.queryIntentActivities(main, 0);
        Set<String> seen = new HashSet<>();
        for (ResolveInfo ri : list) {
            if (ri == null || ri.activityInfo == null) continue;
            String pkg = ri.activityInfo.packageName;
            if (pkg == null || !seen.add(pkg)) continue;
            try {
                String label = String.valueOf(ri.loadLabel(pm));
                String iconB64 = "";
                try {
                    Drawable d = ri.loadIcon(pm);
                    Bitmap bmp = Bitmap.createBitmap(64, 64, Bitmap.Config.ARGB_8888);
                    Canvas c = new Canvas(bmp);
                    d.setBounds(0, 0, 64, 64);
                    d.draw(c);
                    ByteArrayOutputStream baos = new ByteArrayOutputStream();
                    bmp.compress(Bitmap.CompressFormat.PNG, 90, baos);
                    bmp.recycle();
                    iconB64 = Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
                } catch (Throwable ignored) {}
                arr.put(new JSONObject().put("packageName", pkg).put("label", label).put("icon", iconB64));
            } catch (Throwable ignored) {}
        }
        return arr;
    }

    private byte[] runShellBinary(String cmd) {
        try {
            Process p = Runtime.getRuntime().exec(new String[]{"sh", "-c", cmd});
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            InputStream is = p.getInputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = is.read(buf)) > 0) baos.write(buf, 0, n);
            p.waitFor();
            return baos.toByteArray();
        } catch (Throwable t) {
            return new byte[0];
        }
    }

    private byte[] readAsset(String name) throws IOException {
        try (InputStream is = getAssets().open(name)) {
            ByteArrayOutputStream baos = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = is.read(buf)) > 0) baos.write(buf, 0, n);
            return baos.toByteArray();
        }
    }

    private void sendHttpResponse(OutputStream out, Object lock, String reqId, int status, String contentType, byte[] body) throws Exception {
        JSONObject head = new JSONObject();
        head.put("type", "res-head");
        head.put("reqId", reqId);
        head.put("status", status);
        head.put("headers", new JSONObject().put("content-type", contentType).put("cache-control", "no-store"));
        sendWsFrame(out, lock, 0x1, head.toString().getBytes(StandardCharsets.UTF_8));

        if (body != null && body.length > 0) {
            byte[] idBytes = reqId.getBytes(StandardCharsets.US_ASCII);
            int chunkSize = 32768;
            for (int off = 0; off < body.length; off += chunkSize) {
                int len = Math.min(chunkSize, body.length - off);
                byte[] pkt = new byte[12 + len];
                System.arraycopy(idBytes, 0, pkt, 0, Math.min(12, idBytes.length));
                System.arraycopy(body, off, pkt, 12, len);
                sendWsFrame(out, lock, 0x2, pkt);
            }
        }
        JSONObject end = new JSONObject().put("type", "res-end").put("reqId", reqId);
        sendWsFrame(out, lock, 0x1, end.toString().getBytes(StandardCharsets.UTF_8));
    }

    private void sendWsFrame(OutputStream out, Object lock, int opcode, byte[] payload) throws IOException {
        int len = payload.length;
        byte[] mask = new byte[4];
        new SecureRandom().nextBytes(mask);
        ByteArrayOutputStream baos = new ByteArrayOutputStream(len + 14);
        baos.write(0x80 | (opcode & 0x0f));
        if (len < 126) {
            baos.write(0x80 | len);
        } else if (len < 65536) {
            baos.write(0x80 | 126);
            baos.write((len >> 8) & 0xff);
            baos.write(len & 0xff);
        } else {
            baos.write(0x80 | 127);
            for (int i = 7; i >= 0; i--) baos.write((int) (((long) len >> (i * 8)) & 0xff));
        }
        baos.write(mask);
        for (int i = 0; i < len; i++) baos.write(payload[i] ^ mask[i & 3]);
        synchronized (lock) {
            out.write(baos.toByteArray());
            out.flush();
        }
    }

    private static String readLine(InputStream in) throws IOException {
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        int prev = -1, cur;
        while ((cur = in.read()) != -1) {
            if (prev == '\r' && cur == '\n') {
                byte[] b = baos.toByteArray();
                return new String(b, 0, Math.max(0, b.length - 1), StandardCharsets.UTF_8);
            }
            baos.write(cur);
            prev = cur;
        }
        return baos.size() > 0 ? baos.toString("UTF-8") : null;
    }

    private static byte[] readExact(InputStream in, int n) throws IOException {
        byte[] out = new byte[n];
        int off = 0;
        while (off < n) {
            int r = in.read(out, off, n - off);
            if (r < 0) throw new IOException("Unexpected EOF");
            off += r;
        }
        return out;
    }

    private static void closeQuietly(Socket s) {
        if (s != null) {
            try { s.close(); } catch (Throwable ignored) {}
        }
    }
}
