// CatEacc/android-remote | https://github.com/CatEacc/android-remote | Channel: https://t.me/CatCryptoMaster
/**
 * macOS Desktop Remote Engine (Apple Silicon & Intel).
 * 60 FPS H.264 streaming via ffmpeg avfoundation (VideoToolbox hardware accel / libx264)
 * + Zero-dependency native CoreGraphics CGEvent mouse/keyboard injection via JXA (osascript) + pbcopy/pbpaste.
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

let screenWidth = 1440;
let screenHeight = 900;
let cachedFfmpegBin = "";
let cachedEncoder = "";
let cachedScreenIdx = null;

export function isMacDesktopSupported() {
  return process.platform === "darwin";
}

function detectScreenSize() {
  const jxa = `ObjC.import('AppKit'); var f = $.NSScreen.mainScreen.frame; Math.round(f.size.width) + 'x' + Math.round(f.size.height);`;
  const r = spawnSync("osascript", ["-l", "JavaScript", "-e", jxa], { encoding: "utf8", timeout: 3000 });
  if (r.status === 0 && r.stdout) {
    const m = r.stdout.trim().match(/(\d+)x(\d+)/);
    if (m) {
      screenWidth = Number(m[1]) || 1440;
      screenHeight = Number(m[2]) || 900;
    }
  }
}

export function getMacDesktopDevice() {
  return {
    id: "mac-desktop",
    name: `${os.hostname()} (macOS 电脑)`,
    transport: "mac-desktop",
    platform: "darwin",
    osLabel: "macOS",
    state: "online",
    width: screenWidth,
    height: screenHeight,
    displayId: 0,
    mock: false,
    isDesktop: true,
  };
}

export function findFfmpegBinary() {
  if (cachedFfmpegBin && fs.existsSync(cachedFfmpegBin)) return cachedFfmpegBin;
  const candidates = ["/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg"];
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      cachedFfmpegBin = c;
      return c;
    }
  }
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

function detectAvfoundationScreenIndex(ffmpegBin) {
  if (cachedScreenIdx !== null) return cachedScreenIdx;
  const r = spawnSync(ffmpegBin, ["-hide_banner", "-f", "avfoundation", "-list_devices", "true", "-i", ""], {
    encoding: "utf8",
    timeout: 4000,
  });
  const out = `${r.stdout || ""}\n${r.stderr || ""}`;
  const m = out.match(/\[(\d+)\]\s+Capture screen 0/i);
  cachedScreenIdx = m ? m[1] : "1";
  return cachedScreenIdx;
}

function detectBestEncoder(ffmpegBin) {
  if (cachedEncoder) return cachedEncoder;
  const candidates = ["h264_videotoolbox", "libx264"];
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
  const screenIdx = detectAvfoundationScreenIndex(bin);
  const enc = detectBestEncoder(bin);
  const w = Math.max(640, Math.min(1920, Math.floor(maxWidth / 2) * 2));
  const rate = Math.max(15, Math.min(60, Number(fps) || 60));
  const brKbps = Math.round(Math.max(1_000_000, Math.min(16_000_000, bitrate)) / 1000);
  const br = `${brKbps}k`;
  const buf = `${Math.max(400, Math.round(brKbps / 3))}k`;
  const gop = String(Math.max(20, Math.round(rate / 2)));

  const encArgs =
    enc === "h264_videotoolbox"
      ? ["-c:v", "h264_videotoolbox", "-realtime", "1", "-allow_sw", "1", "-b:v", br, "-maxrate", br, "-g", gop]
      : ["-c:v", "libx264", "-preset", "ultrafast", "-tune", "zerolatency", "-b:v", br, "-maxrate", br, "-bufsize", buf, "-g", gop];

  const args = [
    "-hide_banner",
    "-loglevel", "error",
    "-fflags", "+nobuffer",
    "-flags", "+low_delay",
    "-f", "avfoundation",
    "-capture_cursor", "1",
    "-capture_mouse_clicks", "1",
    "-framerate", String(rate),
    "-i", `${screenIdx}:none`,
    "-vf", `scale='min(${w},iw)':-2,format=yuv420p`,
    "-fps_mode", "cfr",
    ...encArgs,
    "-bf", "0",
    "-flush_packets", "1",
    "-f", "h264",
    "pipe:1",
  ];
  const child = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
  return { child, encoder: enc };
}

export async function captureDesktopJpeg(maxWidth = 1280) {
  const tmpFile = path.join(os.tmpdir(), `ar_mac_cap_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.jpg`);
  return new Promise((resolve, reject) => {
    const child = spawn("screencapture", ["-x", "-C", "-t", "jpg", tmpFile], { stdio: "ignore" });
    child.on("exit", (code) => {
      try {
        if (code !== 0 || !fs.existsSync(tmpFile)) return reject(new Error("screencapture 失败，请检查屏幕录制权限"));
        if (maxWidth > 0) {
          spawnSync("sips", ["-Z", String(maxWidth), tmpFile], { stdio: "ignore", timeout: 2000 });
        }
        const buf = fs.readFileSync(tmpFile);
        resolve(buf);
      } catch (e) {
        reject(e);
      } finally {
        try { fs.unlinkSync(tmpFile); } catch {}
      }
    });
  });
}

function runJxa(script) {
  return new Promise((resolve, reject) => {
    const child = spawn("osascript", ["-l", "JavaScript", "-e", script], { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    child.stdout.on("data", (c) => { out += c.toString("utf8"); });
    child.stderr.on("data", (c) => { err += c.toString("utf8"); });
    child.on("exit", (code) => {
      if (code === 0) resolve(out.trim());
      else reject(new Error(err.trim() || `osascript exit ${code}`));
    });
  });
}

export async function desktopMove(x, y) {
  const px = Math.round(x);
  const py = Math.round(y);
  await runJxa(`
    ObjC.import('CoreGraphics');
    var pt = $.CGPointMake(${px}, ${py});
    var ev = $.CGEventCreateMouseEvent(null, $.kCGEventMouseMoved, pt, $.kCGMouseButtonLeft);
    $.CGEventPost($.kCGHIDEventTap, ev);
  `);
}

export async function desktopClick(x, y, { right = false, dbl = false, middle = false } = {}) {
  const px = Math.round(x);
  const py = Math.round(y);
  const downType = middle ? "$.kCGEventOtherMouseDown" : right ? "$.kCGEventRightMouseDown" : "$.kCGEventLeftMouseDown";
  const upType = middle ? "$.kCGEventOtherMouseUp" : right ? "$.kCGEventRightMouseUp" : "$.kCGEventLeftMouseUp";
  const btn = middle ? "$.kCGMouseButtonCenter" : right ? "$.kCGMouseButtonRight" : "$.kCGMouseButtonLeft";
  const clicks = dbl && !right && !middle ? 2 : 1;
  await runJxa(`
    ObjC.import('CoreGraphics');
    var pt = $.CGPointMake(${px}, ${py});
    for (var i = 1; i <= ${clicks}; i++) {
      var d = $.CGEventCreateMouseEvent(null, ${downType}, pt, ${btn});
      $.CGEventSetIntegerValueField(d, $.kCGMouseEventClickState, i);
      $.CGEventPost($.kCGHIDEventTap, d);
      var u = $.CGEventCreateMouseEvent(null, ${upType}, pt, ${btn});
      $.CGEventSetIntegerValueField(u, $.kCGMouseEventClickState, i);
      $.CGEventPost($.kCGHIDEventTap, u);
      delay(0.02);
    }
  `);
}

export async function desktopDrag(x1, y1, x2, y2) {
  const sx = Math.round(x1), sy = Math.round(y1), ex = Math.round(x2), ey = Math.round(y2);
  await runJxa(`
    ObjC.import('CoreGraphics');
    var p1 = $.CGPointMake(${sx}, ${sy});
    var d = $.CGEventCreateMouseEvent(null, $.kCGEventLeftMouseDown, p1, $.kCGMouseButtonLeft);
    $.CGEventPost($.kCGHIDEventTap, d);
    for (var i = 1; i <= 8; i++) {
      var pt = $.CGPointMake(${sx} + (${ex - sx}) * i / 8, ${sy} + (${ey - sy}) * i / 8);
      var mv = $.CGEventCreateMouseEvent(null, $.kCGEventLeftMouseDragged, pt, $.kCGMouseButtonLeft);
      $.CGEventPost($.kCGHIDEventTap, mv);
      delay(0.012);
    }
    var u = $.CGEventCreateMouseEvent(null, $.kCGEventLeftMouseUp, $.CGPointMake(${ex}, ${ey}), $.kCGMouseButtonLeft);
    $.CGEventPost($.kCGHIDEventTap, u);
  `);
}

export async function desktopScroll(x, y, delta) {
  const px = Math.round(x);
  const py = Math.round(y);
  const lines = Math.max(-10, Math.min(10, Math.round((Number(delta) || 120) / 40)));
  await runJxa(`
    ObjC.import('CoreGraphics');
    if (${px} >= 0 && ${py} >= 0) {
      var mv = $.CGEventCreateMouseEvent(null, $.kCGEventMouseMoved, $.CGPointMake(${px}, ${py}), $.kCGMouseButtonLeft);
      $.CGEventPost($.kCGHIDEventTap, mv);
    }
    var ev = $.CGEventCreateScrollWheelEvent(null, $.kCGScrollEventUnitLine, 1, ${lines});
    $.CGEventPost($.kCGHIDEventTap, ev);
  `);
}

// macOS Virtual Keycodes (Carbon HIToolbox Events.h)
const MAC_KEYCODE = {
  A: 0, S: 1, D: 2, F: 3, H: 4, G: 5, Z: 6, X: 7, C: 8, V: 9, B: 11, Q: 12, W: 13, E: 14, R: 15, Y: 16, T: 17,
  "1": 18, "2": 19, "3": 20, "4": 21, "6": 22, "5": 23, EQUAL: 24, "9": 25, "7": 26, MINUS: 27, "8": 28, "0": 29,
  RBRACKET: 30, O: 31, U: 32, LBRACKET: 33, I: 34, P: 35, ENTER: 36, L: 37, J: 38, QUOTE: 39, K: 40,
  SEMICOLON: 41, BACKSLASH: 42, COMMA: 43, SLASH: 44, N: 45, M: 46, PERIOD: 47, TAB: 48, SPACE: 49, GRAVE: 50,
  BACKSPACE: 51, ESC: 53, CAPS: 57,
  F5: 96, F6: 97, F7: 98, F3: 99, F8: 100, F9: 101, F11: 103, F10: 109, F12: 111,
  HOME: 115, PGUP: 116, DEL: 117, F4: 118, END: 119, F2: 120, PGDN: 121, F1: 122,
  LEFT: 123, RIGHT: 124, DOWN: 125, UP: 126,
};

export async function desktopCombo(keys = []) {
  let flags = 0;
  let mainCode = null;
  for (const raw of keys) {
    const k = String(raw || "").trim().toUpperCase();
    if (k === "CTRL") flags |= 0x40000;       // kCGEventFlagMaskControl
    else if (k === "SHIFT") flags |= 0x20000; // kCGEventFlagMaskShift
    else if (k === "ALT") flags |= 0x80000;   // kCGEventFlagMaskAlternate
    else if (k === "WIN" || k === "CMD" || k === "META") flags |= 0x100000; // kCGEventFlagMaskCommand
    else if (MAC_KEYCODE[k] !== undefined) mainCode = MAC_KEYCODE[k];
  }
  if (mainCode === null) return;
  await runJxa(`
    ObjC.import('CoreGraphics');
    var d = $.CGEventCreateKeyboardEvent(null, ${mainCode}, true);
    if (${flags}) $.CGEventSetFlags(d, ${flags});
    $.CGEventPost($.kCGHIDEventTap, d);
    delay(0.02);
    var u = $.CGEventCreateKeyboardEvent(null, ${mainCode}, false);
    if (${flags}) $.CGEventSetFlags(u, ${flags});
    $.CGEventPost($.kCGHIDEventTap, u);
  `);
}

export async function desktopKey(name) {
  const k = String(name || "ENTER").toUpperCase();
  if (k === "WIN_D") return desktopCombo(["F11"]);
  if (k === "WIN_TAB") return desktopCombo(["CTRL", "UP"]);
  if (k === "ALT_TAB") return desktopCombo(["CMD", "TAB"]);
  if (k === "TASKMGR") return desktopCombo(["CMD", "ALT", "ESC"]);
  if (k === "LOCK") return desktopPower("lock");
  return desktopCombo([k]);
}

export async function desktopClipboardSet(text) {
  return new Promise((resolve, reject) => {
    const child = spawn("pbcopy", [], { stdio: ["pipe", "ignore", "ignore"] });
    child.on("error", reject);
    child.on("exit", () => resolve());
    child.stdin.end(String(text || ""));
  });
}

export async function desktopClipboardGet() {
  const r = spawnSync("pbpaste", [], { encoding: "utf8", timeout: 1500 });
  return r.status === 0 ? (r.stdout || "") : "";
}

export async function desktopTypeText(text) {
  const str = String(text || "");
  if (!str) return;
  await desktopClipboardSet(str);
  await desktopCombo(["CMD", "V"]);
}

export async function desktopSetMute(mute) {
  spawnSync("osascript", ["-e", `set volume output muted ${mute ? "true" : "false"}`], { timeout: 2000 });
}

export async function desktopPower(action) {
  const a = String(action || "").toLowerCase();
  if (a === "lock") {
    spawn("pmset", ["displaysleepnow"], { stdio: "ignore" });
  } else if (a === "restart") {
    spawn("osascript", ["-e", 'tell app "System Events" to restart'], { stdio: "ignore" });
  } else if (a === "shutdown") {
    spawn("osascript", ["-e", 'tell app "System Events" to shut down'], { stdio: "ignore" });
  }
}

export function warmupDesktopHelper() {
  if (!isMacDesktopSupported()) return;
  detectScreenSize();
}

export function shutdownDesktopHelper() {}
