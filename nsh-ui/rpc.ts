// Minimal client for `atoll-server --web`'s WebSocket RPC.
//
// The nsh workbench talks to this socket directly: hello -> ready, invoke -> response,
// and the host's IdeEvent notifications. Channels (streaming commands) are not
// needed by the project/editor slice yet.
export type RpcStatus = "connecting" | "ready" | "error" | "closed";

type Pending = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
};

type Handler = (payload: unknown) => void;

export class RpcError extends Error {
  readonly kind: string;
  constructor(message: string, kind = "unknown") {
    super(message);
    this.name = "RpcError";
    this.kind = kind;
  }
}

import { bundledServerUrl } from "./bundled-server";
import { configuredServerUrl } from "./server-settings";

/** Window label sent in `hello`. The server keeps one project session per label
 *  and closes an older socket with `superseded` when another client attaches to
 *  the same label, so every browser tab needs its own label. It lives in
 *  sessionStorage so a reload keeps the project the tab had open. The native
 *  shell is a single window and stays `main`. */
type TabStorage = { getItem(key: string): string | null; setItem(key: string, value: string): void };

function tabStorage(): TabStorage | null {
  try {
    return (globalThis as { sessionStorage?: TabStorage }).sessionStorage ?? null;
  } catch {
    return null;
  }
}

