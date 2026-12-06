# 跨网远程控手机教程（Tailscale 免费 P2P 打洞 + 自建 VPS 加密中继）

当手机在家里、而你在公司或外出时，提供两种零广告、不限速的跨网操控方案，按需任选：

---

## 方案 A：Tailscale 免费 P2P 打洞直连（推荐，零 VPS 流量费，60 FPS 原画拉满）

适合不想买 VPS 或想跑满 8 Mbps 原画 60 FPS 的场景：

1. 在 **家里电脑** 和 **随身手机 / 笔记本** 上安装免费版 [Tailscale](https://tailscale.com/) 并登录同一个账号。
2. 家里电脑启动 `android-remote`（开放 Tailscale 虚拟网段访问并设置密码）：
   ```powershell
   $env:ANDROID_REMOTE_TOKEN = "换成你的高强度密码"
   node server/index.mjs --host 0.0.0.0 --port 8787
   ```
3. 查看家里电脑的 Tailscale IP（例如 `100.88.x.x`）。
4. 在外面用 **随身手机（装 `android-remote.apk` 或直接用浏览器）** 访问 `http://100.88.x.x:8787`，即可直接走加密 P2P 隧道以 60 FPS 原画操控家里手机。

---

## 方案 B：自建 VPS 加密中继（无需安装 Tailscale，浏览器打开域名即控）

```text
外出浏览器 / android-remote.apk / VPS 上的 AI 工具
   |  HTTPS / WSS + RELAY_TOKEN 认证
   v
你的 VPS (relay/relay-server.mjs + Caddy/Nginx TLS)
   ^  单条加密出站长连接 wss://your-domain/_tunnel（家里无需公网 IP）
   |
家里电脑 (relay/relay-client.mjs -> http://127.0.0.1:8787) 或 手机被控模式 -> Android 手机
```

### 第 1 步：在 VPS 上启动中继服务端

```bash
git clone https://github.com/CatEacc/android-remote.git
cd android-remote
RELAY_TOKEN="换成你的高强度密钥" PORT=8788 HOST=127.0.0.1 node relay/relay-server.mjs
```

配合 Caddy 反代自动签发 HTTPS 证书（`/etc/caddy/Caddyfile`）：

```caddy
remote.yourdomain.com {
    reverse_proxy 127.0.0.1:8788
}
```

### 第 2 步：在家里电脑（或手机端 App 切到「被控模式」）连上中继

```powershell
$env:RELAY_URL = "wss://remote.yourdomain.com/_tunnel"
$env:RELAY_TOKEN = "换成你的高强度密钥"
node relay/relay-client.mjs
```

### 第 3 步：随时随地远程访问

- **浏览器 / `android-remote.apk` 主控模式**：打开 `https://remote.yourdomain.com`，输入 `RELAY_TOKEN` 即可远程操控。
- **VPS 上的 Claude Code 远程操控家里手机**：
  ```json
  {
    "mcpServers": {
      "android-remote": {
        "url": "https://remote.yourdomain.com/mcp",
        "headers": {
          "Authorization": "Bearer 换成你的高强度密钥"
        }
      }
    }
  }
  ```
