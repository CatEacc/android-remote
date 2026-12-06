#!/usr/bin/env node
// CatEacc/android-remote | https://github.com/CatEacc/android-remote | Channel: https://t.me/CatCryptoMaster
/**
 * android-remote Home Relay Client (Zero Dependencies, Node.js 20+ ESM)
 *
 * Connects your local android-remote (http://127.0.0.1:8787) outbound to your self-hosted VPS Relay:
 *   RELAY_URL="wss://remote.example.com/_tunnel" RELAY_TOKEN="your-strong-secret" node relay/relay-client.mjs
 */

import http from "node:http";
import { connectWsClient } from "./ws-lite.mjs";

const RELAY_URL = (process.env.RELAY_URL || "").trim();
const RELAY_TOKEN = (process.env.RELAY_TOKEN || "").trim();
const LOCAL_BASE = (process.env.LOCAL_URL || "http://127.0.0.1:8787").replace(/\/$/, "");
const LOCAL_TOKEN = (process.env.ANDROID_REMOTE_TOKEN || "").trim();

if (!RELAY_URL || !RELAY_TOKEN) {
  console.error("Usage: RELAY_URL=wss://your-vps/_tunnel RELAY_TOKEN=secret node relay/relay-client.mjs");
  process.exit(1);
}

const activeLocalReqs = new Map(); // reqId -> http.ClientRequest

function handleTunnelRequest(ws, msg) {
  const { reqId, method, path, headers, bodyB64 } = msg;
  const target = new URL(path || "/", LOCAL_BASE);
  const reqHeaders = {};
  if (headers?.["content-type"]) reqHeaders["content-type"] = headers["content-type"];
  if (headers?.accept) reqHeaders.accept = headers.accept;
  if (LOCAL_TOKEN) reqHeaders.authorization = `Bearer ${LOCAL_TOKEN}`;

  const bodyBuf = bodyB64 ? Buffer.from(bodyB64, "base64") : null;
  if (bodyBuf && bodyBuf.length) reqHeaders["content-length"] = String(bodyBuf.length);

  const localReq = http.request(
    {
      hostname: target.hostname,
      port: target.port || 80,
      path: `${target.pathname}${target.search}`,
      method: method || "GET",
      headers: reqHeaders,
    },
    (localRes) => {
      const safeHeaders = {};
      for (const k of ["content-type", "cache-control", "x-accel-buffering"]) {
        if (localRes.headers[k]) safeHeaders[k] = localRes.headers[k];
      }
      ws.sendJson({ type: "res-head", reqId, status: localRes.statusCode || 200, headers: safeHeaders });
      const idBuf = Buffer.from(reqId, "ascii");
      localRes.on("data", (chunk) => {
        if (!ws.isOpen()) {
          localReq.destroy();
          return;
        }
        ws.sendBinary(Buffer.concat([idBuf, chunk]));
      });
      localRes.on("end", () => {
        activeLocalReqs.delete(reqId);
        ws.sendJson({ type: "res-end", reqId });
      });
      localRes.on("error", (err) => {
        activeLocalReqs.delete(reqId);
        ws.sendJson({ type: "res-err", reqId, error: err.message });
      });
    },
  );

  localReq.on("error", (err) => {
    activeLocalReqs.delete(reqId);
    ws.sendJson({ type: "res-err", reqId, error: err.message });
  });

  activeLocalReqs.set(reqId, localReq);
  if (bodyBuf && bodyBuf.length) localReq.write(bodyBuf);
  localReq.end();
}

let currentWs = null;
function start() {
  console.log(`[relay-client] Connecting to ${RELAY_URL} ...`);
  connectWsClient(RELAY_URL, {
    headers: { Authorization: `Bearer ${RELAY_TOKEN}` },
    onOpen(ws) {
      currentWs = ws;
      console.log(`[relay-client] Tunnel established -> ${LOCAL_BASE}`);
    },
    onMessage(payload, opcode) {
      if (opcode !== 0x1 || !currentWs) return;
      let msg;
      try { msg = JSON.parse(payload.toString("utf8")); } catch { return; }
      if (msg.type === "req") {
        handleTunnelRequest(currentWs, msg);
      } else if (msg.type === "req-abort") {
        const r = activeLocalReqs.get(msg.reqId);
        if (r) {
          activeLocalReqs.delete(msg.reqId);
          try { r.destroy(); } catch {}
        }
      }
    },
    onClose() {
      currentWs = null;
      for (const [, r] of activeLocalReqs) { try { r.destroy(); } catch {} }
      activeLocalReqs.clear();
      console.log("[relay-client] Disconnected. Reconnecting in 3s...");
      setTimeout(start, 3000);
    },
    onError(err) {
      currentWs = null;
      console.error(`[relay-client] Error: ${err.message}. Retrying in 3s...`);
      setTimeout(start, 3000);
    },
  });
}

start();
