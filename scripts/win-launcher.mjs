#!/usr/bin/env node
// ==============================================================================
// 猫e/acc (CatEacc) · AR远控 (android-remote) Windows 交互式启动器
// GitHub:  https://github.com/CatEacc/android-remote
// Channel: https://t.me/CatCryptoMaster
// ==============================================================================
import net from "node:net";
import fs from "node:fs";
import os from "node:os";
import readline from "node:readline";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, spawnSync } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const serverEntry = path.join(rootDir, "server", "index.mjs");
const configPath = path.join(rootDir, "ar-config.json");

function readSavedPort() {
  try {
    const raw = JSON.parse(fs.readFileSync(configPath, "utf8"));
    const p = Number(raw?.port);
    if (Number.isInteger(p) && p >= 1024 && p <= 65535) return p;
  } catch {}
  return 0;
}

function savePort(port) {
  try {
    fs.writeFileSync(configPath, JSON.stringify({ port }, null, 2) + "\n", "utf8");
  } catch {}
}

const ESC = "\x1b";
const R = `${ESC}[0m`;
const B = `${ESC}[1m`;
const DIM = `${ESC}[2;37m`;
const CYAN = `${ESC}[1;36m`;
const SKY = `${ESC}[38;2;56;189;248m`;
const GREEN = `${ESC}[1;32m`;
const YELLOW = `${ESC}[1;33m`;

function printCatEaccLogo() {
  const stops = [
    [0, 245, 212],
    [0, 187, 249],
    [155, 93, 229],
    [241, 91, 181],
    [255, 94, 91],
    [255, 159, 28],
  ];
  const banner = [
    "   ______      __  ______               ",
    "  / ____/___ _/ /_/ ____/___ ___________",
    " / /   / __ `/ __/ __/ / __ `/ ___/ ___/",
    "/ /___/ /_/ / /_/ /___/ /_/ / /__/ /__  ",
    "\\____/\\__,_/\\__/_____/\\__,_/\\___/\\___/  ",
  ];
  const n = stops.length;
  console.log("");
  for (const line of banner) {
    let out = "  " + B;
    for (let j = 0; j < line.length; j++) {
      const ch = line[j];
      if (ch === " ") {
        out += " ";
        continue;
      }
      const t = Math.min(1, j / 41.0);
      const pos = t * (n - 1);
      const idx = Math.min(n - 2, Math.floor(pos));
      const f = pos - idx;
      const r = Math.round(stops[idx][0] + (stops[idx + 1][0] - stops[idx][0]) * f);
      const g = Math.round(stops[idx][1] + (stops[idx + 1][1] - stops[idx][1]) * f);
      const b = Math.round(stops[idx][2] + (stops[idx + 1][2] - stops[idx][2]) * f);
      out += `${ESC}[38;2;${r};${g};${b}m${ch}`;
    }
    console.log(out + R);
  }
  console.log("");
  console.log(`  ${CYAN}猫e/acc (CatEacc)${R} ${DIM}· AR远控 (android-remote) 绿色免安装版${R}`);
  console.log(`  ${SKY}GitHub:${R}   ${CYAN}https://github.com/CatEacc/android-remote${R}`);
  console.log(`  ${SKY}Channel:${R}  ${CYAN}https://t.me/CatCryptoMaster${R}`);
  console.log(`  ${DIM}──────────────────────────────────────────────────────────${R}`);
  console.log("");
}

