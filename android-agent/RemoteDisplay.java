package site.cateacc.androidremote;

import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.content.res.Resources;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.Drawable;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.Image;
import android.media.ImageReader;
import android.os.Looper;
import android.util.Base64;
import android.view.Surface;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.lang.reflect.Method;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * RemoteDisplay — Clean-room Android Headless Agent (Apache-2.0).
 *
 * Commands (invoked on-device via ADB / Shizuku shell privilege):
 *   1) List all launchable apps with localized labels + 64x64 PNG icons (NDJSON):
 *      CLASSPATH=/data/local/tmp/android-remote-agent.dex app_process / site.cateacc.androidremote.RemoteDisplay apps
 *
 *   2) Create an isolated headless VirtualDisplay (runs apps while physical screen is locked):
 *      CLASSPATH=/data/local/tmp/android-remote-agent.dex app_process / site.cateacc.androidremote.RemoteDisplay display 720 1560 320
 */
public final class RemoteDisplay {

    private static final int DEFAULT_WIDTH = 720;
    private static final int DEFAULT_HEIGHT = 1560;
    private static final int DEFAULT_DPI = 320;
    private static final int ICON_SIZE = 64;

    public static void main(String[] args) {
        String cmd = (args.length > 0 && args[0] != null) ? args[0].trim().toLowerCase() : "display";
        Looper.prepareMainLooper();

        try {
            if ("apps".equals(cmd)) {
                dumpLaunchableApps();
                System.exit(0);
                return;
            }
            int offset = "display".equals(cmd) ? 1 : 0;
            int width = args.length > offset ? parsePositive(args[offset], DEFAULT_WIDTH) : DEFAULT_WIDTH;
            int height = args.length > offset + 1 ? parsePositive(args[offset + 1], DEFAULT_HEIGHT) : DEFAULT_HEIGHT;
            int dpi = args.length > offset + 2 ? parsePositive(args[offset + 2], DEFAULT_DPI) : DEFAULT_DPI;
            runVirtualDisplay(width, height, dpi);
        } catch (Throwable t) {
            System.err.println("ANDROID_REMOTE_AGENT_ERROR " + t.getClass().getName() + ": " + t.getMessage());
            t.printStackTrace(System.err);
            System.exit(1);
        }
    }

    private static void dumpLaunchableApps() throws Exception {
        Class<?> atCls = Class.forName("android.app.ActivityThread");
        Object at = atCls.getMethod("systemMain").invoke(null);
        Context ctx = (Context) atCls.getMethod("getSystemContext").invoke(at);
        PackageManager pm = ctx.getPackageManager();

        Intent launcherIntent = new Intent(Intent.ACTION_MAIN, null);
        launcherIntent.addCategory(Intent.CATEGORY_LAUNCHER);
        List<ResolveInfo> list = pm.queryIntentActivities(launcherIntent, 0);
        if (list == null) list = Collections.emptyList();

        Set<String> seen = new HashSet<>();
        StringBuilder sb = new StringBuilder(1024);
        int errLogged = 0;

        for (ResolveInfo ri : list) {
            if (ri == null || ri.activityInfo == null) continue;
            String pkg = ri.activityInfo.packageName;
            if (pkg == null || !seen.add(pkg)) continue;

            CharSequence rawLabel = null;
            try {
                rawLabel = ri.loadLabel(pm);
            } catch (Throwable ignored) {}
            String label = (rawLabel != null && rawLabel.length() > 0) ? rawLabel.toString() : pkg;

            String iconB64 = "";
            try {
                iconB64 = extractIconBase64(pm, ri);
            } catch (Throwable e) {
                if (errLogged < 3) {
                    errLogged++;
                    System.err.println("ICON_ERR " + pkg + ": " + e.getClass().getName() + ": " + e.getMessage());
                }
            }

            sb.setLength(0);
            sb.append("{\"packageName\":\"").append(jsonEsc(pkg))
              .append("\",\"label\":\"").append(jsonEsc(label))
              .append("\",\"icon\":\"").append(iconB64).append("\"}");
            System.out.println(sb.toString());
        }
        System.out.flush();
    }

