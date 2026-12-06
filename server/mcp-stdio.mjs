#!/usr/bin/env node
// CatEacc/android-remote | https://github.com/CatEacc/android-remote | Channel: https://t.me/CatCryptoMaster
/**
 * android-remote MCP Stdio Bridge
 * Forwards JSON-RPC 2.0 lines from stdin to a running android-remote HTTP server (/mcp).
 */

import readline from "node:readline";

const BASE_URL = (process.env.ANDROID_REMOTE_URL || "http://127.0.0.1:8787").replace(/\/+$/, "");

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });

rl.on("line", async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let req;
  try {
    req = JSON.parse(trimmed);
  } catch {
    return;
  }

  try {
    const res = await fetch(`${BASE_URL}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
    });
    if (res.status === 204) return;
    const text = await res.text();
    if (text.trim()) process.stdout.write(text.trim() + "\n");
  } catch (err) {
    if (req.id !== undefined) {
      const out = {
        jsonrpc: "2.0",
        id: req.id,
        error: { code: -32000, message: `Cannot reach android-remote server at ${BASE_URL}: ${err?.message || err}` },
      };
      process.stdout.write(JSON.stringify(out) + "\n");
    }
  }
});
