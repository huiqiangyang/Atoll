import { test, expect } from "nsh/test";
import {
  RECONNECT_NOTICE_ID,
  createReconnectController,
  formatConnectionSummary,
  isLoopbackUrl,
  reconnectAttempt,
  reconnectBackoffMs,
  reconnectPhase,
  reconnectReason,
  showConnectionBanner,
  type BootOutcome,
} from "./reconnect";
import { RpcClient, type RpcStatus } from "./rpc";

const tick = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));

test("backoff grows exponentially with bounded jitter and caps cleanly", () => {
  expect(reconnectBackoffMs(0, 0.5)).toBe(500);
  expect(reconnectBackoffMs(1, 0.5)).toBe(1000);
  expect(reconnectBackoffMs(2, 0.5)).toBe(2000);
  expect(reconnectBackoffMs(3, 0.5)).toBe(4000);
  expect(reconnectBackoffMs(4, 0.5)).toBe(8000);
  expect(reconnectBackoffMs(5, 0.5)).toBe(15000);
  expect(reconnectBackoffMs(99, 0.5)).toBe(15000);
  expect(reconnectBackoffMs(2, 0)).toBe(1600);
  expect(reconnectBackoffMs(2, 1)).toBe(2400);
});

test("loopback URL detection recognizes localhost and IPv4/IPv6 loopback", () => {
  expect(isLoopbackUrl("ws://127.0.0.1:8090/api/ws")).toBe(true);
  expect(isLoopbackUrl("ws://localhost:8090/api/ws")).toBe(true);
  expect(isLoopbackUrl("ws://[::1]:8090/api/ws")).toBe(true);
  expect(isLoopbackUrl("ws://192.168.1.31:8090/api/ws")).toBe(false);
  expect(isLoopbackUrl("wss://ide.example.com/api/ws")).toBe(false);
});

test("summary formats each connection phase and countdown clearly", () => {
  const waiting = formatConnectionSummary({
    phase: "waiting",
    attempt: 2,
    nextAt: 10_000 + 3_400,
    reason: "server_stopping",
    error: "",
    latencyMs: null,
    now: 10_000,
  });
  expect(waiting.label).toBe("Retrying in 4s");
  expect(waiting.detail).toBe("Server restarting · Retrying in 4s");
  expect(waiting.canRetry).toBe(true);
  expect(waiting.tone).toBe("danger");

  const connected = formatConnectionSummary({
    phase: "connected",
    attempt: 0,
    nextAt: null,
    reason: null,
    error: "",
    latencyMs: 14,
  });
  expect(connected.label).toBe("Connected");
  expect(connected.detail).toBe("Connected (14 ms)");
  expect(connected.tone).toBe("success");
});

test("transient blip recovers quietly without flashing banner or spamming toasts", async () => {
  let status: RpcStatus = "ready";
  const notices: Array<{ text: string; kind?: string; id?: string }> = [];
  const dismissed: string[] = [];
  let connectCalls = 0;

  const ctrl = createReconnectController({
    connect: async () => {
      connectCalls += 1;
      status = "ready";
      return { ok: true, serverRestarted: false };
    },
    probe: async () => true,
    isOnline: () => true,
    isBackground: () => false,
    getTargetUrl: () => "ws://192.168.1.31:8090/api/ws",
    getStatus: () => status,
    showNotice: (text, options) => notices.push({ text, kind: options?.kind, id: options?.id }),
    dismissNotice: (id) => dismissed.push(id),
    backoffMs: () => 50,
    blipGraceMs: 400,
  });

  try {
    await ctrl.startInitialConnect();
    expect(reconnectPhase()).toBe("connected");
    expect(connectCalls).toBe(1);

    status = "closed";
    ctrl.handleClose({ reason: "network" });
    await tick(320);

    expect(connectCalls).toBe(2);
    expect(reconnectPhase()).toBe("connected");
    expect(showConnectionBanner()).toBe(false);
    // Recovered before grace period elapsed -> no noisy disconnect/reconnect toast spam.
    expect(notices.length).toBe(0);
    expect(dismissed).toContain(RECONNECT_NOTICE_ID);
  } finally {
    ctrl.dispose();
  }
});

