#!/usr/bin/env node
// CatEacc/android-remote | https://github.com/CatEacc/android-remote | Channel: https://t.me/CatCryptoMaster
/**
 * android-remote Server — Multi-Device Android Control Plane + Built-in MCP Server
 * Zero third-party dependencies (Node.js 20+ ESM).
 */

import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as adb from "./adb.mjs";
import { handleMcpRpc } from "./mcp.mjs";
import { renderQrSvg } from "./qr.mjs";
import * as desktop from "./desktop.mjs";

const activeDesktopStreams = new Set();
let resolutionModified = false;

function parseCliArg(flag) {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : "";
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const BIN_DIR = path.join(ROOT_DIR, "bin");
const WEB_DIR = path.resolve(__dirname, "..", "web");
const CONFIG_PATH = path.join(ROOT_DIR, "ar-config.json");
const PORT = Number(parseCliArg("--port") || parseCliArg("-p") || process.env.PORT || 8787);
const HOST = parseCliArg("--host") || process.env.HOST || "127.0.0.1";
const AUTH_TOKEN = (process.env.ANDROID_REMOTE_TOKEN || "").trim();

function loadArConfig() {
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
      if (parsed && typeof parsed === "object") return parsed;
    }
  } catch {}
  return {};
}

function saveArConfig(patch) {
  const cur = loadArConfig();
  const next = { ...cur, ...patch };
  for (const k of Object.keys(next)) {
    if (next[k] === undefined) delete next[k];
  }
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(next, null, 2), "utf8");
  return next;
}

function normalizeTunnelUrl(raw) {
  let u = String(raw || "").trim();
  if (!u) return "";
  if (!/^https?:\/\//i.test(u)) u = "https://" + u;
  return u.replace(/\/+$/, "");
}

function ensurePersistentAuthToken() {
  if (AUTH_TOKEN) return AUTH_TOKEN;
  const cfg = loadArConfig();
  if (cfg.authToken && typeof cfg.authToken === "string" && cfg.authToken.length >= 8) {
    return cfg.authToken;
  }
  const token = crypto.randomBytes(12).toString("base64url");
  saveArConfig({ authToken: token });
  return token;
}

// ================= Built-in Cloudflare Tunnel (BYO Permanent Named Tunnel + Free Quick Tunnel) =================
const publicTunnel = {
  status: "idle", // idle | downloading | starting | running | error
  mode: "quick", // permanent | quick
  message: "未开启",
  publicUrl: "",
  shareUrl: "",
  svg: "",
  token: "",
  child: null,
};

function getEffectiveToken() {
  if (AUTH_TOKEN) return AUTH_TOKEN;
  const cfg = loadArConfig();
  if (cfg.authToken) return cfg.authToken;
  return publicTunnel.token || "";
}

function isLocalLoopback(req) {
  if (req.headers["cf-connecting-ip"] || req.headers["x-forwarded-for"]) return false;
  const addr = req.socket?.remoteAddress || "";
  return addr === "127.0.0.1" || addr === "::1" || addr === "::ffff:127.0.0.1";
}

function isPublicProxyRequest(req) {
  return Boolean(req.headers["cf-connecting-ip"] || req.headers["x-forwarded-for"]);
}

function getCloudflaredBinaryPath() {
  const isWin = process.platform === "win32";
  return path.join(BIN_DIR, isWin ? "cloudflared.exe" : "cloudflared");
}

function getCloudflaredDownloadUrl() {
  const p = process.platform;
  const a = process.arch;
  const base = "https://github.com/cloudflare/cloudflared/releases/latest/download";
  if (p === "win32") return `${base}/cloudflared-windows-${a === "ia32" ? "386" : "amd64"}.exe`;
  if (p === "linux") return `${base}/cloudflared-linux-${a === "arm64" ? "arm64" : "amd64"}`;
  if (p === "darwin") return `${base}/cloudflared-darwin-${a === "arm64" ? "arm64" : "amd64"}.tgz`;
  throw new Error(`Unsupported platform: ${p}/${a}`);
}

async function ensureCloudflaredBinary() {
  const localBin = getCloudflaredBinaryPath();
  if (fs.existsSync(localBin) && fs.statSync(localBin).size > 1_000_000) return localBin;
  fs.mkdirSync(BIN_DIR, { recursive: true });
  publicTunnel.status = "downloading";
  publicTunnel.message = "首次开启，正在下载官方 cloudflared 组件...";
  const dlUrl = getCloudflaredDownloadUrl();
  const resp = await fetch(dlUrl, { redirect: "follow" });
  if (!resp.ok) throw new Error(`下载 cloudflared 失败 (HTTP ${resp.status})`);
  const buf = Buffer.from(await resp.arrayBuffer());
  const tmpPath = localBin + ".tmp";
  fs.writeFileSync(tmpPath, buf);
  fs.renameSync(tmpPath, localBin);
  if (process.platform !== "win32") fs.chmodSync(localBin, 0o755);
  return localBin;
}

function stopPublicTunnel() {
  if (publicTunnel.child) {
    try { publicTunnel.child.kill(); } catch {}
    publicTunnel.child = null;
  }
  publicTunnel.status = "idle";
  publicTunnel.message = "已关闭";
  publicTunnel.publicUrl = "";
  publicTunnel.shareUrl = "";
  publicTunnel.svg = "";
  publicTunnel.token = "";
}

function refreshRunningTunnelShareUrl() {
  if (publicTunnel.status !== "running" || !publicTunnel.publicUrl) return;
  const tk = getEffectiveToken();
  publicTunnel.shareUrl = tk ? `${publicTunnel.publicUrl}/?ar_token=${encodeURIComponent(tk)}` : `${publicTunnel.publicUrl}/`;
  try {
    publicTunnel.svg = renderQrSvg(publicTunnel.shareUrl, { margin: 4, moduleSize: 5 });
  } catch {
    publicTunnel.svg = "";
  }
}

async function startPublicTunnel() {
  if (publicTunnel.status === "running" || publicTunnel.status === "starting" || publicTunnel.status === "downloading") {
    return;
  }
  const cfg = loadArConfig();
  const permToken = String(cfg.tunnelToken || "").trim();
  const permUrl = normalizeTunnelUrl(cfg.tunnelUrl || "");
  const isPermanent = Boolean(permToken && permUrl);

  publicTunnel.mode = isPermanent ? "permanent" : "quick";
  publicTunnel.status = "starting";
  publicTunnel.message = isPermanent
    ? "正在连接永久固定域名隧道..."
    : "正在准备 Cloudflare 临时加密隧道...";
  publicTunnel.publicUrl = "";
  publicTunnel.shareUrl = "";
  publicTunnel.svg = "";
  publicTunnel.token = ensurePersistentAuthToken();

  try {
    const bin = await ensureCloudflaredBinary();
    publicTunnel.status = "starting";
    publicTunnel.message = isPermanent
      ? `正在挂载永久域名 (${permUrl.replace(/^https?:\/\//i, "")})...`
      : "正在连接 Cloudflare 边缘节点（纯出站免防火墙）...";

    const args = isPermanent
      ? ["tunnel", "--no-autoupdate", "--protocol", "http2", "--metrics", "127.0.0.1:0", "run", "--url", `http://127.0.0.1:${PORT}`]
      : ["tunnel", "--url", `http://127.0.0.1:${PORT}`, "--no-autoupdate", "--protocol", "http2", "--metrics", "127.0.0.1:0"];
    const childEnv = isPermanent ? { ...process.env, TUNNEL_TOKEN: permToken } : process.env;
    const child = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true, env: childEnv });
    publicTunnel.child = child;
    let lastErrLine = "";

    let discoveredUrl = isPermanent ? permUrl : "";
    const onOutput = (chunk) => {
      const text = chunk.toString("utf8");
      for (const ln of text.split(/\r?\n/)) {
        if (/ERR|WRN|failed|error/i.test(ln)) lastErrLine = ln.trim().slice(0, 140);
      }
      if (!isPermanent) {
        const m = text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
        if (m && !discoveredUrl) {
          discoveredUrl = m[0];
          publicTunnel.message = "已分配临时域名，正在等待边缘节点注册就绪...";
        }
      }
      if (discoveredUrl && /Registered tunnel connection/i.test(text) && publicTunnel.status !== "running") {
        publicTunnel.publicUrl = discoveredUrl;
        publicTunnel.status = "running";
        refreshRunningTunnelShareUrl();
        publicTunnel.message = isPermanent
          ? "永久固定域名已在线（重启自动重连 · 无需重扫）"
          : "临时公网已就绪（重启后会更换地址，可点下方配置永久域名）";
      }
    };
    child.stdout.on("data", onOutput);
    child.stderr.on("data", onOutput);
    child.on("exit", (code) => {
      if (publicTunnel.child === child) {
        publicTunnel.child = null;
        if (publicTunnel.status !== "idle") {
          publicTunnel.status = "error";
          publicTunnel.message = lastErrLine || `隧道进程已退出 (code=${code ?? 0})`;
        }
      }
    });
  } catch (err) {
    publicTunnel.status = "error";
    publicTunnel.message = err.message || "启动失败";
  }
}

