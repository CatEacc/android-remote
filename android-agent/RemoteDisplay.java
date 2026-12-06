package site.cateacc.androidremote;

import android.content.AttributionSource;
import android.content.Context;
import android.content.ContextWrapper;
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
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaFormat;
import android.media.MediaRecorder;
import android.os.Build;
import android.os.IBinder;
import android.os.Looper;
import android.util.Base64;
import android.view.Surface;
import dalvik.system.PathClassLoader;

import java.io.ByteArrayOutputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.lang.reflect.Method;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * RemoteDisplay — Clean-room Android Headless Agent (Apache-2.0).
 *
 * Commands (invoked on-device via ADB / Shizuku shell privilege):
 *   1) apps:
 *      Lists all launchable apps with localized labels + 64x64 PNG icons (NDJSON on stdout).
 *
 *   2) display <width> <height> <dpi> <bitrate>:
 *      Creates an isolated headless VirtualDisplay attached to hardware MediaCodec H.264 encoder.
 *      Writes "displayId=<id> width=<w> height=<h>" to /data/local/tmp/android-remote-vd.txt
 *      and streams pure raw Annex-B H.264 bytes on stdout.
 *
 *   3) audio [sampleRate]:
 *      Streams pure 48kHz stereo 16-bit PCM system media audio on stdout via REMOTE_SUBMIX AudioRecord.
 */
public final class RemoteDisplay {

    private static final int DEFAULT_WIDTH = 540;
    private static final int DEFAULT_HEIGHT = 1200;
    private static final int DEFAULT_DPI = 240;
    private static final int DEFAULT_BITRATE = 4_000_000;
    private static final int ICON_SIZE = 64;
    private static final String VD_META_PATH = "/data/local/tmp/android-remote-vd.txt";

    public static void main(String[] args) {
        String cmd = (args.length > 0 && args[0] != null) ? args[0].trim().toLowerCase() : "display";
        Looper.prepareMainLooper();

        try {
            Context shellCtx = createShellContext();
            if ("apps".equals(cmd)) {
                dumpLaunchableApps(shellCtx);
                System.exit(0);
                return;
            }
            if ("audio".equals(cmd)) {
                int sampleRate = args.length > 1 ? parsePositive(args[1], 48000) : 48000;
                runAudioStream(shellCtx, sampleRate);
                System.exit(0);
                return;
            }
            if ("screen".equals(cmd)) {
                boolean on = args.length > 1 && "on".equalsIgnoreCase(args[1]);
                setPhysicalScreenPower(on);
                System.out.println("SCREEN_POWER=" + (on ? "ON" : "OFF"));
                System.exit(0);
                return;
            }
            int offset = "display".equals(cmd) ? 1 : 0;
            int width = args.length > offset ? parsePositive(args[offset], DEFAULT_WIDTH) : DEFAULT_WIDTH;
            int height = args.length > offset + 1 ? parsePositive(args[offset + 1], DEFAULT_HEIGHT) : DEFAULT_HEIGHT;
            int dpi = args.length > offset + 2 ? parsePositive(args[offset + 2], DEFAULT_DPI) : DEFAULT_DPI;
            int bitrate = args.length > offset + 3 ? parsePositive(args[offset + 3], DEFAULT_BITRATE) : DEFAULT_BITRATE;
            runVirtualDisplayH264(shellCtx, width, height, dpi, bitrate);
        } catch (Throwable t) {
            System.err.println("ANDROID_REMOTE_AGENT_ERROR " + t.getClass().getName() + ": " + t.getMessage());
            t.printStackTrace(System.err);
            System.exit(1);
        }
    }

    private static Context createShellContext() throws Exception {
        Class<?> atCls = Class.forName("android.app.ActivityThread");
        Object at = atCls.getMethod("systemMain").invoke(null);
        Context base = (Context) atCls.getMethod("getSystemContext").invoke(at);
        return new ContextWrapper(base) {
            @Override
            public String getPackageName() {
                return "com.android.shell";
            }

            @Override
            public String getOpPackageName() {
                return "com.android.shell";
            }

            @Override
            public Context getApplicationContext() {
                return this;
            }

            @Override
            public AttributionSource getAttributionSource() {
                if (Build.VERSION.SDK_INT >= 31) {
                    return new AttributionSource.Builder(android.os.Process.myUid())
                            .setPackageName("com.android.shell")
                            .build();
                }
                return super.getAttributionSource();
            }
        };
    }

    // ==================== 1. Real App Labels + PNG Icons ====================

