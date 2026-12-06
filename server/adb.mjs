// CatEacc/android-remote | https://github.com/CatEacc/android-remote | Channel: https://t.me/CatCryptoMaster
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, "..");

/**
 * Locate adb binary:
 * 1) ANDROID_REMOTE_ADB env var
 * 2) ./bin/adb.exe or ./bin/adb
 * 3) system PATH ("adb")
 */
export function resolveAdbBin() {
  if (process.env.ANDROID_REMOTE_ADB && fs.existsSync(process.env.ANDROID_REMOTE_ADB)) {
    return process.env.ANDROID_REMOTE_ADB;
  }
  const localWin = path.join(PROJECT_ROOT, "bin", "adb.exe");
  const localUnix = path.join(PROJECT_ROOT, "bin", "adb");
  if (fs.existsSync(localWin)) return localWin;
  if (fs.existsSync(localUnix)) return localUnix;
  return "adb";
}

function runAdb(args, { encoding = "utf8", timeout = 15000, maxBuffer = 24 * 1024 * 1024 } = {}) {
  const bin = resolveAdbBin();
  return new Promise((resolve, reject) => {
    execFile(bin, args, { encoding, timeout, maxBuffer }, (err, stdout, stderr) => {
      if (err) {
        const msg = (stderr && stderr.toString().trim()) || err.message || String(err);
        const e = new Error(msg);
        e.code = err.code;
        reject(e);
        return;
      }
      resolve(stdout);
    });
  });
}

