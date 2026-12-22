// Optional local atoll-server packaged beside the native app.
//
// `package.sh --bundle-server` copies the host binary and a tiny web dir into
// the app bundle. When present, the client starts it on a random loopback port
// and talks to it over WebSocket, instead of the LAN host in rpc.ts. Without
// the bundle nothing changes: `bundledServerUrl` resolves to null and the
// normal server URL is used.
import { Application, isAvailable } from "nsh/desktop";
import type { ChildProcess } from "process";

let child: ChildProcess | null = null;
let starting: Promise<string | null> | null = null;

function bundleRoot(): string | null {
  const url = import.meta.url;
  if (!url.startsWith("file:")) return null;
  let path = url.startsWith("file://") ? url.slice(7) : url.slice(5);
  try {
    path = decodeURIComponent(path);
  } catch {
    return null;
  }
  path = path.replace(/\\/g, "/");
  // `file:///C:/…` on Windows leaves a leading slash before the drive.
  if (/^\/[A-Za-z]:\//.test(path)) path = path.slice(1);
  const bundle = path.lastIndexOf("/");
  if (bundle < 0) return null;
  const nshDir = path.slice(0, bundle);
  const root = nshDir.slice(0, nshDir.lastIndexOf("/"));
  if (!root) return null;
  return process.platform === "windows" ? root.replace(/\//g, "\\") : root;
}

async function startBundledServer(): Promise<string | null> {
  if (typeof process === "undefined" || !process.spawn || !process.dataDir) return null;
  const root = bundleRoot();
  if (!root) return null;
  const windows = process.platform === "windows";
  const sep = windows ? "\\" : "/";
  const exe = windows ? "atoll-server.exe" : "atoll-server";
  const binary = `${root}${sep}${exe}`;
  const webDir = `${root}${sep}server-web`;
  const home = `${process.dataDir.replace(/[\\/]+$/, "")}${sep}atoll-server`;
  let proc: ChildProcess;
  try {
    proc = process.spawn(binary, [
      "--web",
      "--no-auth",
      "--host",
      "127.0.0.1",
      "--port",
      "0",
      "--home",
      home,
      "--web-dir",
      webDir,
    ], { lines: true });
  } catch {
    // No bundled server: the normal remote/LAN URL applies.
    return null;
  }
  child = proc;
  if (isAvailable) Application.on("quit", () => proc.kill());

  return await new Promise<string | null>((resolve) => {
    let settled = false;
    const finish = (url: string | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!url) {
        try {
          proc.kill();
        } catch {
          /* already gone */
        }
        child = null;
      }
      resolve(url);
    };
    const timer = setTimeout(() => finish(null), 20_000);
    const onLine = (line: string) => {
      const match = /listening on http:\/\/127\.0\.0\.1:(\d+)\//.exec(line);
      if (match) finish(`ws://127.0.0.1:${match[1]}/api/ws`);
    };
    proc.on("stdout", onLine);
    proc.on("stderr", onLine);
    proc.on("exit", () => {
      if (!settled) finish(null);
      if (child === proc) {
        child = null;
        starting = null;
      }
    });
  });
}

/** The bundled server's WebSocket URL, or null when this app has none. */
export function bundledServerUrl(): Promise<string | null> {
  starting ??= startBundledServer().then((url) => {
    if (!url) starting = null;
    return url;
  });
  return starting;
}

/** For diagnostics and an eventual Restart Server action. */
export function bundledServerPid(): number | null {
  return child?.pid ?? null;
}