    private static void dumpLaunchableApps(Context ctx) throws Exception {
        PackageManager pm = ctx.getPackageManager();
        Intent launcherIntent = new Intent(Intent.ACTION_MAIN, null);
        launcherIntent.addCategory(Intent.CATEGORY_LAUNCHER);
        List<ResolveInfo> list = pm.queryIntentActivities(launcherIntent, 0);
        if (list == null) list = Collections.emptyList();

        Set<String> seen = new HashSet<>();
        StringBuilder sb = new StringBuilder(1024);

        for (ResolveInfo ri : list) {
            if (ri == null || ri.activityInfo == null) continue;
            String pkg = ri.activityInfo.packageName;
            if (pkg == null || !seen.add(pkg)) continue;

            CharSequence rawLabel = null;
            try { rawLabel = ri.loadLabel(pm); } catch (Throwable ignored) {}
            String label = (rawLabel != null && rawLabel.length() > 0) ? rawLabel.toString() : pkg;

            String iconB64 = "";
            try { iconB64 = extractIconBase64(pm, ri); } catch (Throwable ignored) {}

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

        Drawable d = null;
        Resources res = null;
        if (ai != null && iconRes != 0) {
            try {
                res = pm.getResourcesForApplication(ai);
                d = res.getDrawableForDensity(iconRes, 320, null);
            } catch (Throwable ignored) {}
            if (d == null && res != null) {
                try { d = res.getDrawable(iconRes, null); } catch (Throwable ignored) {}
            }
        }
        if (d == null) {
            try { d = ri.loadIcon(pm); } catch (Throwable ignored) {}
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

    // ==================== 2. Headless VirtualDisplay + MediaCodec H.264 ====================

    private static void runVirtualDisplayH264(Context ctx, int width, int height, int dpi, int bitrate) throws Exception {
        int w = Math.max(240, (width / 16) * 16);
        int h = Math.max(400, (height / 16) * 16);

        MediaFormat format = MediaFormat.createVideoFormat(MediaFormat.MIMETYPE_VIDEO_AVC, w, h);
        format.setInteger(MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface);
        format.setInteger(MediaFormat.KEY_BIT_RATE, bitrate);
        format.setInteger(MediaFormat.KEY_FRAME_RATE, 30);
        format.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 2);
        format.setLong(MediaFormat.KEY_REPEAT_PREVIOUS_FRAME_AFTER, 100_000L);

        MediaCodec codec = MediaCodec.createEncoderByType(MediaFormat.MIMETYPE_VIDEO_AVC);
        codec.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
        Surface surface = codec.createInputSurface();

        VirtualDisplay vd = createVirtualDisplayReflect(ctx, "AndroidRemote-Virtual", w, h, dpi, surface);
        int displayId = vd.getDisplay().getDisplayId();
        try (FileOutputStream fos = new FileOutputStream(VD_META_PATH)) {
            String meta = "displayId=" + displayId + " width=" + w + " height=" + h + "\n";
            fos.write(meta.getBytes(StandardCharsets.UTF_8));
        } catch (Throwable ignored) {}

        codec.start();
        OutputStream out = System.out;
        MediaCodec.BufferInfo info = new MediaCodec.BufferInfo();
        byte[] copyBuf = new byte[256 * 1024];

        try {
            while (true) {
                int idx = codec.dequeueOutputBuffer(info, 50_000L);
                if (idx >= 0) {
                    if (info.size > 0) {
                        ByteBuffer bb = codec.getOutputBuffer(idx);
                        if (bb != null) {
                            bb.position(info.offset);
                            bb.limit(info.offset + info.size);
                            if (info.size > copyBuf.length) copyBuf = new byte[info.size];
                            bb.get(copyBuf, 0, info.size);
                            out.write(copyBuf, 0, info.size);
                            out.flush();
                        }
                    }
                    codec.releaseOutputBuffer(idx, false);
                    if ((info.flags & MediaCodec.BUFFER_FLAG_END_OF_STREAM) != 0) break;
                }
            }
        } finally {
            try { codec.stop(); } catch (Throwable ignored) {}
            try { codec.release(); } catch (Throwable ignored) {}
            try { vd.release(); } catch (Throwable ignored) {}
        }
    }

    private static VirtualDisplay createVirtualDisplayReflect(
            Context ctx, String name, int width, int height, int dpi, Surface surface) throws Exception {
        Class<?> dmGlobalCls = Class.forName("android.hardware.display.DisplayManagerGlobal");
        Method getInstance = dmGlobalCls.getMethod("getInstance");
        Object dmGlobal = getInstance.invoke(null);

        // Trusted + Always-Unlocked VirtualDisplay flags (Android 14/15+)
        int flags = DisplayManager.VIRTUAL_DISPLAY_FLAG_PUBLIC
                | DisplayManager.VIRTUAL_DISPLAY_FLAG_OWN_CONTENT_ONLY
                | (1 << 6)   // VIRTUAL_DISPLAY_FLAG_SUPPORTS_TOUCH
                | (1 << 7)   // VIRTUAL_DISPLAY_FLAG_ROTATES_WITH_CONTENT
                | (1 << 8)   // VIRTUAL_DISPLAY_FLAG_DESTROY_CONTENT_ON_REMOVAL
                | (1 << 9)   // VIRTUAL_DISPLAY_FLAG_SHOULD_SHOW_SYSTEM_DECORATIONS
                | (1 << 10)  // VIRTUAL_DISPLAY_FLAG_TRUSTED
                | (1 << 12); // VIRTUAL_DISPLAY_FLAG_ALWAYS_UNLOCKED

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
                    return (VirtualDisplay) m.invoke(dmGlobal, ctx, null, config, null, null);
                }
            }
        }
        throw new UnsupportedOperationException("No compatible DisplayManagerGlobal.createVirtualDisplay overload found");
    }

    // ==================== 3. Live System Audio Stream (48kHz Stereo PCM16) ====================

    private static void runAudioStream(Context ctx, int sampleRate) throws Exception {
        int channelMask = AudioFormat.CHANNEL_IN_STEREO;
        int encoding = AudioFormat.ENCODING_PCM_16BIT;
        int minBuf = AudioRecord.getMinBufferSize(sampleRate, channelMask, encoding);
        int bufSize = Math.max(minBuf * 2, 16384);

        AudioRecord.Builder builder = new AudioRecord.Builder()
                .setAudioSource(MediaRecorder.AudioSource.REMOTE_SUBMIX)
                .setAudioFormat(new AudioFormat.Builder()
                        .setEncoding(encoding)
                        .setSampleRate(sampleRate)
                        .setChannelMask(channelMask)
                        .build())
                .setBufferSizeInBytes(bufSize);

        if (Build.VERSION.SDK_INT >= 31) {
            builder.setContext(ctx);
        }

        AudioRecord recorder = builder.build();
        if (recorder.getState() != AudioRecord.STATE_INITIALIZED) {
            throw new IllegalStateException("AudioRecord REMOTE_SUBMIX failed to initialize");
        }

        byte[] chunk = new byte[3840]; // ~20ms at 48kHz stereo 16-bit
        OutputStream out = System.out;
        recorder.startRecording();
        try {
            while (true) {
                int n = recorder.read(chunk, 0, chunk.length);
                if (n > 0) {
                    out.write(chunk, 0, n);
                    out.flush();
                } else if (n < 0) {
                    break;
                }
            }
        } finally {
            try { recorder.stop(); } catch (Throwable ignored) {}
            try { recorder.release(); } catch (Throwable ignored) {}
        }
    }

    // ==================== 4. Physical Screen Power OFF/ON (No-Sleep, scrcpy -S style) ====================

    private static void setPhysicalScreenPower(boolean on) throws Exception {
        int mode = on ? 2 /* POWER_MODE_NORMAL */ : 0 /* POWER_MODE_OFF */;
        Class<?> scCls = Class.forName("android.view.SurfaceControl");
        Method setPower = scCls.getMethod("setDisplayPowerMode", IBinder.class, int.class);

        IBinder token = null;
        // Path A: SurfaceControl.getPhysicalDisplayIds() + getPhysicalDisplayToken(long)
        try {
            long[] ids = (long[]) scCls.getMethod("getPhysicalDisplayIds").invoke(null);
            if (ids != null && ids.length > 0) {
                token = (IBinder) scCls.getMethod("getPhysicalDisplayToken", long.class).invoke(null, ids[0]);
            }
        } catch (Throwable ignored) {}

        // Path B: SurfaceControl.getInternalDisplayToken()
        if (token == null) {
            try {
                token = (IBinder) scCls.getMethod("getInternalDisplayToken").invoke(null);
            } catch (Throwable ignored) {}
        }

        // Path C: Android 14/15/16 DisplayControl in /system/framework/services.jar + android_servers JNI
        if (token == null) {
            try {
                Class<?> clf = Class.forName("com.android.internal.os.ClassLoaderFactory");
                Method createCl = clf.getDeclaredMethod(
                        "createClassLoader",
                        String.class, String.class, String.class, ClassLoader.class, int.class, boolean.class, String.class);
                ClassLoader cl = (ClassLoader) createCl.invoke(
                        null, "/system/framework/services.jar", null, null, ClassLoader.getSystemClassLoader(), 0, true, null);
                Class<?> dcCls = cl.loadClass("com.android.server.display.DisplayControl");
                Method loadLib = Runtime.class.getDeclaredMethod("loadLibrary0", Class.class, String.class);
                loadLib.setAccessible(true);
                loadLib.invoke(Runtime.getRuntime(), dcCls, "android_servers");
                long[] ids = (long[]) dcCls.getMethod("getPhysicalDisplayIds").invoke(null);
                if (ids != null && ids.length > 0) {
                    token = (IBinder) dcCls.getMethod("getPhysicalDisplayToken", long.class).invoke(null, ids[0]);
                }
            } catch (Throwable t) {
                System.err.println("DC_ERR=" + t.getClass().getName() + ":" + t.getMessage());
            }
        }

        if (token == null) {
            throw new IllegalStateException("Unable to acquire physical display token for SurfaceControl");
        }
        setPower.invoke(null, token, mode);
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
