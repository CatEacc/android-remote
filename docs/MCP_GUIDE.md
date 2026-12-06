# AI MCP 接入详细教程（AR远控 / android-remote）

`AR远控` 内置标准 **Model Context Protocol (MCP 2024-11-05)** 服务端，支持 **Streamable HTTP** 与 **Stdio** 两种接入方式。配置完成后，你可以让 **Antigravity、Claude Code、Cursor、Windsurf、Cline** 等 AI Agent 直接“看见”并操作你的 Android 真机。

---

## 一、前置准备

1. **启动桌面端**：
   - Windows 绿色包用户：直接双击 **`AR远控.exe`**（运行后会自动记住固定端口在 `ar-config.json`）。
   - 源码用户：执行 `npm start`（默认端口 `8787`）。
2. **连接一台 Android 真机**：
   - 手机开启「开发者选项 -> USB 调试 / 无线调试」，插 USB 线或无线扫码配对；确认 `AR远控` 左侧 **已连设备** 中已出现你的手机。
3. **一键获取本机准确配置**：
   - 在 `AR远控` 左侧栏点击 **「AI MCP / 日志」**，软件已自动生成带有你当前本机端口的完整 JSON，点击 **「复制 JSON」** 即可。

---

## 二、方式 A：Streamable HTTP 直连（推荐，零路径配置）

绝大多数现代 AI 客户端都支持 HTTP MCP，直接粘贴到配置文件即可（把 `你的端口` 替换为 `AR远控` 界面显示的端口号，如 `57486` 或 `8787`）：

```json
{
  "mcpServers": {
    "android-remote": {
      "url": "http://127.0.0.1:你的端口/mcp"
    }
  }
}
```

### 各主流客户端配置入口

1. **Antigravity**：
   - 在 MCP 配置文件（`mcp_config.json`）的 `mcpServers` 节点中加入上方 `android-remote` 配置，保存后刷新 MCP 服务器即可看到 10 个工具。
2. **Claude Code（命令行一行完成）**：
   ```bash
   claude mcp add --transport http android-remote http://127.0.0.1:你的端口/mcp
   ```
3. **Cursor**：
   - 打开 `Settings -> Tools & Integrations -> MCP Servers -> Add Custom MCP`，粘贴上方 JSON 并保存。
4. **Windsurf / Cline**：
   - 在 MCP 设置中点击编辑 `mcp_config.json`，加入上方条目后重启/刷新 MCP 即可。

> 若开启了环境变量 `ANDROID_REMOTE_TOKEN` 或通过公网域名远程调用 MCP，可在配置中增加 HTTP 请求头：
> ```json
> "headers": { "Authorization": "Bearer 你的访问密钥" }
> ```

---

## 三、方式 B：Stdio 模式（兼容仅支持命令行 MCP 的客户端）

如果客户端不支持 `url` 字段，可使用内置桥接脚本 `server/mcp-stdio.mjs`：

```json
{
  "mcpServers": {
    "android-remote": {
      "command": "D:/android-remote-win-x64/bin/node.exe",
      "args": ["D:/android-remote-win-x64/server/mcp-stdio.mjs"],
      "env": {
        "ANDROID_REMOTE_URL": "http://127.0.0.1:你的端口/mcp"
      }
    }
  }
}
```

*(macOS / Linux 或已全局安装 Node.js 的环境，可将 `command` 直接写为 `"node"`。)*

---

## 四、内置 10 个 MCP 工具全览

| 工具名 | 参数示例 | 作用 |
| :--- | :--- | :--- |
| `list_devices` | `{}` | 列出当前在线的 Android 真机 ID、机型与屏幕分辨率 |
| `list_apps` | `{"deviceId": "..."}` | 获取手机已安装第三方应用的包名与名称 |
| `launch_app` | `{"packageName": "com.android.settings"}` | 按包名直接拉起指定 App |
| `dump_ui_tree` | `{"deviceId": "..."}` | 导出当前界面 UI 控件树（文本、描述、资源 ID 与精确中心坐标 `cx, cy`） |
| `screenshot` | `{"deviceId": "..."}` | 截取当前真机 PNG 画面供多模态大模型视觉识别 |
| `tap` | `{"x": 540, "y": 1200}` | 点击指定像素坐标 |
| `swipe` | `{"x1": 540, "y1": 1800, "x2": 540, "y2": 600, "durationMs": 260}` | 模拟手指滑动（起点与终点相同时为长按） |
| `type_text` | `{"text": "hello"}` | 向当前聚焦输入框输入文本 |
| `press_key` | `{"key": "BACK"}` | 发送系统按键（`HOME` / `BACK` / `ENTER` / `APP_SWITCH` / `DEL` 等） |
| `get_logcat` | `{"lines": 80, "filter": "Exception"}` | 读取真机最近日志，支持关键字过滤，适合 App 调试排错 |

---

## 五、实战 Prompt 示例

1. **自动化巡检**：
   > “调用 `list_devices` 确认手机在线，用 `launch_app` 打开设置，再用 `dump_ui_tree` 和 `screenshot` 检查当前 Wi-Fi 连接状态。”
2. **UI 回归测试与抓错**：
   > “打开目标 App，先 `dump_ui_tree` 找到「登录」按钮的 `cx, cy` 坐标并 `tap` 点击，等待 2 秒后 `screenshot` 核对页面，并用 `get_logcat` 检查是否有崩溃异常。”
3. **配合熄屏后台运行**：
   > 在 `AR远控` 界面点一下 **「仅息屏」**，手机实体屏保持熄灭省电防窥，AI 依然可以通过 MCP 正常截屏和操控。

---

## 六、常见问题排查

- **MCP 显示连接失败 / Connection refused**：确认 `AR远控.exe` 正在运行（右下角托盘有 AR 图标），且 `url` 中的端口号与 `AR远控 -> AI MCP / 日志` 中显示的端口一致。
- **`list_devices` 只返回 Demo 模拟机**：说明当前电脑尚未连入实体手机，请检查手机 USB 调试或无线调试开关是否开启。
