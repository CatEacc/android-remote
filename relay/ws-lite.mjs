// CatEacc/android-remote | https://github.com/CatEacc/android-remote | Channel: https://t.me/CatCryptoMaster
/**
 * Minimal zero-dependency RFC 6455 WebSocket framing & handshake helper (Node.js 20+).
 * Used by android-remote VPS Relay Server and Home Agent Client.
 */

import crypto from "node:crypto";
import http from "node:http";
import https from "node:https";

const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

export function computeAcceptKey(secKey) {
  return crypto.createHash("sha1").update(secKey + WS_GUID).digest("base64");
}

export function encodeFrame(payloadBuf, opcode = 0x2, masked = false) {
  const len = payloadBuf.length;
  let headerLen = 2;
  if (len >= 126 && len < 65536) headerLen += 2;
  else if (len >= 65536) headerLen += 8;
  const maskLen = masked ? 4 : 0;

  const frame = Buffer.allocUnsafe(headerLen + maskLen + len);
  frame[0] = 0x80 | (opcode & 0x0f);
  const maskBit = masked ? 0x80 : 0x00;

  let offset = 2;
  if (len < 126) {
    frame[1] = maskBit | len;
  } else if (len < 65536) {
    frame[1] = maskBit | 126;
    frame.writeUInt16BE(len, 2);
    offset = 4;
  } else {
    frame[1] = maskBit | 127;
    frame.writeBigUInt64BE(BigInt(len), 2);
    offset = 10;
  }

  if (masked) {
    const mask = crypto.randomBytes(4);
    mask.copy(frame, offset);
    offset += 4;
    for (let i = 0; i < len; i++) {
      frame[offset + i] = payloadBuf[i] ^ mask[i & 3];
    }
  } else {
    payloadBuf.copy(frame, offset);
  }
  return frame;
}

export function attachWsSocket(socket, { masked = false, onMessage, onClose }) {
  let buf = Buffer.alloc(0);
  let closed = false;

  const sendRaw = (payload, opcode = 0x2) => {
    if (closed || socket.destroyed) return;
    const b = Buffer.isBuffer(payload) ? payload : Buffer.from(payload, "utf8");
    socket.write(encodeFrame(b, opcode, masked));
  };

  const sendJson = (obj) => sendRaw(Buffer.from(JSON.stringify(obj), "utf8"), 0x1);
  const sendBinary = (bin) => sendRaw(bin, 0x2);

  socket.on("data", (chunk) => {
    buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
    while (buf.length >= 2) {
      const b0 = buf[0];
      const b1 = buf[1];
      const opcode = b0 & 0x0f;
      const isMasked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (buf.length < 4) return;
        payloadLen = buf.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (buf.length < 10) return;
        payloadLen = Number(buf.readBigUInt64BE(2));
        offset = 10;
      }

      const maskBytes = isMasked ? 4 : 0;
      if (buf.length < offset + maskBytes + payloadLen) return;

      let payload = buf.subarray(offset + maskBytes, offset + maskBytes + payloadLen);
      if (isMasked) {
        const mask = buf.subarray(offset, offset + 4);
        const unmasked = Buffer.allocUnsafe(payloadLen);
        for (let i = 0; i < payloadLen; i++) unmasked[i] = payload[i] ^ mask[i & 3];
        payload = unmasked;
      } else {
        payload = Buffer.from(payload);
      }

      buf = buf.subarray(offset + maskBytes + payloadLen);

      if (opcode === 0x8) {
        closed = true;
        socket.end();
        onClose?.();
        return;
      } else if (opcode === 0x9) {
        sendRaw(payload, 0xa); // Pong
      } else if (opcode === 0x1 || opcode === 0x2) {
        onMessage?.(payload, opcode);
      }
    }
  });

  const handleEnd = () => {
    if (closed) return;
    closed = true;
    onClose?.();
  };
  socket.on("close", handleEnd);
  socket.on("error", handleEnd);

  return {
    sendJson,
    sendBinary,
    ping: () => sendRaw(Buffer.alloc(0), 0x9),
    close: () => {
      if (!closed) {
        closed = true;
        try { socket.end(); } catch {}
      }
    },
    isOpen: () => !closed && !socket.destroyed,
  };
}

export function connectWsClient(wsUrl, { headers = {}, onOpen, onMessage, onClose, onError }) {
  const u = new URL(wsUrl);
  const isTls = u.protocol === "wss:" || u.protocol === "https:";
  const mod = isTls ? https : http;
  const key = crypto.randomBytes(16).toString("base64");

  const req = mod.request({
    hostname: u.hostname,
    port: u.port || (isTls ? 443 : 80),
    path: `${u.pathname}${u.search}`,
    method: "GET",
    headers: {
      Connection: "Upgrade",
      Upgrade: "websocket",
      "Sec-WebSocket-Version": "13",
      "Sec-WebSocket-Key": key,
      ...headers,
    },
  });

  req.on("upgrade", (res, socket, head) => {
    const expected = computeAcceptKey(key);
    if (res.headers["sec-websocket-accept"] !== expected) {
      socket.destroy();
      onError?.(new Error("Invalid WebSocket accept key"));
      return;
    }
    const ws = attachWsSocket(socket, { masked: true, onMessage, onClose });
    if (head && head.length) socket.emit("data", head);
    onOpen?.(ws);
  });

  req.on("response", (res) => {
    onError?.(new Error(`WebSocket upgrade rejected with HTTP ${res.statusCode}`));
  });
  req.on("error", (err) => onError?.(err));
  req.end();
}
