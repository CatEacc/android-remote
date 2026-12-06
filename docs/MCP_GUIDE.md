# AI MCP 接入通用教程（android-remote）

`android-remote` 内置标准 **Model Context Protocol (MCP 2024-11-05)** 服务端，启动服务后即可让 Claude Code、Cursor、Antigravity、Windsurf、Cline 等任意支持 MCP 的 AI 客户端直接查看并操控 Android 真机。

## 前置准备

1. 启动 `android-remote`：
   ```bash
   npm start
   ```
2. 打开 `http://127.0.0.1:8787`，确认左上角已连接上你的 Android 设备（USB 或无线扫码配对）。

---

## 方式 A：Streamable HTTP 直连（推荐）

绝大多数现代 AI 客户端都支持 HTTP MCP，零路径配置、复制即用：

```json
{
  "mcpServers": {
    "android-remote": {
      "url": "http://127.0.0.1:8787/mcp"
    }
  }
}
```

### 各主流客户端配置入口

- **Claude Code（命令行一行搞定）**：
  ```bash
  claude mcp add --transport http android-remote http://127.0.0.1:8787/mcp
  ```
- **Cursor**：`Settings -> Tools & Integrations -> MCP Servers -> Add Custom MCP`，粘贴上方 JSON。
- **Antigravity / Windsurf / Cline**：在 MCP 配置文件（`mcp_config.json`）的 `mcpServers` 中加入上方 `android-remote` 条目。

---

## 方式 B：Stdio 模式（兼容旧版或仅支持命令行 MCP 的客户端）

如果客户端不支持 HTTP `url` 字段，可使用内置的 `server/mcp-stdio.mjs` 桥接脚本（将 `/path/to/android-remote` 替换为你本机的绝对路径）：

```json
{
  "mcpServers": {
    "android-remote": {
      "command": "node",
      "args": ["/path/to/android-remote/server/mcp-stdio.mjs"]
    }
  }
}
```

> 说明：Stdio 桥接会自动转发到 `http://127.0.0.1:8787/mcp`（可通过环境变量 `ANDROID_REMOTE_URL` 和 `ANDROID_REMOTE_TOKEN` 自定义地址与鉴权密钥）。

---

## 内置 10 个 MCP 工具一览

| 工具名 | 作用 |
| --- | --- |
| `list_devices` | 列出当前在线的所有 Android 设备与分辨率 |
| `list_apps` | 列出设备已安装的应用包名与本地化名称 |
| `launch_app` | 按包名直接启动指定 App |
| `dump_ui_tree` | 读取当前页面 UI 控件树（精确文字、描述、资源 ID 与中心坐标 `cx, cy`） |
| `screenshot` | 截取当前屏幕 PNG 图像供多模态模型查看 |
| `tap` | 点击指定像素坐标 `(x, y)` |
| `swipe` | 从 `(x1, y1)` 滑动到 `(x2, y2)`（原点相等即为长按） |
| `type_text` | 向当前聚焦输入框发送文本 |
| `press_key` | 发送系统按键（`HOME` / `BACK` / `ENTER` / `RECENTS` / `DEL` 等） |
| `get_logcat` | 读取最近日志，支持按关键字过滤，用于 App 崩溃与接口调试 |

## 推荐 Prompt 示例

- “先用 `list_apps` 找到设置，打开后用 `dump_ui_tree` 帮我检查当前网络状态。”
- “打开指定 App，进入登录页后用 `screenshot` 和 `dump_ui_tree` 核对页面布局，再用 `get_logcat` 检查有没有异常报错。”
