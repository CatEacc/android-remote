# 自建 VPS 加密中继部署教程（跨网远程控手机）

当电脑和手机在家里、而你在公司或外出时，可以通过自己的一台 VPS 搭建加密中继，使用任意浏览器或 VPS 上的 AI 工具安全操控家里的手机。

## 架构说明

```text
外出浏览器 / VPS 上的 Claude Code
   |  HTTPS / WSS + RELAY_TOKEN 认证
   v
你的 VPS (relay/relay-server.mjs + Caddy/Nginx TLS)
   ^  单条加密出站长连接 wss://your-domain/_tunnel（家里无需公网 IP）
   |
家里电脑 (relay/relay-client.mjs -> http://127.0.0.1:8787) -> Android 手机
```

## 第 1 步：在 VPS 上启动中继服务端

需要 Node.js 20+（零第三方依赖）：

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

## 第 2 步：在家里电脑启动出站连接

保持本机 `npm start`（`127.0.0.1:8787`）运行，再开一个终端启动中继客户端：

```powershell
$env:RELAY_URL = "wss://remote.yourdomain.com/_tunnel"
$env:RELAY_TOKEN = "换成你的高强度密钥"
node relay/relay-client.mjs
```

## 第 3 步：随时随地远程访问

- **浏览器远程操控**：打开 `https://remote.yourdomain.com`，输入 `RELAY_TOKEN` 登录即可看到 60 FPS 画面、音频转发与应用抽屉。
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