export async function isAdbAvailable() {
  try {
    const out = await runAdb(["version"], { timeout: 4000 });
    return { ok: true, version: out.trim().split(/\r?\n/)[0] || "adb" };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

export async function listAdbDevices() {
  const out = await runAdb(["devices", "-l"], { timeout: 5000 });
  const devices = [];
  for (const rawLine of out.split(/\r?\n/).slice(1)) {
    const line = rawLine.trim();
    if (!line) continue;
    const parts = line.split(/\s+/);
    const id = parts[0];
    const state = parts[1] || "unknown";
    if (!id || state !== "device") continue;
    const modelMatch = line.match(/model:([^\s]+)/);
    const productMatch = line.match(/product:([^\s]+)/);
    const model = (modelMatch ? modelMatch[1] : productMatch ? productMatch[1] : id).replace(/_/g, " ");
    const size = await getDisplaySize(id).catch(() => ({ width: 1080, height: 2400 }));
    devices.push({
      id,
      name: model,
      transport: id.includes(":") || id.includes("._adb-tls-") ? "wireless-adb" : "usb-adb",
      state: "online",
      width: size.width,
      height: size.height,
      displayId: null,
      mock: false,
    });
  }
  // Deduplicate same model when both ip:port and mDNS _adb-tls-connect._tcp appear
  const ipModels = new Set(devices.filter((d) => !d.id.includes("._adb-tls-connect.")).map((d) => d.name));
  return devices.filter((d) => !(d.id.includes("._adb-tls-connect.") && ipModels.has(d.name)));
}

export async function getDisplaySize(deviceId) {
  const out = await runAdb(["-s", deviceId, "shell", "wm", "size"], { timeout: 4000 });
  const m = out.match(/Override size:\s*(\d+)x(\d+)/) || out.match(/Physical size:\s*(\d+)x(\d+)/);
  if (m) return { width: Number(m[1]), height: Number(m[2]) };
  return { width: 1080, height: 2400 };
}

export async function pairWirelessAdb(hostPort, code) {
  const out = await runAdb(["pair", hostPort, code], { timeout: 15000 });
  return out.trim();
}

export async function connectWirelessAdb(hostPort) {
  const out = await runAdb(["connect", hostPort], { timeout: 12000 });
  return out.trim();
}

export async function listMdnsServices() {
  const out = await runAdb(["mdns", "services"], { timeout: 5000 }).catch(() => "");
  const services = [];
  for (const rawLine of out.split(/\r?\n/).slice(1)) {
    const line = rawLine.trim();
    if (!line) continue;
    const parts = line.split(/\s+/);
    if (parts.length < 3) continue;
    const [instance, type, hostPort] = parts;
    const idx = hostPort.lastIndexOf(":");
    const ip = idx > 0 ? hostPort.slice(0, idx) : hostPort;
    const port = idx > 0 ? Number(hostPort.slice(idx + 1)) : 0;
    services.push({ instance, type, hostPort, ip, port });
  }
  return services;
}

export async function captureScreenshotPng(deviceId, displayId = null) {
  const args = ["-s", deviceId, "exec-out", "screencap", "-p"];
  if (displayId !== null && displayId !== undefined && displayId !== "") {
    args.push("-d", String(displayId));
  }
  return await runAdb(args, { encoding: "buffer", timeout: 12000 });
}

export async function sendTap(deviceId, x, y, displayId = null) {
  const args = ["-s", deviceId, "shell", "input"];
  if (displayId !== null && displayId !== undefined) args.push("-d", String(displayId));
  args.push("tap", String(Math.round(x)), String(Math.round(y)));
  await runAdb(args, { timeout: 6000 });
}

export async function sendSwipe(deviceId, x1, y1, x2, y2, durationMs = 260, displayId = null) {
  const args = ["-s", deviceId, "shell", "input"];
  if (displayId !== null && displayId !== undefined) args.push("-d", String(displayId));
  args.push(
    "swipe",
    String(Math.round(x1)),
    String(Math.round(y1)),
    String(Math.round(x2)),
    String(Math.round(y2)),
    String(Math.max(50, Math.round(durationMs))),
  );
  await runAdb(args, { timeout: 8000 });
}

export async function sendText(deviceId, text, displayId = null) {
  // Escape shell-special chars for `input text`
  const safe = String(text || "").replace(/ /g, "%s").replace(/([&|;<>()$`\\"'])/g, "\\$1");
  const args = ["-s", deviceId, "shell", "input"];
  if (displayId !== null && displayId !== undefined) args.push("-d", String(displayId));
  args.push("text", safe);
  await runAdb(args, { timeout: 8000 });
}

const KEY_MAP = {
  HOME: "KEYCODE_HOME",
  BACK: "KEYCODE_BACK",
  ENTER: "KEYCODE_ENTER",
  APP_SWITCH: "KEYCODE_APP_SWITCH",
  RECENTS: "KEYCODE_APP_SWITCH",
  POWER: "KEYCODE_POWER",
  WAKEUP: "KEYCODE_WAKEUP",
  SLEEP: "KEYCODE_SLEEP",
  VOLUME_UP: "KEYCODE_VOLUME_UP",
  VOLUME_DOWN: "KEYCODE_VOLUME_DOWN",
  DEL: "KEYCODE_DEL",
};

export async function sendKey(deviceId, key, displayId = null) {
  const code = KEY_MAP[String(key || "").toUpperCase()] || String(key);
  const args = ["-s", deviceId, "shell", "input"];
  if (displayId !== null && displayId !== undefined) args.push("-d", String(displayId));
  args.push("keyevent", code);
  await runAdb(args, { timeout: 6000 });
}

const agentPushedDevices = new Set();
const richAppsCache = new Map();

export function resolveAgentDex() {
  const localDex = path.join(PROJECT_ROOT, "bin", "android-remote-agent.dex");
  return fs.existsSync(localDex) ? localDex : null;
}

export async function ensureAgentDex(deviceId) {
  const dex = resolveAgentDex();
  if (!dex) return false;
  if (!agentPushedDevices.has(deviceId)) {
    await runAdb(["-s", deviceId, "push", dex, "/data/local/tmp/android-remote-agent.dex"], { timeout: 10000 });
    agentPushedDevices.add(deviceId);
  }
  return true;
}

export async function setPhysicalScreenPower(deviceId, on) {
  const ok = await ensureAgentDex(deviceId).catch(() => false);
  if (!ok) throw new Error("android-remote-agent.dex not found");
  const mode = on ? "on" : "off";
  const out = await runAdb(
    [
      "-s", deviceId, "shell",
      "CLASSPATH=/data/local/tmp/android-remote-agent.dex",
      "app_process", "/", "site.cateacc.androidremote.RemoteDisplay", "screen", mode,
    ],
    { timeout: 6000 },
  );
  if (on) {
    // Force DisplayPowerController to re-engage OLED backlight without locking the phone
    await sendKey(deviceId, "WAKEUP").catch(() => {});
    await sendKey(deviceId, "KEYCODE_BRIGHTNESS_UP").catch(() => {});
    await sendKey(deviceId, "KEYCODE_BRIGHTNESS_DOWN").catch(() => {});
  }
  return out.trim();
}

export async function dumpUiTree(deviceId) {
  await runAdb(["-s", deviceId, "shell", "uiautomator", "dump", "/data/local/tmp/ui.xml"], { timeout: 10000 });
  const xml = await runAdb(["-s", deviceId, "shell", "cat", "/data/local/tmp/ui.xml"], {
    timeout: 8000,
    maxBuffer: 16 * 1024 * 1024,
  });
  const nodes = [];
  const nodeRe = /<node\s+([^>]+?)\/?>/g;
  const attr = (s, name) => {
    const m = s.match(new RegExp(`${name}="([^"]*)"`));
    return m ? m[1] : "";
  };
  let m;
  while ((m = nodeRe.exec(xml)) !== null) {
    const raw = m[1];
    const text = attr(raw, "text").trim();
    const desc = attr(raw, "content-desc").trim();
    const resId = attr(raw, "resource-id").trim();
    const clickable = attr(raw, "clickable") === "true";
    const bounds = attr(raw, "bounds");
    if (!text && !desc && !clickable) continue;
    const bm = bounds.match(/\[(\d+),(\d+)\]\[(\d+),(\d+)\]/);
    if (!bm) continue;
    const x1 = Number(bm[1]);
    const y1 = Number(bm[2]);
    const x2 = Number(bm[3]);
    const y2 = Number(bm[4]);
    if (x2 <= x1 || y2 <= y1) continue;
    nodes.push({
      text,
      desc,
      id: resId ? resId.split("/").pop() : "",
      clickable,
      cx: Math.round((x1 + x2) / 2),
      cy: Math.round((y1 + y2) / 2),
      bounds,
    });
  }
  return nodes;
}

export async function getLogcat(deviceId, { lines = 80, filter = "" } = {}) {
  const n = Math.max(10, Math.min(500, Number(lines) || 80));
  const raw = await runAdb(["-s", deviceId, "logcat", "-d", "-t", String(n)], {
    timeout: 8000,
    maxBuffer: 8 * 1024 * 1024,
  });
  if (!filter) return raw.trim();
  const q = String(filter).toLowerCase();
  return raw
    .split(/\r?\n/)
    .filter((l) => l.toLowerCase().includes(q))
    .join("\n")
    .trim();
}

export async function readVirtualDisplayMeta(deviceId) {
  const out = await runAdb(["-s", deviceId, "shell", "cat", "/data/local/tmp/android-remote-vd.txt"], { timeout: 3000 }).catch(() => "");
  const m = out.match(/displayId=(\d+)\s+width=(\d+)\s+height=(\d+)/);
  if (!m) return null;
  return { displayId: Number(m[1]), width: Number(m[2]), height: Number(m[3]) };
}

export async function listRichApps(deviceId, { forceRefresh = false } = {}) {
  if (!forceRefresh && richAppsCache.has(deviceId)) {
    return richAppsCache.get(deviceId);
  }
  const hasAgent = await ensureAgentDex(deviceId).catch(() => false);
  if (hasAgent) {
    try {
      const out = await runAdb(
        [
          "-s", deviceId, "shell",
          "CLASSPATH=/data/local/tmp/android-remote-agent.dex",
          "app_process", "/", "site.cateacc.androidremote.RemoteDisplay", "apps",
        ],
        { timeout: 25000, maxBuffer: 48 * 1024 * 1024 },
      );
      const apps = [];
      for (const line of out.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed.startsWith("{")) continue;
        try {
          const obj = JSON.parse(trimmed);
          if (obj.packageName) {
            apps.push({
              packageName: obj.packageName,
              label: obj.label || obj.packageName,
              icon: obj.icon || "",
            });
          }
        } catch {}
      }
      if (apps.length > 0) {
        apps.sort((a, b) => a.label.localeCompare(b.label, "zh-Hans-CN"));
        richAppsCache.set(deviceId, apps);
        return apps;
      }
    } catch {}
  }

  // Fallback to pure ADB package list
  const pkgs = await listInstalledApps(deviceId);
  return pkgs.map((packageName) => ({ packageName, label: "", icon: "" }));
}

export async function listInstalledApps(deviceId) {
  const out = await runAdb(["-s", deviceId, "shell", "pm", "list", "packages", "-3", "--user", "0"], { timeout: 8000 });
  return out
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.startsWith("package:"))
    .map((l) => l.slice("package:".length).trim())
    .filter(Boolean)
    .sort();
}

export async function launchApp(deviceId, pkg, displayId = null) {
  if (displayId !== null && displayId !== undefined) {
    // Resolve exact launcher component so `am start --display <id> -n <comp>` works reliably on Android 14/15+
    const resolved = await runAdb(
      ["-s", deviceId, "shell", "cmd", "package", "resolve-activity", "--brief", "-c", "android.intent.category.LAUNCHER", pkg],
      { timeout: 5000 },
    ).catch(() => "");
    const comp = resolved
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.includes("/"))
      .pop();
    if (comp) {
      await runAdb(["-s", deviceId, "shell", "am", "start", "--display", String(displayId), "-n", comp], { timeout: 8000 });
      return;
    }
    await runAdb(
      ["-s", deviceId, "shell", "am", "start", "--display", String(displayId), "-p", pkg, "-a", "android.intent.action.MAIN", "-c", "android.intent.category.LAUNCHER"],
      { timeout: 8000 },
    );
    return;
  }
  await runAdb(["-s", deviceId, "shell", "monkey", "-p", pkg, "-c", "android.intent.category.LAUNCHER", "1"], { timeout: 8000 });
}