test("server restart surfaces reminder and shows restored success notice once reconnected", async () => {
  let status: RpcStatus = "ready";
  let shouldSucceed = true;
  let serverRestarted = false;
  const notices: Array<{ text: string; kind?: string; id?: string }> = [];

  const ctrl = createReconnectController({
    connect: async (): Promise<BootOutcome> => {
      if (!shouldSucceed) {
        status = "error";
        return { ok: false, serverRestarted: false, error: "connection refused" };
      }
      status = "ready";
      return { ok: true, serverRestarted };
    },
    probe: async () => true,
    isOnline: () => true,
    isBackground: () => false,
    getTargetUrl: () => "ws://192.168.1.31:8090/api/ws",
    getStatus: () => status,
    showNotice: (text, options) => notices.push({ text, kind: options?.kind, id: options?.id }),
    dismissNotice: () => undefined,
    backoffMs: () => 60,
    blipGraceMs: 100,
  });

  try {
    await ctrl.startInitialConnect();
    shouldSucceed = false;
    status = "closed";
    ctrl.handleClose({ reason: "server_stopping" });

    expect(showConnectionBanner()).toBe(true);
    expect(reconnectReason()).toBe("server_stopping");
    // While disconnected, only the top banner is shown (no duplicate bottom toast).
    expect(notices.length).toBe(0);

    // Server comes back with a new instance; manual retry wakes backoff immediately.
    shouldSucceed = true;
    serverRestarted = true;
    const outcome = await ctrl.reconnectNow({ force: true });
    expect(outcome.ok).toBe(true);
    expect(reconnectPhase()).toBe("connected");
    expect(showConnectionBanner()).toBe(false);
    expect(notices.length).toBe(1);
    expect(notices[0]?.kind).toBe("success");
    expect(notices[0]?.text).toContain("server restarted");
  } finally {
    ctrl.dispose();
  }
});

test("offline pauses remote reconnects and online resumes immediately", async () => {
  let online = true;
  let status: RpcStatus = "ready";
  let connectCalls = 0;

  const ctrl = createReconnectController({
    connect: async () => {
      connectCalls += 1;
      status = "ready";
      return { ok: true, serverRestarted: false };
    },
    probe: async () => true,
    isOnline: () => online,
    isBackground: () => false,
    getTargetUrl: () => "ws://192.168.1.31:8090/api/ws",
    getStatus: () => status,
    showNotice: () => undefined,
    dismissNotice: () => undefined,
    backoffMs: () => 50,
    blipGraceMs: 50,
  });

  try {
    await ctrl.startInitialConnect();
    expect(connectCalls).toBe(1);

    online = false;
    status = "closed";
    ctrl.handleClose({ reason: "network" });
    await tick(80);
    expect(reconnectPhase()).toBe("offline");
    expect(showConnectionBanner()).toBe(true);
    // Did not waste retries while offline.
    expect(connectCalls).toBe(1);

    online = true;
    ctrl.handleOnlineChange(true);
    await tick(80);
    expect(connectCalls).toBe(2);
    expect(reconnectPhase()).toBe("connected");
    expect(showConnectionBanner()).toBe(false);
  } finally {
    ctrl.dispose();
  }
});

test("superseded stops auto-reconnect until user explicitly reconnects", async () => {
  let status: RpcStatus = "ready";
  let connectCalls = 0;

  const ctrl = createReconnectController({
    connect: async () => {
      connectCalls += 1;
      status = "ready";
      return { ok: true, serverRestarted: false };
    },
    probe: async () => true,
    isOnline: () => true,
    isBackground: () => false,
    getTargetUrl: () => "ws://192.168.1.31:8090/api/ws",
    getStatus: () => status,
    showNotice: () => undefined,
    dismissNotice: () => undefined,
    backoffMs: () => 30,
  });

  try {
    await ctrl.startInitialConnect();
    status = "closed";
    ctrl.handleSuperseded();
    ctrl.handleClose({ reason: "superseded" });
    await tick(80);
    expect(reconnectPhase()).toBe("superseded");
    expect(showConnectionBanner()).toBe(true);
    expect(connectCalls).toBe(1);

    // Foreground/wake must NOT steal the session back automatically.
    ctrl.handleForeground(10_000);
    ctrl.handleWake();
    await tick(50);
    expect(connectCalls).toBe(1);

    // Explicit user click takes over again.
    await ctrl.reconnectNow({ force: true });
    expect(connectCalls).toBe(2);
    expect(reconnectPhase()).toBe("connected");
    expect(reconnectAttempt()).toBe(0);
  } finally {
    ctrl.dispose();
  }
});

test("foreground and wake trigger active liveness probe on live sockets", async () => {
  let status: RpcStatus = "ready";
  let probes = 0;

  const ctrl = createReconnectController({
    connect: async () => {
      status = "ready";
      return { ok: true, serverRestarted: false };
    },
    probe: async () => {
      probes += 1;
      return true;
    },
    isOnline: () => true,
    isBackground: () => false,
    getTargetUrl: () => "ws://192.168.1.31:8090/api/ws",
    getStatus: () => status,
    showNotice: () => undefined,
    dismissNotice: () => undefined,
  });

  try {
    await ctrl.startInitialConnect();
    ctrl.handleForeground(500);
    expect(probes).toBe(0);
    ctrl.handleForeground(4_000);
    expect(probes).toBe(1);
    ctrl.handleWake();
    expect(probes).toBe(2);
  } finally {
    ctrl.dispose();
  }
});

