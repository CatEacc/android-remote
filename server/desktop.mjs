// CatEacc/android-remote | https://github.com/CatEacc/android-remote | Channel: https://t.me/CatCryptoMaster
/**
 * Unified Cross-Platform Desktop Remote Engine (Windows / Linux Ubuntu-Debian / macOS).
 */
import * as winDesktop from "./win-desktop.mjs";
import * as linuxDesktop from "./linux-desktop.mjs";
import * as macDesktop from "./mac-desktop.mjs";

function backend() {
  if (process.platform === "win32") return winDesktop;
  if (process.platform === "darwin") return macDesktop;
  if (process.platform === "linux") return linuxDesktop;
  return null;
}

export function isDesktopSupported() {
  if (process.platform === "win32") return winDesktop.isWindowsDesktopSupported();
  if (process.platform === "darwin") return macDesktop.isMacDesktopSupported();
  if (process.platform === "linux") return linuxDesktop.isLinuxDesktopSupported();
  return false;
}

export function getDesktopDevice() {
  if (process.platform === "win32") return winDesktop.getWindowsDesktopDevice();
  if (process.platform === "darwin") return macDesktop.getMacDesktopDevice();
  if (process.platform === "linux") return linuxDesktop.getLinuxDesktopDevice();
  return null;
}

export function spawnDesktopH264(opts) {
  const b = backend();
  return b ? b.spawnDesktopH264(opts) : null;
}

export function captureDesktopJpeg(maxWidth, quality) {
  const b = backend();
  if (!b) throw new Error("Unsupported desktop platform");
  return b.captureDesktopJpeg(maxWidth, quality);
}

export function desktopClick(x, y, opts) {
  const b = backend();
  if (!b) throw new Error("Unsupported desktop platform");
  return b.desktopClick(x, y, opts);
}

export function desktopMove(x, y) {
  const b = backend();
  if (!b) throw new Error("Unsupported desktop platform");
  return b.desktopMove(x, y);
}

export function desktopDrag(x1, y1, x2, y2) {
  const b = backend();
  if (!b) throw new Error("Unsupported desktop platform");
  return b.desktopDrag(x1, y1, x2, y2);
}

export function desktopScroll(x, y, delta) {
  const b = backend();
  if (!b) throw new Error("Unsupported desktop platform");
  return b.desktopScroll(x, y, delta);
}

export function desktopCombo(keys) {
  const b = backend();
  if (!b) throw new Error("Unsupported desktop platform");
  return b.desktopCombo(keys);
}

export function desktopKey(name) {
  const b = backend();
  if (!b) throw new Error("Unsupported desktop platform");
  return b.desktopKey(name);
}

export function desktopTypeText(text) {
  const b = backend();
  if (!b) throw new Error("Unsupported desktop platform");
  return b.desktopTypeText(text);
}

export function desktopClipboardGet() {
  const b = backend();
  if (!b || !b.desktopClipboardGet) return Promise.resolve("");
  return b.desktopClipboardGet();
}

export function desktopClipboardSet(text) {
  const b = backend();
  if (!b || !b.desktopClipboardSet) return Promise.resolve();
  return b.desktopClipboardSet(text);
}

export function desktopListWindows() {
  const b = backend();
  if (!b || !b.desktopListWindows) return Promise.resolve([]);
  return b.desktopListWindows();
}

export function desktopFocusWindow(hwnd, opts) {
  const b = backend();
  if (!b || !b.desktopFocusWindow) return Promise.resolve();
  return b.desktopFocusWindow(hwnd, opts);
}

export function desktopRestoreWindows() {
  const b = backend();
  if (!b || !b.desktopRestoreWindows) return Promise.resolve(0);
  return b.desktopRestoreWindows();
}

export function desktopListScreens() {
  const b = backend();
  if (!b || !b.desktopListScreens) return Promise.resolve([]);
  return b.desktopListScreens();
}

export function desktopSelectScreen(idx) {
  const b = backend();
  if (!b || !b.desktopSelectScreen) return Promise.resolve(null);
  return b.desktopSelectScreen(idx);
}

export function desktopSetViewport(opts) {
  const b = backend();
  if (!b || !b.desktopSetViewport) return Promise.resolve({ enabled: false });
  return b.desktopSetViewport(opts);
}

export function desktopLaunchApp(appKey) {
  const b = backend();
  if (!b || !b.desktopLaunchApp) return Promise.resolve();
  return b.desktopLaunchApp(appKey);
}

export function desktopSetResolution(width, height) {
  const b = backend();
  if (!b || !b.desktopSetResolution) return Promise.resolve({ width: 0, height: 0 });
  return b.desktopSetResolution(width, height);
}

export function desktopSetMute(mute) {
  const b = backend();
  if (!b) return Promise.resolve();
  return b.desktopSetMute(mute);
}

export function desktopPower(action) {
  const b = backend();
  if (!b) return Promise.resolve();
  return b.desktopPower(action);
}

export function warmupDesktopHelper() {
  const b = backend();
  if (b && b.warmupDesktopHelper) b.warmupDesktopHelper();
}

export function shutdownDesktopHelper() {
  const b = backend();
  if (b && b.shutdownDesktopHelper) b.shutdownDesktopHelper();
}
