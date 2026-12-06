// Where the native client looks for atoll-server. "local" prefers the
// bundled loopback server, then 127.0.0.1:8090; a host is an explicit ws/http
// address. The web build keeps its page origin for "local".
import { Storage, platform, signal } from "nsh";

const KEY = "atoll.server.v1";
// The Android client starts on the same LAN server as the desktop build. Web
// keeps the page origin, and macOS keeps the bundled/loopback default.
const ANDROID_DEFAULT_SERVER = "192.168.1.31:8090";
export const DEFAULT_SERVER = platform.os === "android" ? ANDROID_DEFAULT_SERVER : "local";
export const serverAddress = signal(DEFAULT_SERVER);

export async function loadServerAddress(): Promise<void> {
  try {
    const value = await Storage.getItem(KEY);
    if (value && value.trim()) serverAddress.set(value.trim());
  } catch {
    // Keep the local default.
  }
}

export async function saveServerAddress(value: string): Promise<void> {
  const clean = value.trim() || DEFAULT_SERVER;
  serverAddress.set(clean);
  try {
    await Storage.setItem(KEY, clean);
  } catch {
    // Keep the in-memory choice.
  }
}

function normalize(address: string): string {
  let value = address.trim();
  if (!value) return "";
  if (/^https?:\/\//i.test(value)) value = value.replace(/^http/i, "ws");
  else if (!/^wss?:\/\//i.test(value)) value = `ws://${value}`;
  const url = new URL(value);
  if (!url.pathname || url.pathname === "/") url.pathname = "/api/ws";
  else if (!url.pathname.endsWith("/api/ws")) url.pathname = `${url.pathname.replace(/\/+$/, "")}/api/ws`;
  url.search = "";
  url.hash = "";
  return url.toString();
}

/** The configured WebSocket URL, or null for the local default. */
export function configuredServerUrl(): string | null {
  const value = serverAddress().trim();
  if (!value || value.toLowerCase() === "local" || value.toLowerCase() === "localhost") return null;
  try {
    return normalize(value);
  } catch {
    return null;
  }
}

export function serverDisplayAddress(): string {
  const value = serverAddress().trim();
  return value || DEFAULT_SERVER;
}
