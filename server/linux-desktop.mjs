// CatEacc/android-remote | https://github.com/CatEacc/android-remote | Channel: https://t.me/CatCryptoMaster
/**
 * Linux Desktop Remote Engine (Ubuntu / Debian / Arch / Fedora X11).
 * 60 FPS H.264 streaming via ffmpeg x11grab (NVENC / VAAPI / libx264) + xdotool + xclip/xsel.
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";

let screenWidth = 1920;
let screenHeight = 1080;
let cachedDisplay = "";
let cachedDistro = "Linux";
let cachedFfmpegBin = "";
let cachedEncoder = "";

function detectDistroName() {
  try {
    const raw = fs.readFileSync("/etc/os-release", "utf8");
    const m = raw.match(/^NAME="?([^"\n]+)"?/m) || raw.match(/^PRETTY_NAME="?([^"\n]+)"?/m);
    if (m && m[1]) {
      const n = m[1].trim();
      if (/ubuntu/i.test(n)) return "Ubuntu";
      if (/debian/i.test(n)) return "Debian";
      if (/fedora/i.test(n)) return "Fedora";
      if (/arch/i.test(n)) return "Arch Linux";
      return n.slice(0, 20);
    }
  } catch {}
  return "Linux";
}

function detectDisplay() {
  if (process.env.DISPLAY) return process.env.DISPLAY;
  if (cachedDisplay) return cachedDisplay;
  try {
    const entries = fs.readdirSync("/tmp/.X11-unix").filter((f) => /^X\d+$/.test(f)).sort();
    if (entries.length) {
      cachedDisplay = `:${entries[0].slice(1)}`;
      return cachedDisplay;
    }
  } catch {}
  return ":0";
}

function x11Env() {
  const disp = detectDisplay();
  const env = { ...process.env, DISPLAY: disp };
  if (!env.XAUTHORITY) {
    const candidate = `${os.homedir()}/.Xauthority`;
    if (fs.existsSync(candidate)) env.XAUTHORITY = candidate;
  }
  return env;
}

function hasBin(name) {
  const r = spawnSync("which", [name], { encoding: "utf8" });
  return r.status === 0 && Boolean(r.stdout && r.stdout.trim());
}

function detectScreenSize() {
  const env = x11Env();
  const p1 = spawnSync("xdpyinfo", [], { encoding: "utf8", env, timeout: 2500 });
  if (p1.status === 0 && p1.stdout) {
    const m = p1.stdout.match(/dimensions:\s+(\d+)x(\d+)/);
    if (m) {
      screenWidth = Number(m[1]) || 1920;
      screenHeight = Number(m[2]) || 1080;
      return;
    }
  }
  const p2 = spawnSync("xrandr", ["--current"], { encoding: "utf8", env, timeout: 2500 });
  if (p2.status === 0 && p2.stdout) {
    const m = p2.stdout.match(/current\s+(\d+)\s*x\s*(\d+)/);
    if (m) {
      screenWidth = Number(m[1]) || 1920;
      screenHeight = Number(m[2]) || 1080;
    }
  }
}

export function isLinuxDesktopSupported() {
  if (process.platform !== "linux") return false;
  if (process.env.DISPLAY) return true;
  try {
    return fs.readdirSync("/tmp/.X11-unix").some((f) => /^X\d+$/.test(f));
  } catch {
    return false;
  }
}

export function getLinuxDesktopDevice() {
  cachedDistro = detectDistroName();
  return {
    id: "linux-desktop",
    name: `${os.hostname()} (${cachedDistro} 桌面)`,
    transport: "linux-desktop",
    platform: "linux",
    osLabel: cachedDistro,
    state: "online",
    width: screenWidth,
    height: screenHeight,
    displayId: 0,
    mock: false,
    isDesktop: true,
    sessionType: process.env.XDG_SESSION_TYPE || "x11",
  };
}

export function findFfmpegBinary() {
  if (cachedFfmpegBin && fs.existsSync(cachedFfmpegBin)) return cachedFfmpegBin;
  const r = spawnSync("which", ["ffmpeg"], { encoding: "utf8" });
  if (r.status === 0 && r.stdout) {
    const bin = r.stdout.split(/\r?\n/)[0].trim();
    if (bin && fs.existsSync(bin)) {
      cachedFfmpegBin = bin;
      return bin;
    }
  }
  return "";
}

function detectBestEncoder(ffmpegBin) {
  if (cachedEncoder) return cachedEncoder;
  const candidates = ["h264_nvenc", "libx264"];
  for (const enc of candidates) {
    const test = spawnSync(
      ffmpegBin,
      ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=black:s=256x256:d=0.05", "-frames:v", "1", "-c:v", enc, "-f", "null", "-"],
      { timeout: 4000 }
    );
    if (test.status === 0) {
      cachedEncoder = enc;
      return enc;
    }
  }
  cachedEncoder = "libx264";
  return cachedEncoder;
}

export function spawnDesktopH264({ maxWidth = 1600, fps = 60, bitrate = 5_000_000 } = {}) {
  const bin = findFfmpegBinary();
  if (!bin) return null;
  detectScreenSize();
  const enc = detectBestEncoder(bin);
  const w = Math.max(640, Math.min(1920, Math.floor(maxWidth / 2) * 2));
  const rate = Math.max(15, Math.min(60, Number(fps) || 60));
  const brKbps = Math.round(Math.max(1_000_000, Math.min(16_000_000, bitrate)) / 1000);
  const br = `${brKbps}k`;
  const buf = `${Math.max(400, Math.round(brKbps / 3))}k`;
  const gop = String(Math.max(20, Math.round(rate / 2)));

  const encArgs =
    enc === "h264_nvenc"
      ? ["-c:v", "h264_nvenc", "-preset", "p1", "-tune", "ull", "-rc", "cbr", "-zerolatency", "1", "-b:v", br, "-maxrate", br, "-bufsize", buf, "-g", gop]
      : ["-c:v", "libx264", "-preset", "ultrafast", "-tune", "zerolatency", "-b:v", br, "-maxrate", br, "-bufsize", buf, "-g", gop];

  const disp = detectDisplay();
  const args = [
    "-hide_banner",
    "-loglevel", "error",
    "-fflags", "+nobuffer",
    "-flags", "+low_delay",
    "-f", "x11grab",
    "-draw_mouse", "1",
    "-video_size", `${screenWidth}x${screenHeight}`,
    "-framerate", String(rate),
    "-i", `${disp}.0+0,0`,
    "-vf", `scale='min(${w},iw)':-2,format=yuv420p`,
    "-fps_mode", "cfr",
    ...encArgs,
    "-bf", "0",
    "-flush_packets", "1",
    "-f", "h264",
    "pipe:1",
  ];
  const child = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"], env: x11Env() });
  return { child, encoder: enc };
}

export async function captureDesktopJpeg(maxWidth = 1280, quality = 62) {
  const bin = findFfmpegBinary();
  if (!bin) throw new Error("请先安装 ffmpeg (sudo apt install -y ffmpeg xdotool xclip)");
  const w = Math.max(480, Math.min(1920, Math.floor(maxWidth / 2) * 2));
  const qv = Math.max(2, Math.min(31, Math.round(31 - (Math.max(25, Math.min(90, quality)) - 25) * 0.42)));
  const disp = detectDisplay();
  return new Promise((resolve, reject) => {
    const child = spawn(
      bin,
      [
        "-hide_banner", "-loglevel", "error",
        "-f", "x11grab", "-draw_mouse", "1",
        "-video_size", `${screenWidth}x${screenHeight}`,
        "-i", `${disp}.0+0,0`,
        "-frames:v", "1",
        "-vf", `scale='min(${w},iw)':-2`,
        "-q:v", String(qv),
        "-f", "image2pipe", "-vcodec", "mjpeg", "pipe:1",
      ],
      { stdio: ["ignore", "pipe", "pipe"], env: x11Env() }
    );
    const chunks = [];
    let err = "";
    child.stdout.on("data", (c) => chunks.push(c));
    child.stderr.on("data", (c) => { err += c.toString("utf8"); });
    child.on("exit", (code) => {
      if (code === 0 && chunks.length) resolve(Buffer.concat(chunks));
      else reject(new Error(err.trim() || `x11grab failed (code ${code})`));
    });
  });
}

function runXdotool(args) {
  return new Promise((resolve, reject) => {
    const child = spawn("xdotool", args, { stdio: ["ignore", "ignore", "pipe"], env: x11Env() });
    let err = "";
    child.stderr.on("data", (c) => { err += c.toString("utf8"); });
    child.on("error", () => reject(new Error("未安装 xdotool，请运行: sudo apt install -y xdotool")));
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(err.trim() || `xdotool exit ${code}`));
    });
  });
}

export async function desktopMove(x, y) {
  await runXdotool(["mousemove", "--sync", String(Math.round(x)), String(Math.round(y))]);
}

export async function desktopClick(x, y, { right = false, dbl = false, middle = false } = {}) {
  const btn = middle ? "2" : right ? "3" : "1";
  const args = ["mousemove", "--sync", String(Math.round(x)), String(Math.round(y))];
  if (dbl && !right && !middle) {
    args.push("click", "--repeat", "2", "--delay", "45", btn);
  } else {
    args.push("click", btn);
  }
  await runXdotool(args);
}

export async function desktopDrag(x1, y1, x2, y2) {
  await runXdotool([
    "mousemove", "--sync", String(Math.round(x1)), String(Math.round(y1)),
    "mousedown", "1",
    "mousemove", "--sync", String(Math.round(x2)), String(Math.round(y2)),
    "mouseup", "1",
  ]);
}

export async function desktopScroll(x, y, delta) {
  const btn = Number(delta) >= 0 ? "4" : "5";
  const steps = Math.max(1, Math.min(6, Math.round(Math.abs(Number(delta) || 120) / 120) * 3));
  const args = [];
  if (x >= 0 && y >= 0) args.push("mousemove", "--sync", String(Math.round(x)), String(Math.round(y)));
  args.push("click", "--repeat", String(steps), "--delay", "12", btn);
  await runXdotool(args);
}

const X11_KEY_MAP = {
  CTRL: "Control_L", SHIFT: "Shift_L", ALT: "Alt_L", WIN: "Super_L", META: "Super_L", CMD: "Super_L",
  ESC: "Escape", TAB: "Tab", ENTER: "Return", BACKSPACE: "BackSpace", SPACE: "space",
  CAPS: "Caps_Lock", INS: "Insert", DEL: "Delete", HOME: "Home", END: "End", PGUP: "Prior", PGDN: "Next",
  LEFT: "Left", UP: "Up", RIGHT: "Right", DOWN: "Down",
  F1: "F1", F2: "F2", F3: "F3", F4: "F4", F5: "F5", F6: "F6",
  F7: "F7", F8: "F8", F9: "F9", F10: "F10", F11: "F11", F12: "F12",
  MINUS: "minus", EQUAL: "equal", LBRACKET: "bracketleft", RBRACKET: "bracketright",
  BACKSLASH: "backslash", SEMICOLON: "semicolon", QUOTE: "apostrophe",
  COMMA: "comma", PERIOD: "period", SLASH: "slash", GRAVE: "grave",
};

export async function desktopCombo(keys = []) {
  const mapped = [];
  for (const raw of keys) {
    const k = String(raw || "").trim().toUpperCase();
    if (!k) continue;
    if (X11_KEY_MAP[k]) mapped.push(X11_KEY_MAP[k]);
    else if (/^[A-Z0-9]$/.test(k)) mapped.push(k.toLowerCase());
  }
  if (!mapped.length) return;
  await runXdotool(["key", "--clearmodifiers", mapped.join("+")]);
}

export async function desktopKey(name) {
  const k = String(name || "ENTER").toUpperCase();
  if (k === "WIN_D") return desktopCombo(["CTRL", "ALT", "D"]);
  if (k === "WIN_TAB") return desktopCombo(["WIN"]);
  if (k === "ALT_TAB") return desktopCombo(["ALT", "TAB"]);
  if (k === "TASKMGR") return desktopCombo(["CTRL", "ALT", "T"]);
  if (k === "LOCK") return desktopPower("lock");
  return desktopCombo([k]);
}

export async function desktopClipboardSet(text) {
  const env = x11Env();
  const str = String(text || "");
  const tool = hasBin("xclip") ? ["xclip", ["-selection", "clipboard"]] : hasBin("xsel") ? ["xsel", ["--clipboard", "--input"]] : null;
  if (!tool) throw new Error("未安装 xclip/xsel，请运行: sudo apt install -y xclip");
  return new Promise((resolve, reject) => {
    const child = spawn(tool[0], tool[1], { stdio: ["pipe", "ignore", "ignore"], env });
    child.on("error", reject);
    child.on("exit", () => resolve());
    child.stdin.end(str);
  });
}

export async function desktopClipboardGet() {
  const env = x11Env();
  if (hasBin("xclip")) {
    const r = spawnSync("xclip", ["-selection", "clipboard", "-o"], { encoding: "utf8", env, timeout: 1500 });
    return r.status === 0 ? (r.stdout || "") : "";
  }
  if (hasBin("xsel")) {
    const r = spawnSync("xsel", ["--clipboard", "--output"], { encoding: "utf8", env, timeout: 1500 });
    return r.status === 0 ? (r.stdout || "") : "";
  }
  return "";
}

export async function desktopTypeText(text) {
  const str = String(text || "");
  if (!str) return;
  try {
    await desktopClipboardSet(str);
    await desktopCombo(["CTRL", "V"]);
  } catch {
    await runXdotool(["type", "--clearmodifiers", "--delay", "12", str]);
  }
}

export async function desktopSetMute(mute) {
  const val = mute ? "1" : "0";
  if (hasBin("pactl")) {
    spawnSync("pactl", ["set-sink-mute", "@DEFAULT_SINK@", val], { timeout: 2000 });
  } else if (hasBin("amixer")) {
    spawnSync("amixer", ["set", "Master", mute ? "mute" : "unmute"], { timeout: 2000 });
  }
}

export async function desktopPower(action) {
  const a = String(action || "").toLowerCase();
  if (a === "lock") {
    if (hasBin("loginctl")) spawn("loginctl", ["lock-session"], { stdio: "ignore" });
    else if (hasBin("xdg-screensaver")) spawn("xdg-screensaver", ["lock"], { stdio: "ignore", env: x11Env() });
  } else if (a === "restart") {
    spawn("systemctl", ["reboot"], { stdio: "ignore" });
  } else if (a === "shutdown") {
    spawn("systemctl", ["poweroff"], { stdio: "ignore" });
  }
}

export function warmupDesktopHelper() {
  if (!isLinuxDesktopSupported()) return;
  cachedDistro = detectDistroName();
  detectScreenSize();
}

export function shutdownDesktopHelper() {}
