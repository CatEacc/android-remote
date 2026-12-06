#!/usr/bin/env node
// CatEacc/android-remote | https://github.com/CatEacc/android-remote | Channel: https://t.me/CatCryptoMaster
/**
 * android-remote VPS Encrypted Relay Server (Zero Dependencies, Node.js 20+ ESM)
 *
 * Run on your VPS (recommended behind Nginx / Caddy HTTPS):
 *   RELAY_TOKEN="your-strong-secret" PORT=8788 node relay/relay-server.mjs
 *
 * - Home PC connects outbound via wss://your-domain/_tunnel with Bearer RELAY_TOKEN.
 * - Remote browsers authenticate via cookie login (or Authorization: Bearer RELAY_TOKEN for MCP).
 * - Streams Web UI, REST API, 60 FPS H.264, 48kHz Audio, and POST /mcp transparently.
 */

import crypto from "node:crypto";
import http from "node:http";
import { attachWsSocket, computeAcceptKey } from "./ws-lite.mjs";

const PORT = Number(process.env.PORT || 8788);
const HOST = process.env.HOST || "127.0.0.1";
const RELAY_TOKEN = (process.env.RELAY_TOKEN || "").trim();

if (!RELAY_TOKEN || RELAY_TOKEN.length < 8) {
  console.error("ERROR: Please set RELAY_TOKEN (at least 8 characters) before starting relay-server.");
  process.exit(1);
}

let activeAgent = null;
const pendingStreams = new Map(); // reqId -> { res, started }