function hasFirewallRuleForNode(nodeExe) {
  const res = spawnSync(
    "netsh",
    ["advfirewall", "firewall", "show", "rule", "name=AR-Remote-Node", "verbose"],
    { encoding: "utf8", windowsHide: true }
  );
  if (res.status !== 0) return false;
  const out = (res.stdout || "").toLowerCase();
  if (!out.includes(nodeExe.toLowerCase())) return false;

  // Also ensure Windows did not leave any higher-priority "Action: Block" / "操作: 阻止" rule for this node.exe
  const all = spawnSync(
    "netsh",
    ["advfirewall", "firewall", "show", "rule", "name=all", "dir=in", "verbose"],
    { encoding: "utf8", windowsHide: true, maxBuffer: 16 * 1024 * 1024 }
  );
  if (all.status === 0 && all.stdout) {
    const blocks = all.stdout.split(/(?=Rule Name:|规则名称:|規則名稱:)/i);
    const target = nodeExe.toLowerCase();
    for (const b of blocks) {
      const low = b.toLowerCase();
      if (low.includes(target) && /(?:action\s*:\s*block|操作\s*:\s*(?:阻止|封鎖))/i.test(b)) {
        return false;
      }
    }
  }
  return true;
}

function ensureWindowsFirewall() {
  if (process.platform !== "win32") return;
  const nodeExe = path.resolve(process.execPath);
  const adbExe = path.join(path.dirname(nodeExe), "adb.exe");
  if (hasFirewallRuleForNode(nodeExe)) return;

  console.log(`  ${YELLOW}[防火墙]${R} 检测到防火墙拦截规则，正在清理并放行局域网端口（请在系统弹窗点击 ${GREEN}「是」${R}，仅需一次）...`);
  const escNode = nodeExe.replace(/'/g, "''");
  const escAdb = adbExe.replace(/'/g, "''");
  const inner = [
    `$n = '${escNode}'; $a = '${escAdb}';`,
    `Get-NetFirewallApplicationFilter | Where-Object { $_.Program -ieq $n -or $_.Program -ieq $a } | Get-NetFirewallRule -ErrorAction SilentlyContinue | Remove-NetFirewallRule -ErrorAction SilentlyContinue;`,
    `Remove-NetFirewallRule -DisplayName 'AR-Remote-Node' -ErrorAction SilentlyContinue;`,
    `Remove-NetFirewallRule -DisplayName 'AR-Remote-ADB' -ErrorAction SilentlyContinue;`,
    `New-NetFirewallRule -DisplayName 'AR-Remote-Node' -Direction Inbound -Program $n -Action Allow -Profile Any -Enabled True | Out-Null;`,
    `if (Test-Path $a) { New-NetFirewallRule -DisplayName 'AR-Remote-ADB' -Direction Inbound -Program $a -Action Allow -Profile Any -Enabled True | Out-Null }`,
  ].join(" ");
  const encoded = Buffer.from(inner, "utf16le").toString("base64");
  const psCmd = `Start-Process powershell -Verb RunAs -Wait -WindowStyle Hidden -ArgumentList '-NoProfile','-EncodedCommand','${encoded}'`;

  const res = spawnSync("powershell", ["-NoProfile", "-Command", psCmd], {
    stdio: "ignore",
    windowsHide: true,
  });

  if (res.status === 0 && hasFirewallRuleForNode(nodeExe)) {
    console.log(`  ${GREEN}[成功]${R} 已清理旧拦截并放行 Windows 防火墙，手机同一 Wi-Fi 扫码即可直连。`);
  } else {
    console.log(`  ${DIM}[提示] 未放行防火墙，局域网手机可能无法连入，本机仍可正常使用。${R}`);
  }
  console.log("");
}

function isPortFree(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.unref();
    srv.once("error", () => resolve(false));
    srv.listen(port, "0.0.0.0", () => {
      srv.close(() => resolve(true));
    });
  });
}

async function pickRandomFreePort() {
  for (let i = 0; i < 20; i++) {
    const candidate = 18000 + Math.floor(Math.random() * 40000);
    if (await isPortFree(candidate)) return candidate;
  }
  return 8787;
}

function ask(rl, prompt) {
  return new Promise((resolve) => rl.question(prompt, resolve));
}