function windowLabel(): string {
  const base = import.meta.url;
  if (!base.startsWith("http:") && !base.startsWith("https:")) return "main";
  const key = "atoll.window";
  const storage = tabStorage();
  try {
    const existing = storage?.getItem(key);
    if (existing) return existing;
    const bytes = new Uint8Array(8);
    crypto.getRandomValues(bytes);
    const label = `web-${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
    storage?.setItem(key, label);
    return label;
  } catch {
    return `web-${Math.random().toString(36).slice(2, 14)}`;
  }
}

export class RpcClient {
  private ws: WebSocket | null = null;
  private nextId = 1;
  private nextChannelId = 1;
  private channels = new Map<number, (data: unknown) => void>();
  private pending = new Map<number, Pending>();
  private handlers = new Map<string, Set<Handler>>();
  private statusValue: RpcStatus = "connecting";
  private generation = 0;
  private hadReady = false;
  private closeListeners = new Set<() => void>();
  serverHome = "";
  serverVersion = "";
  /** HTTP origin/path of the connected server, for plugin web pages. */
  serverHttpBase = "";
  onStatus: ((status: RpcStatus) => void) | null = null;

  get status(): RpcStatus {
    return this.statusValue;
  }

  private setStatus(status: RpcStatus): void {
    this.statusValue = status;
    this.onStatus?.(status);
  }

  /** `api/ws` resolved from the page, so reverse-proxy subpaths keep working.
   *  A native package (import.meta.url is `file:`) talks to a local
   *  `atoll-server --web` on its default port instead. */
  static async url(): Promise<string> {
    // An explicit Settings › Server address wins over every fallback.
    const configured = configuredServerUrl();
    if (configured) return configured;
    const bundled = await bundledServerUrl();
    if (bundled) return bundled;
    const base = import.meta.url;
    if (base.startsWith("http:") || base.startsWith("https:")) {
      const url = new URL("api/ws", base);
      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      return url.toString();
    }
    // Native client default: a server on this machine.
    return "ws://127.0.0.1:8090/api/ws";
  }

  async connect(url?: string): Promise<void> {
    const target = url ?? (await RpcClient.url());
    try {
      const http = new URL(target);
      http.protocol = http.protocol === "wss:" ? "https:" : "http:";
      http.pathname = http.pathname.replace(/\/api\/ws\/?$/, "/");
      http.search = "";
      http.hash = "";
      this.serverHttpBase = http.toString();
    } catch {
      this.serverHttpBase = "";
    }
    const generation = ++this.generation;
    this.hadReady = false;
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        /* already closed */
      }
      this.ws = null;
    }
    for (const pending of this.pending.values()) pending.reject(new Error("connection replaced"));
    this.pending.clear();
    this.channels.clear();

    return new Promise((resolve, reject) => {
      let settled = false;
      let superseded = false;
      const ws = new WebSocket(target);
      this.ws = ws;
      this.setStatus("connecting");

      ws.onopen = () => {
        if (generation !== this.generation) return;
        ws.send(JSON.stringify({ type: "hello", window: windowLabel() }));
      };

      ws.onmessage = (event) => {
        if (generation !== this.generation) return;
        let message: Record<string, any>;
        try {
          message = JSON.parse(String(event.data));
        } catch {
          return;
        }
        switch (message.type) {
          case "ready": {
            const server = message.server ?? {};
            this.serverHome = String(server.home ?? "");
            this.serverVersion = String(server.version ?? "");
            this.hadReady = true;
            this.setStatus("ready");
            if (!settled) {
              settled = true;
              resolve();
            }
            return;
          }
          case "response": {
            const pending = this.pending.get(message.id);
            if (!pending) return;
            this.pending.delete(message.id);
            if (message.ok) pending.resolve(message.data);
            else {
              const error = message.error ?? {};
              pending.reject(
                new RpcError(String(error.message ?? "request failed"), String(error.kind ?? "unknown")),
              );
            }
            return;
          }
          case "event":
            this.emit("ide", message.event);
            return;
          case "channel": {
            const handler = this.channels.get(Number(message.id));
            if (handler) handler(message.data);
            return;
          }
          case "channelEnd": {
            this.channels.delete(Number(message.id));
            this.emit("channelEnd", message);
            return;
          }
          case "superseded": {
            // Another client attached to this window label. The server closes
            // this socket next; don't reclaim the label in a reconnect loop.
            superseded = true;
            this.emit("superseded", null);
            return;
          }
          default:
            return;
        }
      };

      ws.onerror = () => {
        if (generation !== this.generation || superseded) return;
        this.setStatus("error");
        if (!settled) {
          settled = true;
          reject(new Error("cannot connect to atoll-server"));
        }
      };

      ws.onclose = () => {
        if (generation !== this.generation) return;
        const wasReady = this.hadReady;
        this.hadReady = false;
        this.setStatus("closed");
        for (const pending of this.pending.values()) pending.reject(new Error("connection closed"));
        this.pending.clear();
        this.channels.clear();
        // A failed first connect is not a disconnect: the Settings dialog can
        // retry it. Only a socket that reached `ready` wakes the reconnector,
        // and a superseded socket was closed on purpose by the server.
        if (wasReady && !superseded) for (const listener of this.closeListeners) listener();
      };
    });
  }

  invoke<T>(cmd: string, args: Record<string, unknown> = {}): Promise<T> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || this.statusValue !== "ready") {
      return Promise.reject(new Error("not connected to atoll-server"));
    }
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (value: unknown) => void, reject });
      try {
        this.ws!.send(JSON.stringify({ type: "invoke", id, cmd, args }));
      } catch (error) {
        this.pending.delete(id);
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  /** A streaming argument: `arg` goes in the invoke args, and each value the
   *  server sends on the channel reaches `onData` until it ends. */
  channel(onData: (data: unknown) => void): { id: number; arg: { $channel: number } } {
    const id = this.nextChannelId++;
    this.channels.set(id, onData);
    return { id, arg: { $channel: id } };
  }

  closeChannel(id: number): void {
    this.channels.delete(id);
  }

  on(name: string, handler: Handler): () => void {
    let set = this.handlers.get(name);
    if (!set) {
      set = new Set();
      this.handlers.set(name, set);
    }
    set.add(handler);
    return () => set!.delete(handler);
  }

  onClose(handler: () => void): () => void {
    this.closeListeners.add(handler);
    return () => this.closeListeners.delete(handler);
  }

  private emit(name: string, payload: unknown): void {
    const set = this.handlers.get(name);
    if (!set) return;
    for (const handler of set) {
      try {
        handler(payload);
      } catch (error) {
        console.error("rpc handler failed", error);
      }
    }
  }
}

export function errorText(error: unknown): string {
  if (error instanceof RpcError) return error.message;
  if (error instanceof Error) return error.message;
  return String(error);
}

/** One client for the workbench; feature modules share its socket and channels. */
export const rpc = new RpcClient();