process.on("exit", stopPublicTunnel);
process.on("SIGINT", () => { stopPublicTunnel(); process.exit(0); });
process.on("SIGTERM", () => { stopPublicTunnel(); process.exit(0); });

// ================= Built-in Interactive Demo Device (when no physical ADB device attached) =================

const demoState = {
  id: "demo-android",
  name: "Android Demo 模拟机",
  transport: "demo",
  state: "online",
  width: 540,
  height: 1120,
  displayId: 2,
  mock: true,
  activeApp: "android-remote Headless Home",
  lastAction: "VirtualDisplay #2 ready (Screen Locked)",
  lastTap: null,
  typedText: "",
  logs: [
    "VirtualDisplay #2 initialized (540x1120)",
    "Physical screen locked: true",
    "MCP Server ready on POST /mcp",
  ],
};

function renderDemoSvg() {
  const esc = (s) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const tapMarker = demoState.lastTap
    ? `<circle cx="${demoState.lastTap.x}" cy="${demoState.lastTap.y}" r="22" fill="rgba(255,255,255,0.18)" stroke="#ffffff" stroke-width="2" />`
    : "";
  const logLines = demoState.logs
    .slice(-5)
    .map((ln, idx) => `<text x="36" y="${796 + idx * 40}" fill="#d4d4d8" font-family="Consolas,monospace" font-size="22">&gt; ${esc(ln.slice(0, 34))}</text>`)
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="540" height="1120" viewBox="0 0 540 1120">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#090a0f"/>
        <stop offset="100%" stop-color="#12131c"/>
      </linearGradient>
    </defs>
    <rect width="540" height="1120" fill="url(#bg)"/>
    <text x="34" y="56" fill="#f4f4f5" font-family="Segoe UI,sans-serif" font-size="24" font-weight="700">${new Date().toTimeString().slice(0, 5)}</text>
    <text x="506" y="56" fill="#4ade80" font-family="Consolas,monospace" font-size="20" font-weight="600" text-anchor="end">VIRTUAL DISPLAY #2</text>

    <rect x="24" y="96" width="492" height="184" rx="24" fill="rgba(255,255,255,0.06)" stroke="rgba(255,255,255,0.16)"/>
    <text x="48" y="152" fill="#ffffff" font-family="Segoe UI,sans-serif" font-size="34" font-weight="800">android-remote</text>
    <text x="48" y="198" fill="#d4d4d8" font-family="Segoe UI,sans-serif" font-size="23">当前运行: ${esc(demoState.activeApp.slice(0, 22))}</text>
    <text x="48" y="242" fill="#a1a1aa" font-family="Segoe UI,sans-serif" font-size="20">物理屏幕已锁定 · 后台独立虚拟屏</text>

    <g font-family="Segoe UI,sans-serif" font-size="26" font-weight="700" fill="#ffffff">
      <rect x="24" y="308" width="236" height="114" rx="20" fill="rgba(255,255,255,0.07)" stroke="rgba(255,255,255,0.15)"/>
      <text x="142" y="375" text-anchor="middle">Settings</text>
      <rect x="280" y="308" width="236" height="114" rx="20" fill="rgba(255,255,255,0.07)" stroke="rgba(255,255,255,0.15)"/>
      <text x="398" y="375" text-anchor="middle">Telegram</text>
      <rect x="24" y="442" width="236" height="114" rx="20" fill="rgba(255,255,255,0.07)" stroke="rgba(255,255,255,0.15)"/>
      <text x="142" y="509" text-anchor="middle">Chrome</text>
      <rect x="280" y="442" width="236" height="114" rx="20" fill="rgba(255,255,255,0.07)" stroke="rgba(255,255,255,0.15)"/>
      <text x="398" y="509" text-anchor="middle">TikTok</text>
    </g>

    <rect x="24" y="584" width="492" height="120" rx="20" fill="rgba(0,0,0,0.48)" stroke="rgba(255,255,255,0.14)"/>
    <text x="44" y="626" fill="#a1a1aa" font-family="Consolas,monospace" font-size="18">LAST ACTION / INPUT</text>
    <text x="44" y="674" fill="#ffffff" font-family="Consolas,monospace" font-size="25" font-weight="600">${esc((demoState.typedText || demoState.lastAction).slice(0, 28))}</text>

    <rect x="24" y="728" width="492" height="316" rx="20" fill="rgba(0,0,0,0.48)" stroke="rgba(255,255,255,0.12)"/>
    <text x="36" y="762" fill="#a1a1aa" font-family="Consolas,monospace" font-size="18">LIVE EVENT LOG</text>
    ${logLines}

    ${tapMarker}
    <rect x="180" y="1084" width="180" height="7" rx="3.5" fill="rgba(255,255,255,0.42)"/>
  </svg>`;
}

// Active headless VirtualDisplays keyed by deviceId -> { displayId, width, height }
const activeVirtualDisplays = new Map();

// ================= Unified Device Controller =================

const controller = {
  async listDevices() {
    const adbStatus = await adb.isAdbAvailable();
    let real = [];
    if (adbStatus.ok) {
      real = await adb.listAdbDevices().catch(() => []);
    }
    return real.length > 0 ? real : [
      {
        id: demoState.id,
        name: demoState.name,
        transport: demoState.transport,
        state: demoState.state,
        width: demoState.width,
        height: demoState.height,
        displayId: demoState.displayId,
        mock: true,
      },
    ];
  },

  async resolveDeviceId(requestedId) {
    const list = await this.listDevices();
    if (!list.length) throw new Error("No Android device connected.");
    if (requestedId) {
      const hit = list.find((d) => d.id === requestedId);
      if (hit) return hit.id;
      throw new Error(`Device not found: ${requestedId}`);
    }
    return list[0].id;
  },

  async screenshot(deviceId) {
    if (deviceId === demoState.id) {
      return { buffer: Buffer.from(renderDemoSvg(), "utf8"), mimeType: "image/svg+xml" };
    }
    const buf = await adb.captureScreenshotPng(deviceId);
    return { buffer: buf, mimeType: "image/png" };
  },

  async tap(deviceId, x, y, displayId = null) {
    if (deviceId === demoState.id) {
      demoState.lastTap = { x: Math.round(x), y: Math.round(y) };
      demoState.lastAction = `tap(${Math.round(x)}, ${Math.round(y)})`;
      demoState.logs.push(demoState.lastAction);
      return;
    }
    await adb.sendTap(deviceId, x, y, displayId);
  },

  async swipe(deviceId, x1, y1, x2, y2, durationMs = 260, displayId = null) {
    if (deviceId === demoState.id) {
      demoState.lastAction = `swipe(${Math.round(x1)},${Math.round(y1)} -> ${Math.round(x2)},${Math.round(y2)})`;
      demoState.logs.push(demoState.lastAction);
      return;
    }
    await adb.sendSwipe(deviceId, x1, y1, x2, y2, durationMs, displayId);
  },

  async typeText(deviceId, text, displayId = null) {
    if (deviceId === demoState.id) {
      demoState.typedText = String(text || "");
      demoState.lastAction = `type("${demoState.typedText.slice(0, 24)}")`;
      demoState.logs.push(demoState.lastAction);
      return;
    }
    await adb.sendText(deviceId, text, displayId);
  },

  async pressKey(deviceId, key, displayId = null) {
    if (deviceId === demoState.id) {
      demoState.lastAction = `key(${key})`;
      if (String(key).toUpperCase() === "HOME") demoState.activeApp = "android-remote Headless Home";
      demoState.logs.push(demoState.lastAction);
      return;
    }
    await adb.sendKey(deviceId, key, displayId);
  },

  async listApps(deviceId, opts = {}) {
    if (deviceId === demoState.id) {
      return [
        { packageName: "com.android.settings", label: "设置", icon: "" },
        { packageName: "org.telegram.messenger", label: "Telegram", icon: "" },
        { packageName: "com.android.chrome", label: "Chrome", icon: "" },
        { packageName: "com.zhiliaoapp.musically", label: "TikTok", icon: "" },
      ];
    }
    return await adb.listRichApps(deviceId, opts);
  },

  async launchApp(deviceId, pkg, displayId = null) {
    if (deviceId === demoState.id) {
      demoState.activeApp = pkg;
      demoState.lastAction = `launch(${pkg})`;
      demoState.logs.push(demoState.lastAction);
      return;
    }
    await adb.launchApp(deviceId, pkg, displayId);
  },

  async dumpUiTree(deviceId) {
    if (deviceId === demoState.id) {
      return [
        { text: "Settings", desc: "Settings", id: "btn_settings", clickable: true, cx: 142, cy: 365, bounds: "[24,308][260,422]" },
        { text: "Telegram", desc: "Telegram", id: "btn_tg", clickable: true, cx: 398, cy: 365, bounds: "[280,308][516,422]" },
      ];
    }
    return await adb.dumpUiTree(deviceId);
  },

  async getLogcat(deviceId, opts = {}) {
    if (deviceId === demoState.id) {
      return demoState.logs.join("\n");
    }
    return await adb.getLogcat(deviceId, opts);
  },
};

// ================= Wireless ADB QR Pairing Sessions =================

const qrSessions = new Map();

function createQrPairingSession() {
  const id = crypto.randomBytes(6).toString("hex");
  const service = `ar-${crypto.randomBytes(4).toString("hex")}`;
  const password = crypto.randomBytes(8).toString("hex").slice(0, 12);
  const payload = `WIFI:T:ADB;S:${service};P:${password};;`;
  const svg = renderQrSvg(payload, { margin: 4, moduleSize: 6 });

  const session = {
    id,
    service,
    password,
    payload,
    svg,
    status: "waiting_scan",
    message: "等待手机扫描二维码...",
    device: null,
    createdAt: Date.now(),
    expiresAt: Date.now() + 120_000,
    timer: null,
  };
  qrSessions.set(id, session);

  let busy = false;
  session.timer = setInterval(async () => {
    if (busy) return;
    if (Date.now() > session.expiresAt) {
      session.status = "expired";
      session.message = "二维码已过期，请点击刷新二维码重试。";
      clearInterval(session.timer);
      return;
    }
    busy = true;
    try {
      const svcs = await adb.listMdnsServices();
      if (session.status === "waiting_scan") {
        const pairSvc =
          svcs.find((s) => s.type.includes("_adb-tls-pairing") && s.instance === session.service) ||
          svcs.find((s) => s.type.includes("_adb-tls-pairing"));
        if (pairSvc) {
          session.status = "pairing";
          session.message = `发现设备 ${pairSvc.hostPort}，正在自动配对...`;
          const pairOut = await adb.pairWirelessAdb(pairSvc.hostPort, session.password);
          if (!/success/i.test(pairOut)) {
            session.status = "error";
            session.message = `配对失败: ${pairOut}`;
            clearInterval(session.timer);
            return;
          }
          session.pairedIp = pairSvc.ip;
          session.status = "connecting";
          session.message = `配对成功 (${pairSvc.ip})，正在自动连接无线调试...`;
        }
      }
      if (session.status === "connecting") {
        const connSvc =
          svcs.find((s) => s.type.includes("_adb-tls-connect") && (!session.pairedIp || s.ip === session.pairedIp)) ||
          svcs.find((s) => s.type.includes("_adb-tls-connect"));
        if (connSvc) {
          const connOut = await adb.connectWirelessAdb(connSvc.hostPort);
          if (/connected to/i.test(connOut) && !/failed|cannot|unable/i.test(connOut)) {
            session.status = "connected";
            session.device = connSvc.hostPort;
            session.message = `已自动连接 ${connSvc.hostPort}`;
            clearInterval(session.timer);
          }
        }
      }
    } catch (e) {
      session.status = "error";
      session.message = `配对异常: ${e?.message || String(e)}`;
      clearInterval(session.timer);
    } finally {
      busy = false;
    }
  }, 800);

  return session;
}

// ================= HTTP Server =================

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (chunk) => {
      raw += chunk;
      if (raw.length > 2 * 1024 * 1024) reject(new Error("Payload too large"));
    });
    req.on("end", () => {
      if (!raw.trim()) return resolve({});
      try { resolve(JSON.parse(raw)); } catch (e) { reject(e); }
    });
    req.on("error", reject);
  });
}

function parseCookies(req) {
  const out = {};
  const raw = req.headers.cookie || "";
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

function checkAuth(req) {
  const activeToken = getEffectiveToken();
  if (!activeToken) return true;
  if (!AUTH_TOKEN && isLocalLoopback(req)) return true;
  // Direct LAN / Tailscale requests remain accessible unless env ANDROID_REMOTE_TOKEN is explicitly enforced
  if (!AUTH_TOKEN && !isPublicProxyRequest(req)) return true;
  const auth = req.headers.authorization || "";
  if (auth === `Bearer ${activeToken}`) return true;
  const cookies = parseCookies(req);
  if (cookies.ar_token === activeToken) return true;
  return false;
}

function getShareUrls() {
  const ifaces = os.networkInterfaces();
  const urls = [];
  const activeToken = getEffectiveToken();
  const tokenQs = activeToken ? `/?ar_token=${encodeURIComponent(activeToken)}` : "/";
  for (const [ifaceName, list] of Object.entries(ifaces)) {
    for (const info of list || []) {
      if (info.family !== "IPv4" || info.internal) continue;
      const ip = info.address;
      const isTailscale = ip.startsWith("100.") || /tailscale/i.test(ifaceName);
      const isZeroTier = /zerotier|zt/i.test(ifaceName);
      const isWireGuard = /wireguard|^wg/i.test(ifaceName);
      const isLan = ip.startsWith("192.168.") || ip.startsWith("10.") || /^172\.(1[6-9]|2\d|3[01])\./.test(ip);
      if (!isTailscale && !isZeroTier && !isWireGuard && !isLan) continue;
      const label = isTailscale
        ? "Tailscale 永久直连"
        : isZeroTier
          ? "ZeroTier 永久直连"
          : isWireGuard
            ? "WireGuard 直连"
            : "局域网直连";
      urls.push({
        label,
        iface: ifaceName,
        ip,
        permanent: isTailscale || isZeroTier || isWireGuard,
        url: `http://${ip}:${PORT}${tokenQs}`,
      });
    }
  }
  // Prefer Tailscale / ZeroTier / WireGuard permanent P2P first, then 192.168.x.x
  urls.sort((a, b) => {
    const score = (u) => (u.permanent ? 0 : u.ip.startsWith("192.168.") ? 1 : 2);
    return score(a) - score(b);
  });
  return urls;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
  const pathname = url.pathname;

  try {
    // 1. Static Web Console & Favicon (supports ?ar_token=... QR auto-login cookie)
    if (req.method === "GET" && pathname === "/favicon.ico") {
      const icoPath = path.join(ROOT_DIR, "scripts", "ar.ico");
      if (fs.existsSync(icoPath)) {
        res.writeHead(200, { "Content-Type": "image/x-icon", "Cache-Control": "public, max-age=86400" });
        res.end(fs.readFileSync(icoPath));
        return;
      }
      res.writeHead(204);
      res.end();
      return;
    }
    if (req.method === "GET" && (pathname === "/" || pathname === "/index.html")) {
      const qsToken = url.searchParams.get("ar_token");
      const activeToken = getEffectiveToken();
      if (activeToken && qsToken && qsToken === activeToken) {
        res.writeHead(302, {
          Location: "/",
          "Set-Cookie": `ar_token=${encodeURIComponent(activeToken)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`,
        });
        res.end();
        return;
      }
      const html = fs.readFileSync(path.join(WEB_DIR, "index.html"), "utf8");
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(html);
      return;
    }

    if (!checkAuth(req)) {
      return sendJson(res, 401, { ok: false, error: "Unauthorized" });
    }

    // 2. MCP Streamable HTTP JSON-RPC 2.0 endpoint
    if (req.method === "POST" && pathname === "/mcp") {
      const rpc = await readJsonBody(req);
      const reply = await handleMcpRpc(rpc, controller);
      if (reply === null) {
        res.writeHead(204);
        res.end();
        return;
      }
      return sendJson(res, 200, reply);
    }

    // 3. Health & ADB status
    if (req.method === "GET" && pathname === "/api/health") {
      const adbInfo = await adb.isAdbAvailable();
      const devices = await controller.listDevices();
      return sendJson(res, 200, {
        ok: true,
        name: "android-remote",
        hostname: os.hostname(),
        platform: process.platform,
        desktopSupported: desktop.isDesktopSupported(),
        activeRemoteCount: activeDesktopStreams.size,
        version: "1.2.0",
        adb: adbInfo,
        deviceCount: devices.length,
        mcpEndpoint: `http://${HOST}:${PORT}/mcp`,
      });
    }

    // 3b. Share-to-phone QR code (scan from Phone B to control without typing IP/Token)
    if (req.method === "GET" && pathname === "/api/share-qr") {
      const urls = getShareUrls();
      const targetUrl = url.searchParams.get("url") || (urls[0] ? urls[0].url : `http://127.0.0.1:${PORT}/`);
      let svg = "";
      try {
        svg = renderQrSvg(targetUrl, { margin: 4, moduleSize: 6 });
      } catch {
        svg = "";
      }
      return sendJson(res, 200, {
        ok: true,
        host: HOST,
        lanExposed: HOST === "0.0.0.0" || HOST === "::",
        targetUrl,
        urls,
        svg,
      });
    }

    // 3c. Cloudflare Tunnel (BYO Permanent Named Tunnel + Free Quick Tunnel)
    if (req.method === "GET" && pathname === "/api/tunnel/status") {
      const cfg = loadArConfig();
      const permanentConfigured = Boolean(cfg.tunnelToken && cfg.tunnelUrl);
      return sendJson(res, 200, {
        ok: true,
        status: publicTunnel.status,
        mode: publicTunnel.mode,
        permanentConfigured,
        configuredUrl: cfg.tunnelUrl || "",
        autoStartTunnel: cfg.autoStartTunnel !== false,
        message: publicTunnel.message,
        publicUrl: publicTunnel.publicUrl,
        shareUrl: publicTunnel.shareUrl,
        svg: publicTunnel.svg,
      });
    }
    if (req.method === "POST" && pathname === "/api/tunnel/start") {
      startPublicTunnel();
      return sendJson(res, 200, { ok: true, status: publicTunnel.status, mode: publicTunnel.mode, message: publicTunnel.message });
    }
    if (req.method === "POST" && pathname === "/api/tunnel/stop") {
      stopPublicTunnel();
      return sendJson(res, 200, { ok: true, status: "idle", message: "已关闭" });
    }

    // 3d. Local-only Permanent Tunnel & Persistent Auth Token Configuration (BYO)
    if (req.method === "GET" && pathname === "/api/config/tunnel") {
      if (!isLocalLoopback(req)) return sendJson(res, 403, { ok: false, error: "仅允许在本机桌面端修改永久隧道配置" });
      const cfg = loadArConfig();
      return sendJson(res, 200, {
        ok: true,
        port: PORT,
        configured: Boolean(cfg.tunnelToken && cfg.tunnelUrl),
        tunnelUrl: cfg.tunnelUrl || "",
        hasTunnelToken: Boolean(cfg.tunnelToken),
        autoStartTunnel: cfg.autoStartTunnel !== false,
        authToken: AUTH_TOKEN ? "(环境变量锁定)" : (cfg.authToken || ""),
      });
    }
    if (req.method === "POST" && pathname === "/api/config/tunnel") {
      if (!isLocalLoopback(req)) return sendJson(res, 403, { ok: false, error: "仅允许在本机桌面端修改永久隧道配置" });
      const body = await readJsonBody(req);
      if (body.clear) {
        stopPublicTunnel();
        saveArConfig({ tunnelToken: undefined, tunnelUrl: undefined });
        return sendJson(res, 200, { ok: true, message: "已清除永久域名配置，恢复默认临时隧道模式" });
      }
      if (body.regenerateAuthToken) {
        if (AUTH_TOKEN) return sendJson(res, 400, { ok: false, error: "当前由环境变量 ANDROID_REMOTE_TOKEN 锁定，无法重置" });
        const newTk = crypto.randomBytes(12).toString("base64url");
        saveArConfig({ authToken: newTk });
        publicTunnel.token = newTk;
        refreshRunningTunnelShareUrl();
        return sendJson(res, 200, { ok: true, authToken: newTk, message: "已生成新的固定访问密钥，旧设备需重新扫码" });
      }
      const cur = loadArConfig();
      const nextUrl = normalizeTunnelUrl(body.tunnelUrl !== undefined ? body.tunnelUrl : cur.tunnelUrl);
      const nextToken = body.tunnelToken && String(body.tunnelToken).trim()
        ? String(body.tunnelToken).trim()
        : String(cur.tunnelToken || "").trim();
      const nextAutoStart = body.autoStartTunnel !== undefined ? Boolean(body.autoStartTunnel) : (cur.autoStartTunnel !== false);
      if (!nextUrl || !nextToken) {
        return sendJson(res, 400, { ok: false, error: "请填写完整的固定域名与 Cloudflare Tunnel Token" });
      }
      const tk = ensurePersistentAuthToken();
      saveArConfig({ tunnelUrl: nextUrl, tunnelToken: nextToken, autoStartTunnel: nextAutoStart, authToken: tk });
      stopPublicTunnel();
      startPublicTunnel();
      return sendJson(res, 200, { ok: true, tunnelUrl: nextUrl, autoStartTunnel: nextAutoStart, message: "永久域名已保存，正在自动连接..." });
    }

    // 4. Device list (Android devices + Desktop host on Windows/Linux/macOS)
    if (req.method === "GET" && pathname === "/api/devices") {
      const devices = await controller.listDevices();
      const list = [...devices];
      if (desktop.isDesktopSupported()) {
        list.push(desktop.getDesktopDevice());
      }
      return sendJson(res, 200, { ok: true, devices: list });
    }

    // 4b. Cross-Platform Desktop remote screen & input endpoints (Win/Linux/macOS host)
    if (req.method === "GET" && pathname === "/api/desktop/h264") {
      if (!desktop.isDesktopSupported()) return sendJson(res, 400, { ok: false, error: "Desktop remote not available on this host" });
      const w = Math.min(1920, Math.max(640, Number(url.searchParams.get("w") || 1600)));
      const fps = Math.min(60, Math.max(15, Number(url.searchParams.get("fps") || 60)));
      const bitrate = Math.min(16_000_000, Math.max(1_000_000, Number(url.searchParams.get("bitrate") || 5_000_000)));
      const stream = desktop.spawnDesktopH264({ maxWidth: w, fps, bitrate });
      if (!stream) {
        const msg =
          process.platform === "win32"
            ? "正在后台下载官方 ffmpeg 组件以开启 60FPS H.264 硬编..."
            : process.platform === "darwin"
            ? "未检测到 ffmpeg，请先运行: brew install ffmpeg"
            : "未检测到 ffmpeg，请先运行: sudo apt install -y ffmpeg xdotool xclip";
        return sendJson(res, 503, { ok: false, error: "ffmpeg_downloading", message: msg });
      }
      res.writeHead(200, {
        "Content-Type": "application/octet-stream",
        "Cache-Control": "no-store",
        "X-Accel-Buffering": "no",
        "X-AR-Encoder": stream.encoder,
      });
      const sess = { res, child: stream.child, ip: req.socket?.remoteAddress || "", startedAt: Date.now() };
      activeDesktopStreams.add(sess);
      stream.child.stdout.pipe(res);
      const cleanup = () => {
        activeDesktopStreams.delete(sess);
        try { stream.child.kill(); } catch {}
        if (activeDesktopStreams.size === 0) {
          desktop.desktopSetViewport({ enabled: false }).catch(() => {});
          desktop.desktopRestoreWindows().catch(() => {});
          if (resolutionModified) {
            resolutionModified = false;
            desktop.desktopSetResolution(0, 0).catch(() => {});
          }
        }
      };
      req.on("close", cleanup);
      res.on("close", cleanup);
      stream.child.on("exit", () => {
        activeDesktopStreams.delete(sess);
        try { res.end(); } catch {}
      });
      return;
    }
    if (req.method === "GET" && pathname === "/api/desktop/frame") {
      if (!desktop.isDesktopSupported()) return sendJson(res, 400, { ok: false, error: "Desktop remote not available on this host" });
      const w = Math.min(1920, Math.max(480, Number(url.searchParams.get("w") || 1280)));
      const q = Math.min(90, Math.max(30, Number(url.searchParams.get("q") || 62)));
      const jpg = await desktop.captureDesktopJpeg(w, q);
      res.writeHead(200, { "Content-Type": "image/jpeg", "Cache-Control": "no-store" });
      res.end(jpg);
      return;
    }
    if (req.method === "GET" && pathname === "/api/desktop/stream") {
      if (!desktop.isDesktopSupported()) return sendJson(res, 400, { ok: false, error: "Desktop remote not available on this host" });
      const w = Math.min(1920, Math.max(480, Number(url.searchParams.get("w") || 960)));
      const q = Math.min(85, Math.max(25, Number(url.searchParams.get("q") || 45)));
      res.writeHead(200, {
        "Content-Type": "multipart/x-mixed-replace; boundary=arframe",
        "Cache-Control": "no-store",
        "X-Accel-Buffering": "no",
        Connection: "keep-alive",
      });
      let closed = false;
      req.on("close", () => { closed = true; });
      res.on("close", () => { closed = true; });
      (async () => {
        while (!closed) {
          const t0 = Date.now();
          try {
            const jpg = await desktop.captureDesktopJpeg(w, q);
            if (closed) break;
            const header = Buffer.from(`--arframe\r\nContent-Type: image/jpeg\r\nContent-Length: ${jpg.length}\r\n\r\n`);
            const packet = Buffer.concat([header, jpg, Buffer.from("\r\n")]);
            const ok = res.write(packet);
            if (!ok && !closed) {
              await new Promise((resolve) => {
                const done = () => { res.off("drain", done); res.off("close", done); resolve(); };
                res.once("drain", done);
                res.once("close", done);
              });
            }
          } catch {
            await new Promise((r) => setTimeout(r, 200));
          }
          const elapsed = Date.now() - t0;
          const delay = Math.max(10, 42 - elapsed);
          await new Promise((r) => setTimeout(r, delay));
        }
        try { res.end(); } catch {}
      })();
      return;
    }
    if (req.method === "POST" && pathname === "/api/desktop/click") {
      const { x, y, right, dbl, middle } = await readJsonBody(req);
      await desktop.desktopClick(x, y, { right: Boolean(right), dbl: Boolean(dbl), middle: Boolean(middle) });
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === "POST" && pathname === "/api/desktop/move") {
      const { x, y } = await readJsonBody(req);
      await desktop.desktopMove(x, y);
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === "POST" && pathname === "/api/desktop/drag") {
      const { x1, y1, x2, y2 } = await readJsonBody(req);
      await desktop.desktopDrag(x1, y1, x2, y2);
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === "POST" && pathname === "/api/desktop/scroll") {
      const { x, y, delta } = await readJsonBody(req);
      await desktop.desktopScroll(x, y, delta);
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === "POST" && pathname === "/api/desktop/key") {
      const { key } = await readJsonBody(req);
      await desktop.desktopKey(key);
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === "POST" && pathname === "/api/desktop/combo") {
      const { keys } = await readJsonBody(req);
      await desktop.desktopCombo(Array.isArray(keys) ? keys : []);
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === "POST" && pathname === "/api/desktop/mute") {
      const { mute } = await readJsonBody(req);
      await desktop.desktopSetMute(Boolean(mute));
      return sendJson(res, 200, { ok: true, mute: Boolean(mute) });
    }
    if (req.method === "POST" && pathname === "/api/desktop/power") {
      const { action } = await readJsonBody(req);
      await desktop.desktopPower(action);
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === "POST" && pathname === "/api/desktop/text") {
      const { text } = await readJsonBody(req);
      await desktop.desktopTypeText(text);
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === "GET" && pathname === "/api/desktop/clipboard") {
      const text = await desktop.desktopClipboardGet();
      return sendJson(res, 200, { ok: true, text });
    }
    if (req.method === "POST" && pathname === "/api/desktop/clipboard") {
      const { text } = await readJsonBody(req);
      await desktop.desktopClipboardSet(String(text || ""));
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === "GET" && pathname === "/api/desktop/screens") {
      const screens = await desktop.desktopListScreens();
      return sendJson(res, 200, { ok: true, screens });
    }
    if (req.method === "POST" && pathname === "/api/desktop/screen") {
      const { index } = await readJsonBody(req);
      const info = await desktop.desktopSelectScreen(index);
      return sendJson(res, 200, { ok: true, screen: info });
    }
    if (req.method === "POST" && pathname === "/api/desktop/viewport") {
      const { enabled, ratio } = await readJsonBody(req);
      const vp = await desktop.desktopSetViewport({ enabled: Boolean(enabled), ratio: Number(ratio) || 0.46 });
      if (!enabled) await desktop.desktopRestoreWindows().catch(() => {});
      return sendJson(res, 200, { ok: true, viewport: vp });
    }
    if (req.method === "GET" && pathname === "/api/desktop/windows") {
      const windows = await desktop.desktopListWindows();
      return sendJson(res, 200, { ok: true, windows });
    }
    if (req.method === "POST" && pathname === "/api/desktop/focus") {
      const { hwnd, fit } = await readJsonBody(req);
      const viewport = await desktop.desktopFocusWindow(hwnd, { fit: Boolean(fit) });
      return sendJson(res, 200, { ok: true, viewport });
    }
    if (req.method === "POST" && pathname === "/api/desktop/restore-windows") {
      const restored = await desktop.desktopRestoreWindows();
      return sendJson(res, 200, { ok: true, restored });
    }
    if (req.method === "POST" && pathname === "/api/desktop/launch") {
      const { app } = await readJsonBody(req);
      await desktop.desktopLaunchApp(app);
      return sendJson(res, 200, { ok: true });
    }
    if (req.method === "POST" && pathname === "/api/desktop/resolution") {
      const { width, height } = await readJsonBody(req);
      const w = Number(width) || 0;
      const h = Number(height) || 0;
      const resSize = await desktop.desktopSetResolution(w, h);
      resolutionModified = (w > 0 && h > 0);
      return sendJson(res, 200, { ok: true, ...resSize, modified: resolutionModified });
    }
    if (req.method === "POST" && pathname === "/api/desktop/kick") {
      let kicked = 0;
      for (const s of [...activeDesktopStreams]) {
        kicked++;
        try { s.child.kill(); } catch {}
        try { s.res.end(); } catch {}
        activeDesktopStreams.delete(s);
      }
      if (resolutionModified) {
        resolutionModified = false;
        desktop.desktopSetResolution(0, 0).catch(() => {});
      }
      return sendJson(res, 200, { ok: true, kicked });
    }

    // 4c. Bidirectional PC <-> Phone File Transfer API
    if (req.method === "GET" && pathname === "/api/files/list") {
      const home = os.homedir();
      const shortcuts = [
        { name: "桌面", path: path.join(home, "Desktop") },
        { name: "下载", path: path.join(home, "Downloads") },
        { name: "文档", path: path.join(home, "Documents") },
      ].filter((s) => fs.existsSync(s.path));
      if (process.platform === "win32") {
        for (const drv of ["C:\\", "D:\\", "E:\\"]) {
          if (fs.existsSync(drv)) shortcuts.push({ name: drv.slice(0, 2) + " 盘", path: drv });
        }
      }
      const reqDir = url.searchParams.get("dir") || (shortcuts[0] ? shortcuts[0].path : home);
      const targetDir = path.resolve(reqDir);
      const entries = [];
      for (const d of fs.readdirSync(targetDir, { withFileTypes: true })) {
        const full = path.join(targetDir, d.name);
        let size = 0;
        let mtime = 0;
        try {
          const st = fs.statSync(full);
          size = st.size;
          mtime = st.mtimeMs;
        } catch { continue; }
        entries.push({ name: d.name, path: full, isDir: d.isDirectory(), size, mtime });
      }
      entries.sort((a, b) => (a.isDir !== b.isDir ? (a.isDir ? -1 : 1) : b.mtime - a.mtime));
      const parentDir = path.dirname(targetDir);
      return sendJson(res, 200, {
        ok: true,
        dir: targetDir,
        parent: parentDir !== targetDir ? parentDir : "",
        shortcuts,
        entries: entries.slice(0, 200),
      });
    }
    if (req.method === "GET" && pathname === "/api/files/download") {
      const filePath = path.resolve(url.searchParams.get("path") || "");
      if (!filePath || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        return sendJson(res, 404, { ok: false, error: "文件不存在" });
      }
      const st = fs.statSync(filePath);
      const fname = path.basename(filePath);
      res.writeHead(200, {
        "Content-Type": "application/octet-stream",
        "Content-Length": String(st.size),
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(fname)}`,
        "Cache-Control": "no-store",
      });
      fs.createReadStream(filePath).pipe(res);
      return;
    }
    if (req.method === "POST" && pathname === "/api/files/upload") {
      const dir = path.resolve(url.searchParams.get("dir") || path.join(os.homedir(), "Desktop"));
      const rawName = path.basename(url.searchParams.get("name") || `upload_${Date.now()}`);
      const safeName = rawName.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_") || `upload_${Date.now()}`;
      fs.mkdirSync(dir, { recursive: true });
      const dest = path.join(dir, safeName);
      await new Promise((resolve, reject) => {
        const ws = fs.createWriteStream(dest);
        req.pipe(ws);
        ws.on("finish", resolve);
        ws.on("error", reject);
        req.on("error", reject);
      });
      const st = fs.statSync(dest);
      return sendJson(res, 200, { ok: true, name: safeName, path: dest, size: st.size });
    }

    // 5. Wireless ADB pair & connect
    if (req.method === "POST" && pathname === "/api/adb/pair") {
      const { hostPort, code } = await readJsonBody(req);
      if (!hostPort || !code) return sendJson(res, 400, { ok: false, error: "Missing hostPort or pairing code" });
      const output = await adb.pairWirelessAdb(hostPort, code);
      return sendJson(res, 200, { ok: true, output });
    }
    if (req.method === "POST" && pathname === "/api/adb/connect") {
      const { hostPort } = await readJsonBody(req);
      if (!hostPort) return sendJson(res, 400, { ok: false, error: "Missing hostPort" });
      const output = await adb.connectWirelessAdb(hostPort);
      return sendJson(res, 200, { ok: true, output });
    }
    if (req.method === "GET" && pathname === "/api/adb/mdns") {
      const services = await adb.listMdnsServices();
      return sendJson(res, 200, { ok: true, services });
    }
    if (req.method === "POST" && pathname === "/api/adb/qr/start") {
      const s = createQrPairingSession();
      return sendJson(res, 200, {
        ok: true,
        sessionId: s.id,
        service: s.service,
        payload: s.payload,
        svg: s.svg,
        status: s.status,
        message: s.message,
      });
    }
    if (req.method === "GET" && pathname === "/api/adb/qr/status") {
      const id = url.searchParams.get("id") || "";
      const s = qrSessions.get(id);
      if (!s) return sendJson(res, 404, { ok: false, error: "QR session not found" });
      return sendJson(res, 200, {
        ok: true,
        sessionId: s.id,
        status: s.status,
        message: s.message,
        device: s.device,
      });
    }

    // 6. Per-device frame, H.264 stream (main / virtual), audio stream, screen power, UI tree, logcat & control endpoints
    const m = pathname.match(/^\/api\/devices\/([^/]+)\/(frame|h264|audio|virtual|screen|ui-tree|logcat|tap|swipe|text|key|apps|launch)$/);
    if (m) {
      const deviceId = decodeURIComponent(m[1]);
      const action = m[2];
      if (req.method === "GET" && action === "ui-tree") {
        const nodes = await controller.dumpUiTree(deviceId);
        return sendJson(res, 200, { ok: true, count: nodes.length, nodes });
      }
      if (req.method === "GET" && action === "logcat") {
        const lines = Number(url.searchParams.get("lines") || 80);
        const filter = url.searchParams.get("filter") || "";
        const log = await controller.getLogcat(deviceId, { lines, filter });
        return sendJson(res, 200, { ok: true, log });
      }
      if (req.method === "POST" && action === "screen") {
        const body = await readJsonBody(req);
        if (deviceId === demoState.id) return sendJson(res, 200, { ok: true, output: "DEMO_OK" });
        const output = await adb.setPhysicalScreenPower(deviceId, Boolean(body.on));
        return sendJson(res, 200, { ok: true, output });
      }
      if (req.method === "GET" && action === "virtual") {
        const vd = activeVirtualDisplays.get(deviceId) || null;
        return sendJson(res, 200, { ok: true, active: Boolean(vd), ...(vd || {}) });
      }
      if (req.method === "GET" && action === "audio") {
        if (deviceId === demoState.id) {
          return sendJson(res, 400, { ok: false, error: "Demo device has no audio stream" });
        }
        const okAgent = await adb.ensureAgentDex(deviceId).catch(() => false);
        if (!okAgent) {
          return sendJson(res, 500, { ok: false, error: "android-remote-agent.dex not found in ./bin/" });
        }
        const bin = adb.resolveAdbBin();
        res.writeHead(200, {
          "Content-Type": "application/octet-stream",
          "Cache-Control": "no-store",
          "X-Accel-Buffering": "no",
        });
        const child = spawn(
          bin,
          [
            "-s", deviceId, "exec-out",
            "CLASSPATH=/data/local/tmp/android-remote-agent.dex",
            "app_process", "/", "site.cateacc.androidremote.RemoteDisplay", "audio", "48000",
          ],
          { stdio: ["ignore", "pipe", "pipe"] },
        );
        child.stdout.pipe(res);
        const cleanup = () => {
          if (!child.killed) {
            try { child.kill("SIGTERM"); } catch {}
          }
        };
        req.on("close", cleanup);
        res.on("close", cleanup);
        child.on("exit", () => {
          if (!res.writableEnded) res.end();
        });
        return;
      }
      if (req.method === "GET" && action === "h264") {
        if (deviceId === demoState.id) {
          return sendJson(res, 400, { ok: false, error: "Demo device does not stream H.264" });
        }
        const mode = url.searchParams.get("mode") === "virtual" ? "virtual" : "main";
        const w = Math.max(240, Math.min(1080, Number(url.searchParams.get("w") || 540)));
        const h = Math.max(400, Math.min(2400, Number(url.searchParams.get("h") || 1200)));
        const bitrate = Math.max(500_000, Math.min(12_000_000, Number(url.searchParams.get("bitrate") || 4_000_000)));
        const bin = adb.resolveAdbBin();

        let adbArgs;
        if (mode === "virtual") {
          const okAgent = await adb.ensureAgentDex(deviceId).catch(() => false);
          if (!okAgent) {
            return sendJson(res, 500, { ok: false, error: "android-remote-agent.dex not found in ./bin/" });
          }
          adbArgs = [
            "-s", deviceId, "exec-out",
            "CLASSPATH=/data/local/tmp/android-remote-agent.dex",
            "app_process", "/", "site.cateacc.androidremote.RemoteDisplay",
            "display", String(w), String(h), "240", String(bitrate),
          ];
        } else {
          adbArgs = [
            "-s", deviceId, "exec-out", "screenrecord",
            "--output-format=h264",
            "--size", `${w}x${h}`,
            "--bit-rate", String(bitrate),
            "--time-limit", "0",
            "-",
          ];
        }

        res.writeHead(200, {
          "Content-Type": "application/octet-stream",
          "Cache-Control": "no-store",
          "X-Accel-Buffering": "no",
        });
        const child = spawn(bin, adbArgs, { stdio: ["ignore", "pipe", "pipe"] });
        if (mode === "virtual") {
          setTimeout(async () => {
            const meta = await adb.readVirtualDisplayMeta(deviceId).catch(() => null);
            if (meta && !child.killed) activeVirtualDisplays.set(deviceId, meta);
          }, 550);
        }
        child.stdout.pipe(res);
        const cleanup = () => {
          if (mode === "virtual") activeVirtualDisplays.delete(deviceId);
          if (!child.killed) {
            try { child.kill("SIGTERM"); } catch {}
          }
        };
        req.on("close", cleanup);
        res.on("close", cleanup);
        child.on("exit", () => {
          if (mode === "virtual") activeVirtualDisplays.delete(deviceId);
          if (!res.writableEnded) res.end();
        });
        return;
      }
      if (req.method === "GET" && action === "frame") {
        const { buffer, mimeType } = await controller.screenshot(deviceId);
        res.writeHead(200, { "Content-Type": mimeType, "Cache-Control": "no-store" });
        res.end(buffer);
        return;
      }
      if (req.method === "GET" && action === "apps") {
        const forceRefresh = url.searchParams.get("refresh") === "1";
        const apps = await controller.listApps(deviceId, { forceRefresh });
        return sendJson(res, 200, { ok: true, apps });
      }
      if (req.method === "POST") {
        const body = await readJsonBody(req);
        const vd = body.mode === "virtual" ? activeVirtualDisplays.get(deviceId) : null;
        const displayId = body.displayId ?? (vd ? vd.displayId : null);
        if (action === "tap") await controller.tap(deviceId, body.x, body.y, displayId);
        else if (action === "swipe") await controller.swipe(deviceId, body.x1, body.y1, body.x2, body.y2, body.durationMs, displayId);
        else if (action === "text") await controller.typeText(deviceId, body.text, displayId);
        else if (action === "key") await controller.pressKey(deviceId, body.key, displayId);
        else if (action === "launch") await controller.launchApp(deviceId, body.packageName, displayId);
        return sendJson(res, 200, { ok: true, displayId });
      }
    }

    sendJson(res, 404, { ok: false, error: "Not Found" });
  } catch (err) {
    sendJson(res, 500, { ok: false, error: err?.message || String(err) });
  }
});

// Auto-reconnect previously paired wireless ADB devices via mDNS in the background
let autoConnectBusy = false;
async function autoReconnectPairedWireless() {
  if (autoConnectBusy) return;
  autoConnectBusy = true;
  try {
    const info = await adb.isAdbAvailable();
    if (!info?.ok) return;
    const [existing, services] = await Promise.all([
      adb.listAdbDevices().catch(() => []),
      adb.listMdnsServices().catch(() => []),
    ]);
    const connectedIds = new Set(existing.map((d) => d.id));
    for (const svc of services) {
      if (svc.type !== "_adb-tls-connect._tcp" || !svc.hostPort) continue;
      if (connectedIds.has(svc.hostPort)) continue;
      await adb.connectWirelessAdb(svc.hostPort).catch(() => {});
    }
  } catch {
    // ignore background scan errors
  } finally {
    autoConnectBusy = false;
  }
}

server.listen(PORT, HOST, () => {
  console.log(`android-remote Server listening on http://${HOST}:${PORT}`);
  console.log(`MCP Streamable HTTP endpoint: http://${HOST}:${PORT}/mcp`);
  setTimeout(() => desktop.warmupDesktopHelper(), 500);
  setTimeout(autoReconnectPairedWireless, 1500);
  setInterval(autoReconnectPairedWireless, 12000).unref();
  const cfg = loadArConfig();
  if (cfg.tunnelToken && cfg.tunnelUrl && cfg.autoStartTunnel !== false) {
    console.log(`Auto-starting permanent Cloudflare Tunnel: ${cfg.tunnelUrl}`);
    setTimeout(() => startPublicTunnel(), 1200);
  }
});