function findChromiumAppBinary() {
  const candidates = [
    path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "Microsoft", "Edge", "Application", "msedge.exe"),
    path.join(process.env["ProgramFiles"] || "C:\\Program Files", "Microsoft", "Edge", "Application", "msedge.exe"),
    path.join(process.env["ProgramFiles"] || "C:\\Program Files", "Google", "Chrome", "Application", "chrome.exe"),
    path.join(process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)", "Google", "Chrome", "Application", "chrome.exe"),
    path.join(process.env["LOCALAPPDATA"] || "", "Google", "Chrome", "Application", "chrome.exe"),
  ];
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  return null;
}

function openBrowser(url) {
  if (process.platform === "win32") {
    const bin = findChromiumAppBinary();
    if (bin) {
      const profileDir = path.join(os.tmpdir(), "ar-remote-desktop-profile");
      spawn(
        bin,
        [
          `--app=${url}`,
          "--window-size=1180,760",
          `--user-data-dir=${profileDir}`,
          "--disable-extensions",
          "--no-first-run",
          "--no-default-browser-check",
        ],
        { detached: true, stdio: "ignore" }
      ).unref();
      return;
    }
    spawn("cmd", ["/c", "start", "", url], { detached: true, stdio: "ignore" }).unref();
  } else if (process.platform === "darwin") {
    spawn("open", [url], { detached: true, stdio: "ignore" }).unref();
  } else {
    spawn("xdg-open", [url], { detached: true, stdio: "ignore" }).unref();
  }
}

async function choosePort() {
  if (process.env.AR_PORT) {
    const envPort = Number(process.env.AR_PORT);
    if (Number.isInteger(envPort) && envPort >= 1024 && envPort <= 65535) {
      return envPort;
    }
  }

  printCatEaccLogo();
  ensureWindowsFirewall();

  const saved = readSavedPort();
  let defaultPort = 0;
  let portHint = "";
  if (saved && (await isPortFree(saved))) {
    defaultPort = saved;
    portHint = `(已记住上次端口，手机 App 无需重新扫码)`;
  } else {
    defaultPort = await pickRandomFreePort();
    portHint = `(已检测空闲可用，确认后自动记住)`;
  }
  console.log(`  默认端口: ${GREEN}${defaultPort}${R} ${DIM}${portHint}${R}`);
  console.log(`  直接按 ${YELLOW}[回车]${R} 启动，或输入自定义端口 ${DIM}(1024-65535)${R}`);
  console.log("");

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    while (true) {
      const raw = (await ask(rl, `  请输入端口 [默认 ${defaultPort}]: `)).trim();
      const port = raw === "" ? defaultPort : Number(raw);
      if (!Number.isInteger(port) || port < 1024 || port > 65535) {
        console.log(`  ${YELLOW}[提示]${R} 端口必须是 1024 到 65535 之间的整数，请重新输入。`);
        continue;
      }
      if (!(await isPortFree(port))) {
        console.log(`  ${YELLOW}[提示]${R} 端口 ${port} 已被占用，请换一个端口。`);
        continue;
      }
      savePort(port);
      return port;
    }
  } finally {
    rl.close();
  }
}

async function main() {
  const port = await choosePort();
  const url = `http://127.0.0.1:${port}`;
  console.log("");
  console.log(`  ${GREEN}[启动]${R} 控制台地址: ${CYAN}${url}${R}`);
  console.log(`  ${DIM}提示: 保持此窗口运行，关闭窗口即停止服务。${R}`);
  console.log("");

  const child = spawn(process.execPath, [serverEntry, "--host", "0.0.0.0", "--port", String(port)], {
    cwd: rootDir,
    stdio: ["inherit", "pipe", "inherit"],
    env: process.env,
  });

  let opened = false;
  child.stdout.on("data", (chunk) => {
    process.stdout.write(chunk);
    if (!opened && chunk.toString("utf8").includes("listening on")) {
      opened = true;
      openBrowser(url);
    }
  });

  child.on("exit", (code) => {
    if (code && code !== 0) {
      console.log(`\n  ${YELLOW}服务异常退出 (exit=${code})${R}`);
    }
    process.exit(code ?? 0);
  });
}

main().catch((err) => {
  console.error("启动失败:", err);
  process.exit(1);
});