    private static String extractIconBase64(PackageManager pm, ResolveInfo ri) throws Exception {
        ApplicationInfo ai = ri.activityInfo.applicationInfo;
        int iconRes = ri.getIconResource();
        if (iconRes == 0 && ai != null) iconRes = ai.icon;

        // Tier 1: Direct APK Resources (bypasses OEM launcher/theme hooks that fail in app_process)
        Drawable d = null;
        Resources res = null;
        if (ai != null && iconRes != 0) {
            try {
                res = pm.getResourcesForApplication(ai);
                d = res.getDrawableForDensity(iconRes, 320, null);
            } catch (Throwable ignored) {}
            if (d == null && res != null) {
                try {
                    d = res.getDrawable(iconRes, null);
                } catch (Throwable ignored) {}
            }
        }

        // Tier 2: Standard ResolveInfo.loadIcon fallback
        if (d == null) {
            try {
                d = ri.loadIcon(pm);
            } catch (Throwable ignored) {}
        }

        if (d != null) {
            if (d instanceof BitmapDrawable) {
                Bitmap src = ((BitmapDrawable) d).getBitmap();
                if (src != null) {
                    Bitmap scaled = Bitmap.createScaledBitmap(src, ICON_SIZE, ICON_SIZE, true);
                    String out = bitmapToPngBase64(scaled);
                    if (scaled != src) scaled.recycle();
                    return out;
                }
            }
            Bitmap bmp = Bitmap.createBitmap(ICON_SIZE, ICON_SIZE, Bitmap.Config.ARGB_8888);
            Canvas canvas = new Canvas(bmp);
            d.setBounds(0, 0, ICON_SIZE, ICON_SIZE);
            d.draw(canvas);
            String out = bitmapToPngBase64(bmp);
            bmp.recycle();
            return out;
        }

        // Tier 3: Raw resource stream (PNG / WebP) directly from APK
        if (res != null && iconRes != 0) {
            try (InputStream is = res.openRawResource(iconRes)) {
                Bitmap raw = BitmapFactory.decodeStream(is);
                if (raw != null) {
                    Bitmap scaled = Bitmap.createScaledBitmap(raw, ICON_SIZE, ICON_SIZE, true);
                    String out = bitmapToPngBase64(scaled);
                    if (scaled != raw) scaled.recycle();
                    raw.recycle();
                    return out;
                }
            } catch (Throwable ignored) {}
        }

        return "";
    }

    private static String bitmapToPngBase64(Bitmap bmp) {
        ByteArrayOutputStream baos = new ByteArrayOutputStream(2048);
        bmp.compress(Bitmap.CompressFormat.PNG, 90, baos);
        return Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP);
    }

    private static void runVirtualDisplay(int width, int height, int dpi) throws Exception {
        System.out.println("ANDROID_REMOTE_AGENT_BOOT width=" + width + " height=" + height + " dpi=" + dpi);
        ImageReader reader = ImageReader.newInstance(width, height, 0x1 /* RGBA_8888 */, 2);
        Surface surface = reader.getSurface();
        VirtualDisplay vd = createVirtualDisplayReflect("AndroidRemote-Headless", width, height, dpi, surface);
        int displayId = vd.getDisplay().getDisplayId();
        System.out.println("ANDROID_REMOTE_VIRTUAL_DISPLAY_READY displayId=" + displayId);
        System.out.flush();

        reader.setOnImageAvailableListener(r -> {
            Image img = r.acquireLatestImage();
            if (img != null) img.close();
        }, null);

        Looper.loop();
    }

    private static VirtualDisplay createVirtualDisplayReflect(
            String name, int width, int height, int dpi, Surface surface) throws Exception {
        Class<?> dmGlobalCls = Class.forName("android.hardware.display.DisplayManagerGlobal");
        Method getInstance = dmGlobalCls.getMethod("getInstance");
        Object dmGlobal = getInstance.invoke(null);

        int flags = DisplayManager.VIRTUAL_DISPLAY_FLAG_PUBLIC
                | DisplayManager.VIRTUAL_DISPLAY_FLAG_PRESENTATION
                | DisplayManager.VIRTUAL_DISPLAY_FLAG_OWN_CONTENT_ONLY;

        Class<?> builderCls = Class.forName("android.hardware.display.VirtualDisplayConfig$Builder");
        Object builder = builderCls.getConstructor(String.class, int.class, int.class, int.class)
                .newInstance(name, width, height, dpi);
        builderCls.getMethod("setFlags", int.class).invoke(builder, flags);
        builderCls.getMethod("setSurface", Surface.class).invoke(builder, surface);
        Object config = builderCls.getMethod("build").invoke(builder);

        for (Method m : dmGlobalCls.getMethods()) {
            if ("createVirtualDisplay".equals(m.getName())) {
                Class<?>[] p = m.getParameterTypes();
                if (p.length == 5) {
                    return (VirtualDisplay) m.invoke(dmGlobal, null, null, config, null, null);
                }
            }
        }
        throw new UnsupportedOperationException("No compatible DisplayManagerGlobal.createVirtualDisplay overload found");
    }

    private static String jsonEsc(String s) {
        if (s == null) return "";
        StringBuilder out = new StringBuilder(s.length() + 8);
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            if (c == '\\') out.append("\\\\");
            else if (c == '"') out.append("\\\"");
            else if (c == '\n') out.append("\\n");
            else if (c == '\r') out.append("\\r");
            else if (c == '\t') out.append("\\t");
            else if (c < 0x20) out.append(' ');
            else out.append(c);
        }
        return out.toString();
    }

    private static int parsePositive(String raw, int fallback) {
        try {
            int v = Integer.parseInt(raw);
            return v > 0 ? v : fallback;
        } catch (NumberFormatException e) {
            return fallback;
        }
    }
}
