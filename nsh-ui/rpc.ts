// Minimal client for `atoll-server --web`'s WebSocket RPC.
//
// The nsh workbench talks to this socket directly: hello -> ready, invoke -> response,
// ping -> pong keepalive, streaming channels and IdeEvent notifications.
export type RpcStatus = "connecting" | "ready" | "error" | "closed";

export type RpcCloseReason = "network" | "timeout" | "server_stopping" | "superseded";

export type RpcCloseInfo = {
  reason: RpcCloseReason;
  code?: number;
  message?: string;
};

export type RpcConnectOptions = {
  timeoutMs?: number;
};

type Pending = {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
};

type Handler = (payload: unknown) => void;
type CloseHandler = (info: RpcCloseInfo) => void;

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

const DEFAULT_CONNECT_TIMEOUT_MS = 8_000;
const HEARTBEAT_INTERVAL_MS = 20_000;
const HEARTBEAT_TIMEOUT_MS = 6_000;
const DEFAULT_PROBE_TIMEOUT_MS = 3_500;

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
  private closeListeners = new Set<CloseHandler>();
  private heartbeatInterval: ReturnType<typeof setInterval> | null = null;
  private heartbeatTimeout: ReturnType<typeof setTimeout> | null = null;
  private pingSentAt: number | null = null;
  private probeResolvers = new Set<(alive: boolean) => void>();
  private lastActivityAt = 0;
  serverHome = "";
  serverVersion = "";
  /** Changes whenever the server process restarts. */
  serverInstance = "";
  /** WebSocket URL of the current (or most recent) connection attempt. */
  connectedUrl = "";
  /** HTTP origin/path of the connected server, for plugin web pages. */
  serverHttpBase = "";
  /** Most recent ping/pong round-trip latency in ms, or null if not yet measured. */
  lastLatencyMs: number | null = null;
  /** Whether the host app is currently backgrounded (see `setSuspended`). */
  private suspendedValue = false;
  onStatus: ((status: RpcStatus) => void) | null = null;
  onLatency: ((ms: number | null) => void) | null = null;

  get status(): RpcStatus {
    return this.statusValue;
  }

  private setStatus(status: RpcStatus): void {
    this.statusValue = status;
    this.onStatus?.(status);
  }

  private setLatency(ms: number | null): void {
    this.lastLatencyMs = ms;
    this.onLatency?.(ms);
  }

  private clearHeartbeat(): void {
    if (this.heartbeatInterval !== null) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
    if (this.heartbeatTimeout !== null) {
      clearTimeout(this.heartbeatTimeout);
      this.heartbeatTimeout = null;
    }
    this.pingSentAt = null;
    if (this.probeResolvers.size > 0) {
      const resolvers = [...this.probeResolvers];
      this.probeResolvers.clear();
      for (const resolve of resolvers) resolve(false);
    }
  }

  private noteActivity(isPong = false): void {
    const now = Date.now();
    this.lastActivityAt = now;
    if (this.heartbeatTimeout !== null) {
      clearTimeout(this.heartbeatTimeout);
      this.heartbeatTimeout = null;
    }
    if (isPong && this.pingSentAt !== null) {
      this.setLatency(Math.max(0, now - this.pingSentAt));
      this.pingSentAt = null;
    }
    if (this.probeResolvers.size > 0) {
      const resolvers = [...this.probeResolvers];
      this.probeResolvers.clear();
      for (const resolve of resolvers) resolve(true);
    }
  }

  private startHeartbeat(generation: number): void {
    this.clearHeartbeat();
    this.lastActivityAt = Date.now();
    this.heartbeatInterval = setInterval(() => {
      if (generation !== this.generation || this.statusValue !== "ready") return;
      // Skip sending a ping if we heard from the server very recently.
      if (Date.now() - this.lastActivityAt < HEARTBEAT_INTERVAL_MS * 0.75) return;
      this.sendPing(generation, HEARTBEAT_TIMEOUT_MS);
    }, HEARTBEAT_INTERVAL_MS);
  }

  private sendPing(generation: number, timeoutMs: number): boolean {
    if (generation !== this.generation || !this.ws || this.ws.readyState !== WebSocket.OPEN || this.statusValue !== "ready") {
      return false;
    }
    if (this.heartbeatTimeout !== null) {
      // A ping is already awaiting a pong; tighten its deadline if this probe asks for a shorter one.
      return true;
    }
    this.pingSentAt = Date.now();
    try {
      this.ws.send(JSON.stringify({ type: "ping" }));
    } catch {
      this.dropDeadSocket(generation, "network", "failed to send heartbeat");
      return false;
    }
    this.heartbeatTimeout = setTimeout(() => {
      this.heartbeatTimeout = null;
      this.dropDeadSocket(generation, "timeout", "server did not respond to heartbeat");
    }, timeoutMs);
    return true;
  }

  private dropDeadSocket(generation: number, reason: RpcCloseReason, message: string): void {
    if (generation !== this.generation) return;
    const wasReady = this.hadReady;
    const ws = this.ws;
    this.generation += 1;
    this.hadReady = false;
    this.ws = null;
    this.clearHeartbeat();
    this.setLatency(null);
    if (ws) {
      try {
        ws.close();
      } catch {
        /* already closed */
      }
    }
    this.setStatus("closed");
    for (const pending of this.pending.values()) pending.reject(new Error(message));
    this.pending.clear();
    this.channels.clear();
    if (wasReady) {
      const info: RpcCloseInfo = { reason, message };
      for (const listener of this.closeListeners) listener(info);
    }
  }

  /** Actively verifies that the current `ready` socket is still alive (e.g. after
   *  device wake, app foregrounding or network path changes). Drops the socket and
   *  triggers `onClose({ reason: "timeout" })` if no reply arrives within `timeoutMs`. */
  probe(timeoutMs = DEFAULT_PROBE_TIMEOUT_MS): Promise<boolean> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || this.statusValue !== "ready") {
      return Promise.resolve(false);
    }
    const generation = this.generation;
    return new Promise<boolean>((resolve) => {
      this.probeResolvers.add(resolve);
      // If a periodic ping is already in flight with a longer timeout, tighten it to `timeoutMs`.
      if (this.heartbeatTimeout !== null) {
        clearTimeout(this.heartbeatTimeout);
        this.heartbeatTimeout = setTimeout(() => {
          this.heartbeatTimeout = null;
          this.dropDeadSocket(generation, "timeout", "server did not respond to heartbeat");
        }, timeoutMs);
        return;
      }
      if (!this.sendPing(generation, timeoutMs)) {
        this.probeResolvers.delete(resolve);
        resolve(false);
      }
    });
  }

  /** Tells the server the host app moved to the background (`true`) or came
   *  back (`false`). While suspended the server exempts this session from its
   *  idle-timeout eviction, because the OS freezes the page's timers and no
   *  heartbeat can be answered. Suspending here also stops the JS heartbeat:
   *  its timer would only fire late in the background and read as a timeout. */
  setSuspended(suspended: boolean): void {
    if (this.suspendedValue === suspended) return;
    this.suspendedValue = suspended;
    if (suspended) {
      // Keep the socket open; just stop the heartbeat that the frozen page
      // could not maintain anyway.
      this.clearHeartbeat();
    }
    if (this.ws && this.ws.readyState === WebSocket.OPEN && this.statusValue === "ready") {
      try {
        this.ws.send(JSON.stringify({ type: "sleep", suspended }));
      } catch {
        /* the close handler reports the failure */
      }
      if (!suspended) {
        this.startHeartbeat(this.generation);
      }
    }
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

  async connect(url?: string, options: RpcConnectOptions = {}): Promise<void> {
    const target = url ?? (await RpcClient.url());
    this.connectedUrl = target;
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
    const timeoutMs = options.timeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS;
    this.hadReady = false;
    this.clearHeartbeat();
    this.setLatency(null);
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
      let closingReason: RpcCloseReason | null = null;
      let connectTimer: ReturnType<typeof setTimeout> | null = null;

      const clearConnectTimer = () => {
        if (connectTimer !== null) {
          clearTimeout(connectTimer);
          connectTimer = null;
        }
      };

      const failConnect = (error: Error) => {
        clearConnectTimer();
        if (!settled) {
          settled = true;
          reject(error);
        }
      };

      let ws: WebSocket;
      try {
        ws = new WebSocket(target);
      } catch (error) {
        this.setStatus("error");
        reject(error instanceof Error ? error : new Error(String(error)));
        return;
      }
      this.ws = ws;
      this.setStatus("connecting");

      if (timeoutMs > 0) {
        connectTimer = setTimeout(() => {
          connectTimer = null;
          if (generation !== this.generation || settled) return;
          this.generation += 1;
          this.ws = null;
          try {
            ws.close();
          } catch {
            /* already closed */
          }
          this.setStatus("error");
          failConnect(new Error("connection timed out"));
        }, timeoutMs);
      }

      ws.onopen = () => {
        if (generation !== this.generation) return;
        try {
          ws.send(JSON.stringify({ type: "hello", window: windowLabel() }));
        } catch (error) {
          this.setStatus("error");
          failConnect(error instanceof Error ? error : new Error(String(error)));
        }
      };

      ws.onmessage = (event) => {
        if (generation !== this.generation) return;
        let message: Record<string, any>;
        try {
          message = JSON.parse(String(event.data));
        } catch {
          return;
        }
        this.noteActivity(message.type === "pong");
        switch (message.type) {
          case "ready": {
            clearConnectTimer();
            const server = message.server ?? {};
            this.serverHome = String(server.home ?? "");
            this.serverVersion = String(server.version ?? "");
            this.serverInstance = String(message.instance ?? "");
            this.hadReady = true;
            this.setStatus("ready");
            // The app may have gone to the background while reconnecting; tell
            // the new session so it is exempted from the idle timeout too.
            if (this.suspendedValue) {
              try {
                ws.send(JSON.stringify({ type: "sleep", suspended: true }));
              } catch {
                /* the close handler reports the failure */
              }
            } else {
              this.startHeartbeat(generation);
            }
            if (!settled) {
              settled = true;
              resolve();
            }
            return;
          }
          case "pong":
            return;
          case "closing": {
            closingReason = "server_stopping";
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
            closingReason = "superseded";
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
        failConnect(new Error("cannot connect to atoll-server"));
      };

      ws.onclose = (event) => {
        if (generation !== this.generation) return;
        clearConnectTimer();
        this.clearHeartbeat();
        this.setLatency(null);
        const wasReady = this.hadReady;
        this.hadReady = false;
        this.ws = null;
        this.setStatus("closed");
        for (const pending of this.pending.values()) pending.reject(new Error("connection closed"));
        this.pending.clear();
        this.channels.clear();
        const code = typeof event?.code === "number" ? event.code : undefined;
        const reasonText = typeof event?.reason === "string" ? event.reason : "";
        const reason: RpcCloseReason = superseded
          ? "superseded"
          : closingReason ?? (code === 1001 || code === 1012 ? "server_stopping" : "network");
        if (!settled) {
          failConnect(new Error(reasonText || (superseded ? "window superseded" : "cannot connect to atoll-server")));
        }
        // Only a socket that reached `ready` wakes the close listeners;
        // a superseded socket was closed on purpose by the server.
        if (wasReady && !superseded) {
          const info: RpcCloseInfo = { reason, code, message: reasonText || undefined };
          for (const listener of this.closeListeners) listener(info);
        }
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

  onClose(handler: CloseHandler): () => void {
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