function parseCookies(req) {
  const out = {};
  const raw = req.headers.cookie || "";
  for (const part of raw.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

function isAuthorized(req) {
  const auth = req.headers.authorization || "";
  if (auth === `Bearer ${RELAY_TOKEN}`) return true;
  const cookies = parseCookies(req);
  if (cookies.ar_token === RELAY_TOKEN) return true;
  return false;
}

const LOGIN_HTML = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>android-remote Relay Login</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#07080b;color:#f4f4f6;font-family:-apple-system,Segoe UI,sans-serif;}
.card{width:340px;padding:24px;border-radius:18px;background:rgba(24,27,35,.9);border:1px solid rgba(255,255,255,.14);display:flex;flex-direction:column;gap:14px;}
input{padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.16);background:rgba(0,0,0,.45);color:#fff;font-size:14px;outline:none;}
button{padding:10px;border-radius:10px;border:none;background:#f4f4f6;color:#090a0f;font-weight:700;cursor:pointer;}
.err{color:#f87171;font-size:12px;min-height:16px;}</style></head>
<body><form class="card" id="f"><h3 style="margin:0;">android-remote 中继认证</h3>
<div style="font-size:12.5px;color:#989ba6;">请输入你部署在 VPS 上的 RELAY_TOKEN 以访问远程设备。</div>
<input type="password" id="t" placeholder="RELAY_TOKEN" autocomplete="current-password" required />
<button type="submit">登录进入控制台</button><div class="err" id="e"></div></form>
<script>f.onsubmit=async(ev)=>{ev.preventDefault();const r=await fetch('/_relay/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:t.value})});
if(r.ok)location.href='/';else e.textContent='Token 不正确';};</script></body></html>`;

const server = http.createServer((req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);

  if (req.method === "GET" && url.pathname === "/_relay/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: true, agentConnected: Boolean(activeAgent && activeAgent.isOpen()) }));
    return;
  }

  if (req.method === "POST" && url.pathname === "/_relay/login") {
    let raw = "";
    req.on("data", (c) => { raw += c; if (raw.length > 4096) req.destroy(); });
    req.on("end", () => {
      try {
        const { token } = JSON.parse(raw || "{}");
        if (token === RELAY_TOKEN) {
          res.writeHead(200, {
            "Content-Type": "application/json",
            "Set-Cookie": `ar_token=${encodeURIComponent(RELAY_TOKEN)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=2592000`,
          });
          res.end('{"ok":true}');
          return;
        }
      } catch {}
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end('{"ok":false,"error":"Invalid token"}');
    });
    return;
  }

  if (!isAuthorized(req)) {
    const acceptsHtml = (req.headers.accept || "").includes("text/html");
    if (req.method === "GET" && acceptsHtml) {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(LOGIN_HTML);
      return;
    }
    res.writeHead(401, { "Content-Type": "application/json" });
    res.end('{"ok":false,"error":"Unauthorized: missing Bearer RELAY_TOKEN"}');
    return;
  }

  if (!activeAgent || !activeAgent.isOpen()) {
    res.writeHead(503, { "Content-Type": "application/json" });
    res.end('{"ok":false,"error":"Home android-remote agent is offline"}');
    return;
  }

  // Forward HTTP request over the WebSocket tunnel to Home PC
  const reqId = crypto.randomBytes(6).toString("hex");
  const chunks = [];
  let total = 0;
  req.on("data", (c) => {
    total += c.length;
    if (total > 4 * 1024 * 1024) {
      res.writeHead(413);
      res.end();
      req.destroy();
      return;
    }
    chunks.push(c);
  });
  req.on("end", () => {
    const bodyB64 = chunks.length ? Buffer.concat(chunks).toString("base64") : "";
    pendingStreams.set(reqId, { res, started: false });
    activeAgent.sendJson({
      type: "req",
      reqId,
      method: req.method,
      path: `${url.pathname}${url.search}`,
      headers: {
        "content-type": req.headers["content-type"] || "",
        accept: req.headers.accept || "",
      },
      bodyB64,
    });
  });

  const abortTunnelReq = () => {
    if (pendingStreams.has(reqId)) {
      pendingStreams.delete(reqId);
      if (activeAgent && activeAgent.isOpen()) {
        activeAgent.sendJson({ type: "req-abort", reqId });
      }
    }
  };
  res.on("close", () => {
    if (!res.writableEnded) abortTunnelReq();
  });
});

server.on("upgrade", (req, socket, head) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "127.0.0.1"}`);
  const auth = req.headers.authorization || "";
  if (url.pathname !== "/_tunnel" || auth !== `Bearer ${RELAY_TOKEN}`) {
    socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
    socket.destroy();
    return;
  }

  const key = req.headers["sec-websocket-key"];
  if (!key) {
    socket.write("HTTP/1.1 400 Bad Request\r\n\r\n");
    socket.destroy();
    return;
  }

  socket.write(
    "HTTP/1.1 101 Switching Protocols\r\n" +
    "Upgrade: websocket\r\n" +
    "Connection: Upgrade\r\n" +
    `Sec-WebSocket-Accept: ${computeAcceptKey(key)}\r\n\r\n`
  );

  if (activeAgent) {
    try { activeAgent.close(); } catch {}
  }

  const ws = attachWsSocket(socket, {
    masked: false,
    onMessage(payload, opcode) {
      if (opcode === 0x1) {
        let msg;
        try { msg = JSON.parse(payload.toString("utf8")); } catch { return; }
        const entry = pendingStreams.get(msg.reqId);
        if (!entry) return;
        if (msg.type === "res-head") {
          entry.started = true;
          entry.res.writeHead(msg.status || 200, msg.headers || {});
        } else if (msg.type === "res-end") {
          pendingStreams.delete(msg.reqId);
          if (!entry.res.writableEnded) entry.res.end();
        } else if (msg.type === "res-err") {
          pendingStreams.delete(msg.reqId);
          if (!entry.started) entry.res.writeHead(502, { "Content-Type": "application/json" });
          if (!entry.res.writableEnded) entry.res.end(JSON.stringify({ ok: false, error: msg.error || "Upstream error" }));
        }
      } else if (opcode === 0x2 && payload.length > 12) {
        // Binary chunk format: 12-byte ASCII hex reqId + raw stream payload
        const reqId = payload.subarray(0, 12).toString("ascii");
        const entry = pendingStreams.get(reqId);
        if (entry && entry.started && !entry.res.writableEnded) {
          entry.res.write(payload.subarray(12));
        }
      }
    },
    onClose() {
      if (activeAgent === ws) activeAgent = null;
      for (const [, entry] of pendingStreams) {
        if (!entry.res.writableEnded) entry.res.end();
      }
      pendingStreams.clear();
      console.log("[relay] Home agent disconnected");
    },
  });

  activeAgent = ws;
  console.log("[relay] Home agent connected");
  if (head && head.length) socket.emit("data", head);
});

setInterval(() => {
  if (activeAgent && activeAgent.isOpen()) activeAgent.ping();
}, 25_000);

server.listen(PORT, HOST, () => {
  console.log(`android-remote VPS Relay listening on http://${HOST}:${PORT}`);
  console.log(`Tunnel endpoint: ws(s)://<your-domain>/_tunnel`);
});