test("setSuspended follows background and foreground transitions", async () => {
  let status: RpcStatus = "ready";
  let background = false;
  let probes = 0;
  const suspensions: boolean[] = [];

  const ctrl = createReconnectController({
    connect: async () => {
      status = "ready";
      return { ok: true, serverRestarted: false };
    },
    probe: async () => {
      probes += 1;
      return true;
    },
    isOnline: () => true,
    isBackground: () => background,
    getTargetUrl: () => "ws://192.168.1.31:8090/api/ws",
    getStatus: () => status,
    showNotice: () => undefined,
    dismissNotice: () => undefined,
    setSuspended: (suspended) => suspensions.push(suspended),
  });

  try {
    await ctrl.startInitialConnect();
    background = true;
    ctrl.handleBackground();
    ctrl.handleBackground(); // repeated background edges are idempotent
    expect(suspensions).toEqual([true]);

    // A system wake while still backgrounded must not clear suspension or probe.
    ctrl.handleWake();
    expect(suspensions).toEqual([true]);
    expect(probes).toBe(0);

    background = false;
    ctrl.handleForeground(4_000);
    expect(suspensions).toEqual([true, false]);
    expect(probes).toBe(1);
    ctrl.handleWake();
    expect(suspensions).toEqual([true, false]);
    expect(probes).toBe(2);
  } finally {
    ctrl.dispose();
  }
});

test("superseded still clears suspension on foreground without auto-reconnecting", async () => {
  let status: RpcStatus = "ready";
  let connectCalls = 0;
  const suspensions: boolean[] = [];

  const ctrl = createReconnectController({
    connect: async () => {
      connectCalls += 1;
      status = "ready";
      return { ok: true, serverRestarted: false };
    },
    probe: async () => true,
    isOnline: () => true,
    isBackground: () => false,
    getTargetUrl: () => "ws://192.168.1.31:8090/api/ws",
    getStatus: () => status,
    showNotice: () => undefined,
    dismissNotice: () => undefined,
    setSuspended: (suspended) => suspensions.push(suspended),
  });

  try {
    await ctrl.startInitialConnect();
    status = "closed";
    ctrl.handleSuperseded();
    ctrl.handleBackground();
    ctrl.handleForeground(4_000);
    expect(suspensions).toEqual([true, false]);
    expect(connectCalls).toBe(1);
  } finally {
    ctrl.dispose();
  }
});

test("RpcClient.setSuspended stops and restarts heartbeat and carries suspension across reconnect", async () => {
  const globalObj = globalThis as unknown as {
    WebSocket: typeof WebSocket;
    setInterval: typeof setInterval;
    clearInterval: typeof clearInterval;
  };
  const origWebSocket = globalObj.WebSocket;
  const origSetInterval = globalObj.setInterval;
  const origClearInterval = globalObj.clearInterval;

  const sent: Array<Record<string, unknown>> = [];
  const sockets: FakeSocket[] = [];
  const activeIntervals = new Set<number>();
  let nextIntervalId = 1;

  class FakeSocket {
    static readonly OPEN = 1;
    readyState = 1;
    onopen: (() => void) | null = null;
    onmessage: ((event: { data: string }) => void) | null = null;
    onerror: (() => void) | null = null;
    onclose: ((event: { code?: number; reason?: string }) => void) | null = null;
    constructor(_url: string) {
      sockets.push(this);
      queueMicrotask(() => {
        this.onopen?.();
        this.onmessage?.({ data: JSON.stringify({ type: "ready", instance: "inst-1", server: {} }) });
      });
    }
    send(raw: string): void {
      sent.push(JSON.parse(raw));
    }
    close(): void {
      this.readyState = 3;
    }
  }

  globalObj.WebSocket = FakeSocket as unknown as typeof WebSocket;
  globalObj.setInterval = ((_fn: () => void) => {
    const id = nextIntervalId++;
    activeIntervals.add(id);
    return id as unknown as ReturnType<typeof setInterval>;
  }) as typeof setInterval;
  globalObj.clearInterval = ((id: ReturnType<typeof setInterval>) => {
    activeIntervals.delete(id as unknown as number);
  }) as typeof clearInterval;

  try {
    const client = new RpcClient();
    await client.connect("ws://127.0.0.1:8090/api/ws");
    expect(activeIntervals.size).toBe(1);

    client.setSuspended(true);
    expect(activeIntervals.size).toBe(0);
    expect(sent[sent.length - 1]).toEqual({ type: "sleep", suspended: true });

    client.setSuspended(false);
    expect(activeIntervals.size).toBe(1);
    expect(sent[sent.length - 1]).toEqual({ type: "sleep", suspended: false });

    // Reconnecting while suspended must report sleep and keep heartbeat stopped.
    client.setSuspended(true);
    expect(activeIntervals.size).toBe(0);
    await client.connect("ws://127.0.0.1:8090/api/ws");
    expect(activeIntervals.size).toBe(0);
    expect(sent[sent.length - 1]).toEqual({ type: "sleep", suspended: true });
    expect(sockets.length).toBe(2);
  } finally {
    globalObj.WebSocket = origWebSocket;
    globalObj.setInterval = origSetInterval;
    globalObj.clearInterval = origClearInterval;
  }
});
