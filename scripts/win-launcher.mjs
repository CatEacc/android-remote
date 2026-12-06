#!/usr/bin/env node
// ==============================================================================
// 猫e/acc (CatEacc) · AR远控 (android-remote) Windows 交互式启动器
// GitHub:  https://github.com/CatEacc/android-remote
// Channel: https://t.me/CatCryptoMaster
// ==============================================================================
import net from "node:net";
import readline from "node:readline";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const serverEntry = path.join(rootDir, "server", "index.mjs");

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

function openBrowser(url) {
  if (process.platform === "win32") {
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

  const defaultPort = await pickRandomFreePort();
  console.log("");
  console.log("==================================================");
  console.log("  猫e/acc (CatEacc) · AR远控 (android-remote)");
  console.log("  GitHub:  https://github.com/CatEacc/android-remote");
  console.log("  Channel: https://t.me/CatCryptoMaster");
  console.log("==================================================");
  console.log("");
  console.log(`  默认随机端口: ${defaultPort} (已检测空闲可用)`);
  console.log("  直接按 [回车] 使用随机端口，或输入自定义端口 (1024-65535)");
  console.log("");

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    while (true) {
      const raw = (await ask(rl, `  请输入端口 [默认 ${defaultPort}]: `)).trim();
      const port = raw === "" ? defaultPort : Number(raw);
      if (!Number.isInteger(port) || port < 1024 || port > 65535) {
        console.log("  [提示] 端口必须是 1024 到 65535 之间的整数，请重新输入。");
        continue;
      }
      if (!(await isPortFree(port))) {
        console.log(`  [提示] 端口 ${port} 已被占用，请换一个端口。`);
        continue;
      }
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
  console.log(`  正在启动控制台: ${url}`);
  console.log("  提示: 保持此窗口运行，关闭窗口即停止服务。");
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
      console.log(`\n  服务异常退出 (exit=${code})`);
    }
    process.exit(code ?? 0);
  });
}

main().catch((err) => {
  console.error("启动失败:", err);
  process.exit(1);
});
