// Connection lifecycle, backoff scheduling, wake/network triggers and user-facing
// status/reminders for the client <-> atoll-server WebSocket link.
import { effect, lifecycle, network, platform, signal, wakeCount } from "nsh";
import { Haptics } from "nsh/mobile";
import type { RpcCloseInfo, RpcCloseReason, RpcStatus } from "./rpc";

export type ReconnectPhase =
  | "connected"
  | "connecting"
  | "reconnecting"
  | "waiting"
  | "offline"
  | "superseded";

export type DisconnectReason = RpcCloseReason | "initial_error" | null;

export type ConnectionTone = "success" | "warning" | "danger";

export type ConnectionSummary = {
  /** Short pill/status-bar label (e.g. "Connected", "Reconnecting…", "Retrying in 4s"). */
  label: string;
  /** Descriptive single-line status for banners and tooltips. */
  detail: string;
  tone: ConnectionTone;
  canRetry: boolean;
  retrySeconds: number | null;
};

export type BootOutcome = {
  ok: boolean;
  serverRestarted: boolean;
  error?: string;
};

export const RECONNECT_NOTICE_ID = "connection-status";

const BACKOFF_STEPS_MS = [500, 1_000, 2_000, 4_000, 8_000, 15_000] as const;
const BLIP_GRACE_MS = 1_200;
const FOREGROUND_PROBE_AFTER_MS = 3_000;

/** Computes exponential backoff with +/-20% jitter so reconnecting tabs don't storm the server. */
export function reconnectBackoffMs(attempt: number, randomValue = Math.random()): number {
  const index = Math.max(0, Math.min(attempt, BACKOFF_STEPS_MS.length - 1));
  const base = BACKOFF_STEPS_MS[index];
  const clamped = Math.max(0, Math.min(1, randomValue));
  const jitter = 0.8 + clamped * 0.4;
  return Math.max(300, Math.round(base * jitter));
}

/** Loopback servers (bundled or local dev) stay reachable even when the OS reports offline. */
export function isLoopbackUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    return host === "127.0.0.1" || host === "localhost" || host === "::1" || host === "[::1]";
  } catch {
    return false;
  }
}

export function retrySecondsRemaining(nextAt: number | null, now = Date.now()): number | null {
  if (nextAt === null) return null;
  const remaining = Math.ceil((nextAt - now) / 1000);
  return Math.max(1, remaining);
}

export function formatConnectionSummary(state: {
  phase: ReconnectPhase;
  attempt: number;
  nextAt: number | null;
  reason: DisconnectReason;
  error: string;
  latencyMs: number | null;
  now?: number;
}): ConnectionSummary {
  const retrySeconds = state.phase === "waiting" ? retrySecondsRemaining(state.nextAt, state.now) : null;
  switch (state.phase) {
    case "connected":
      return {
        label: "Connected",
        detail: state.latencyMs !== null ? `Connected (${state.latencyMs} ms)` : "Connected to host server",
        tone: "success",
        canRetry: false,
        retrySeconds: null,
      };
    case "connecting":
      return {
        label: "Connecting…",
        detail: "Connecting to host server…",
        tone: "warning",
        canRetry: false,
        retrySeconds: null,
      };
    case "reconnecting": {
      const n = state.attempt > 1 ? ` (${state.attempt})` : "";
      const prefix =
        state.reason === "server_stopping"
          ? "Server restarting"
          : state.reason === "timeout"
            ? "Connection timed out"
            : "Connection lost";
      return {
        label: `Reconnecting…${n}`,
        detail: `${prefix} · Reconnecting…${n}`,
        tone: "warning",
        canRetry: false,
        retrySeconds: null,
      };
    }
    case "waiting": {
      const sec = retrySeconds ?? 1;
      const prefix =
        state.reason === "server_stopping"
          ? "Server restarting"
          : state.reason === "timeout"
            ? "Server unresponsive"
            : state.reason === "initial_error"
              ? "Server unreachable"
              : "Connection lost";
      return {
        label: `Retrying in ${sec}s`,
        detail: `${prefix} · Retrying in ${sec}s`,
        tone: "danger",
        canRetry: true,
        retrySeconds: sec,
      };
    }
    case "offline":
      return {
        label: "Offline",
        detail: "No network connection · Waiting to come back online",
        tone: "danger",
        canRetry: true,
        retrySeconds: null,
      };
    case "superseded":
      return {
        label: "Taken over",
        detail: "This window was taken over in another tab",
        tone: "danger",
        canRetry: true,
        retrySeconds: null,
      };
  }
}

// ---------------------------------------------------------------------------
// Reactive connection state shared by Desktop, Mobile, Settings and Banners
// ---------------------------------------------------------------------------

export const reconnectPhase = signal<ReconnectPhase>("connecting");
export const reconnectAttempt = signal(0);
export const reconnectNextAt = signal<number | null>(null);
export const reconnectReason = signal<DisconnectReason>(null);
export const reconnectError = signal("");
export const disconnectedSince = signal<number | null>(null);
export const connectionLatencyMs = signal<number | null>(null);
/** Becomes true after a brief blip grace period (or immediately for offline/superseded/restart). */
export const showConnectionBanner = signal(false);
const countdownTick = signal(0);

let countdownInterval: ReturnType<typeof setInterval> | null = null;

function syncCountdownTimer(nextAt: number | null): void {
  if (nextAt === null) {
    if (countdownInterval !== null) {
      clearInterval(countdownInterval);
      countdownInterval = null;
    }
    return;
  }
  if (countdownInterval === null) {
    countdownInterval = setInterval(() => {
      countdownTick.set(countdownTick() + 1);
    }, 500);
  }
}

/** Reactive summary for status bars, banners and settings rows. */
export function connectionSummary(): ConnectionSummary {
  countdownTick();
  return formatConnectionSummary({
    phase: reconnectPhase(),
    attempt: reconnectAttempt(),
    nextAt: reconnectNextAt(),
    reason: reconnectReason(),
    error: reconnectError(),
    latencyMs: connectionLatencyMs(),
  });
}

// ---------------------------------------------------------------------------
// Testable reconnect controller
// ---------------------------------------------------------------------------

export type ReconnectControllerDeps = {
  connect: (options: { quiet: boolean }) => Promise<BootOutcome>;
  probe: (timeoutMs?: number) => Promise<boolean>;
  isOnline: () => boolean;
  isBackground: () => boolean;
  getTargetUrl: () => string;
  getStatus: () => RpcStatus;
  showNotice: (
    text: string,
    options?: { id?: string; kind?: "info" | "error" | "success"; actionLabel?: string; onAction?: () => void; timeout?: number },
  ) => void;
  dismissNotice: (id: string) => void;
  /** Tells the RPC layer the host app is backgrounded (`true`) or foregrounded
   *  (`false`) so the server exempts the session from idle eviction while no
   *  heartbeat can run. */
  setSuspended?: (suspended: boolean) => void;
  onReconnectedHaptic?: () => void;
  now?: () => number;
  backoffMs?: (attempt: number) => number;
  blipGraceMs?: number;
};

export type ReconnectController = {
  startInitialConnect: () => Promise<BootOutcome>;
  reconnectNow: (options?: { force?: boolean; quiet?: boolean }) => Promise<BootOutcome>;
  handleClose: (info: RpcCloseInfo) => void;
  handleSuperseded: () => void;
  handleOnlineChange: (online: boolean, kindChanged?: boolean) => void;
  handleBackground: () => void;
  handleForeground: (awayMs: number) => void;
  handleWake: () => void;
  dispose: () => void;
};

export function createReconnectController(deps: ReconnectControllerDeps): ReconnectController {
  const now = deps.now ?? (() => Date.now());
  const backoff = deps.backoffMs ?? ((attempt: number) => reconnectBackoffMs(attempt));
  const blipGraceMs = deps.blipGraceMs ?? BLIP_GRACE_MS;

  let disposed = false;
  let loopActive = false;
  let loopEpoch = 0;
  let inFlight: Promise<BootOutcome> | null = null;
  let sleepTimer: ReturnType<typeof setTimeout> | null = null;
  let sleepWake: ((reason: "timer" | "retry" | "stop") => void) | null = null;
  let graceTimer: ReturnType<typeof setTimeout> | null = null;
  let notifiedDisconnect = false;
  let hadConnectedOnce = false;
  let stoppedForSuperseded = false;
  let retryRequestedDuringConnect = false;
  /** Mirrors the host app's background state, so `setSuspended` fires on edges only. */
  let suspendedNow = false;

  const setNextAt = (value: number | null) => {
    reconnectNextAt.set(value);
    syncCountdownTimer(value);
  };

  const clearGraceTimer = () => {
    if (graceTimer !== null) {
      clearTimeout(graceTimer);
      graceTimer = null;
    }
  };

  const wakeSleep = (reason: "retry" | "stop") => {
    if (sleepTimer !== null) {
      clearTimeout(sleepTimer);
      sleepTimer = null;
    }
    setNextAt(null);
    const resolve = sleepWake;
    sleepWake = null;
    resolve?.(reason);
  };

  const waitMs = (ms: number): Promise<"timer" | "retry" | "stop"> =>
    new Promise((resolve) => {
      if (disposed) {
        resolve("stop");
        return;
      }
      setNextAt(now() + ms);
      sleepWake = resolve;
      sleepTimer = setTimeout(() => {
        sleepTimer = null;
        setNextAt(null);
        const done = sleepWake;
        sleepWake = null;
        done?.("timer");
      }, ms);
    });

  const isEffectivelyOffline = (): boolean => {
    if (deps.isOnline()) return false;
    // Loopback servers stay reachable even when Wi-Fi / cellular is off.
    return !isLoopbackUrl(deps.getTargetUrl());
  };

  const surfaceDisconnectReminder = () => {
    if (disposed || reconnectPhase() === "connected") return;
    // The top ConnectionBanner is the single source of truth while disconnected
    // so we don't show duplicate top-banner + bottom-toast bars at the same time.
    deps.dismissNotice(RECONNECT_NOTICE_ID);
    showConnectionBanner.set(true);
    notifiedDisconnect = true;
  };

  const scheduleDisconnectReminder = (reason: DisconnectReason) => {
    clearGraceTimer();
    if (reason === "superseded" || reason === "server_stopping" || reason === "initial_error" || isEffectivelyOffline()) {
      surfaceDisconnectReminder();
      return;
    }
    graceTimer = setTimeout(() => {
      graceTimer = null;
      surfaceDisconnectReminder();
    }, blipGraceMs);
  };

  const markConnected = (outcome: BootOutcome) => {
    clearGraceTimer();
    wakeSleep("stop");
    const wasDisconnected = hadConnectedOnce && (disconnectedSince() !== null || notifiedDisconnect);
    const downMs = disconnectedSince() !== null ? now() - disconnectedSince()! : 0;
    const shouldNotify =
      wasDisconnected && (notifiedDisconnect || outcome.serverRestarted || downMs >= blipGraceMs);
    hadConnectedOnce = true;
    stoppedForSuperseded = false;
    notifiedDisconnect = false;
    reconnectPhase.set("connected");
    reconnectAttempt.set(0);
    setNextAt(null);
    reconnectReason.set(null);
    reconnectError.set("");
    disconnectedSince.set(null);
    showConnectionBanner.set(false);
    deps.dismissNotice(RECONNECT_NOTICE_ID);
    if (shouldNotify) {
      const text = outcome.serverRestarted
        ? "Reconnected — server restarted and workspace restored"
        : "Reconnected to server";
      deps.showNotice(text, {
        id: RECONNECT_NOTICE_ID,
        kind: "success",
        timeout: outcome.serverRestarted ? 4_000 : 2_600,
      });
      deps.onReconnectedHaptic?.();
    }
  };

  const runSingleConnect = async (quiet: boolean, isRetry: boolean): Promise<BootOutcome> => {
    if (isRetry) {
      reconnectAttempt.set(reconnectAttempt() + 1);
      reconnectPhase.set("reconnecting");
    } else {
      reconnectPhase.set("connecting");
    }
    setNextAt(null);
    const attemptPromise = deps.connect({ quiet });
    inFlight = attemptPromise;
    try {
      const outcome = await attemptPromise;
      if (inFlight === attemptPromise) inFlight = null;
      if (outcome.ok) {
        markConnected(outcome);
      } else {
        reconnectError.set(outcome.error ?? "cannot connect to atoll-server");
      }
      return outcome;
    } catch (error) {
      if (inFlight === attemptPromise) inFlight = null;
      const message = error instanceof Error ? error.message : String(error);
      reconnectError.set(message);
      return { ok: false, serverRestarted: false, error: message };
    }
  };

  const runReconnectLoop = async (initialDelayMs: number): Promise<void> => {
    if (loopActive || disposed || stoppedForSuperseded) return;
    loopActive = true;
    const myEpoch = ++loopEpoch;
    try {
      if (initialDelayMs > 0 && !isEffectivelyOffline()) {
        reconnectPhase.set("reconnecting");
        const wake = await waitMs(initialDelayMs);
        if (wake === "stop" || disposed || stoppedForSuperseded || myEpoch !== loopEpoch) return;
      }

      while (!disposed && !stoppedForSuperseded && myEpoch === loopEpoch && deps.getStatus() !== "ready") {
        if (isEffectivelyOffline()) {
          reconnectPhase.set("offline");
          showConnectionBanner.set(true);
          setNextAt(null);
          return;
        }
        const outcome = await runSingleConnect(true, true);
        if (outcome.ok || disposed || stoppedForSuperseded || myEpoch !== loopEpoch) return;
        if (retryRequestedDuringConnect) {
          retryRequestedDuringConnect = false;
          continue;
        }
        if (isEffectivelyOffline()) {
          reconnectPhase.set("offline");
          showConnectionBanner.set(true);
          setNextAt(null);
          return;
        }
        // In the background, back off more gently so mobile battery isn't drained;
        // returning to foreground wakes this wait immediately.
        const baseDelay = backoff(Math.max(0, reconnectAttempt() - 1));
        const delay = deps.isBackground() ? Math.max(baseDelay, 15_000) : baseDelay;
        reconnectPhase.set("waiting");
        const wake = await waitMs(delay);
        if (wake === "stop" || disposed || stoppedForSuperseded || myEpoch !== loopEpoch) return;
      }
    } finally {
      if (myEpoch === loopEpoch) loopActive = false;
    }
  };

  const startInitialConnect = async (): Promise<BootOutcome> => {
    stoppedForSuperseded = false;
    reconnectAttempt.set(0);
    reconnectReason.set(null);
    reconnectError.set("");
    const outcome = await runSingleConnect(true, false);
    if (!outcome.ok && !disposed && !stoppedForSuperseded) {
      disconnectedSince.set(now());
      reconnectReason.set("initial_error");
      showConnectionBanner.set(true);
      notifiedDisconnect = true;
      if (isEffectivelyOffline()) {
        reconnectPhase.set("offline");
      } else {
        reconnectPhase.set("waiting");
        const delay = backoff(0);
        void runReconnectLoop(delay);
      }
    }
    return outcome;
  };

  const reconnectNow = async (options: { force?: boolean; quiet?: boolean } = {}): Promise<BootOutcome> => {
    stoppedForSuperseded = false;
    clearGraceTimer();
    if (inFlight && !options.force) {
      retryRequestedDuringConnect = true;
      return inFlight;
    }
    reconnectAttempt.set(0);
    if (options.force) {
      // Supersede any existing reconnect loop so it exits cleanly instead of
      // racing with this forced connect attempt.
      loopEpoch += 1;
      loopActive = false;
      wakeSleep("stop");
    } else if (sleepWake) {
      wakeSleep("retry");
      // Let the running loop take over immediately unless no loop is active.
      if (loopActive) {
        return { ok: deps.getStatus() === "ready", serverRestarted: false };
      }
    }
    const outcome = await runSingleConnect(options.quiet ?? true, false);
    if (!outcome.ok && !disposed && !stoppedForSuperseded) {
      if (disconnectedSince() === null) disconnectedSince.set(now());
      if (reconnectReason() === null) reconnectReason.set("initial_error");
      showConnectionBanner.set(true);
      notifiedDisconnect = true;
      if (isEffectivelyOffline()) {
        reconnectPhase.set("offline");
      } else {
        const delay = backoff(0);
        void runReconnectLoop(delay);
      }
    }
    return outcome;
  };

  const handleClose = (info: RpcCloseInfo): void => {
    if (disposed || info.reason === "superseded" || stoppedForSuperseded) return;
    hadConnectedOnce = true;
    if (disconnectedSince() === null) disconnectedSince.set(now());
    reconnectReason.set(info.reason);
    reconnectError.set(info.message ?? "");
    reconnectAttempt.set(0);

    if (isEffectivelyOffline()) {
      reconnectPhase.set("offline");
      scheduleDisconnectReminder(info.reason);
      return;
    }

    reconnectPhase.set("reconnecting");
    scheduleDisconnectReminder(info.reason);
    const initialDelay = info.reason === "server_stopping" ? 600 : 250;
    if (loopActive) {
      retryRequestedDuringConnect = true;
      wakeSleep("retry");
      return;
    }
    void runReconnectLoop(initialDelay);
  };

  const handleSuperseded = (): void => {
    if (disposed) return;
    stoppedForSuperseded = true;
    clearGraceTimer();
    wakeSleep("stop");
    if (disconnectedSince() === null) disconnectedSince.set(now());
    reconnectPhase.set("superseded");
    reconnectReason.set("superseded");
    reconnectError.set("window superseded");
    surfaceDisconnectReminder();
  };

  const handleOnlineChange = (online: boolean, kindChanged = false): void => {
    if (disposed || stoppedForSuperseded) return;
    if (online) {
      if (deps.getStatus() === "ready") {
        if (kindChanged) void deps.probe();
        return;
      }
      // Network came back: cancel backoff / offline pause and retry immediately.
      reconnectAttempt.set(0);
      if (loopActive) {
        wakeSleep("retry");
      } else if (reconnectPhase() === "offline" || reconnectPhase() === "waiting" || deps.getStatus() !== "ready") {
        void runReconnectLoop(0);
      }
      return;
    }
    // Went offline.
    if (deps.getStatus() === "ready") {
      // Probe instead of dropping outright, so loopback / bundled servers keep working.
      if (!isLoopbackUrl(deps.getTargetUrl())) void deps.probe(2_000);
      return;
    }
    if (isEffectivelyOffline()) {
      wakeSleep("stop");
      reconnectPhase.set("offline");
      showConnectionBanner.set(true);
    }
  };

  /** The host app moved to the background: tell the server, which then exempts
   *  the session from idle eviction until the app reports itself back. */
  const handleBackground = (): void => {
    if (disposed || suspendedNow) return;
    suspendedNow = true;
    deps.setSuspended?.(true);
  };

  const resumeSuspension = (): void => {
    if (disposed || !suspendedNow) return;
    suspendedNow = false;
    deps.setSuspended?.(false);
  };

  const handleForeground = (awayMs: number): void => {
    if (disposed) return;
    resumeSuspension();
    if (stoppedForSuperseded) return;
    if (deps.getStatus() === "ready") {
      if (awayMs >= FOREGROUND_PROBE_AFTER_MS) void deps.probe();
      return;
    }
    if (!isEffectivelyOffline()) {
      reconnectAttempt.set(0);
      if (loopActive) wakeSleep("retry");
      else void runReconnectLoop(0);
    }
  };

  const handleWake = (): void => {
    if (disposed) return;
    // If the host app is still hidden/backgrounded when the OS wakes, keep it
    // suspended and avoid starting a probe timer on a throttled/frozen page.
    if (deps.isBackground()) return;
    resumeSuspension();
    if (stoppedForSuperseded) return;
    if (deps.getStatus() === "ready") {
      void deps.probe();
      return;
    }
    if (!isEffectivelyOffline()) {
      reconnectAttempt.set(0);
      if (loopActive) wakeSleep("retry");
      else void runReconnectLoop(0);
    }
  };

  const dispose = (): void => {
    disposed = true;
    clearGraceTimer();
    wakeSleep("stop");
    syncCountdownTimer(null);
  };

  return {
    startInitialConnect,
    reconnectNow,
    handleClose,
    handleSuperseded,
    handleOnlineChange,
    handleBackground,
    handleForeground,
    handleWake,
    dispose,
  };
}

// ---------------------------------------------------------------------------
// App-wide singleton wiring
// ---------------------------------------------------------------------------

let controller: ReconnectController | null = null;
let monitorInstalled = false;

export function installReconnectController(deps: Omit<ReconnectControllerDeps, "isOnline" | "isBackground" | "onReconnectedHaptic">): ReconnectController {
  controller?.dispose();
  controller = createReconnectController({
    ...deps,
    isOnline: () => {
      try {
        return network().online;
      } catch {
        return true;
      }
    },
    isBackground: () => {
      try {
        return lifecycle() === "background";
      } catch {
        return false;
      }
    },
    onReconnectedHaptic: () => {
      if (platform.os === "ios" || platform.os === "android") {
        try {
          Haptics.notification("success");
        } catch {
          /* ignore */
        }
      }
    },
  });

  if (!monitorInstalled) {
    monitorInstalled = true;
    let lastOnline = true;
    let lastKind = "";
    let sawNet = false;
    effect(() => {
      const state = network();
      if (!sawNet) {
        sawNet = true;
        lastOnline = state.online;
        lastKind = state.kind;
        return;
      }
      const onlineChanged = state.online !== lastOnline;
      const kindChanged = state.kind !== lastKind;
      lastOnline = state.online;
      lastKind = state.kind;
      if (onlineChanged || kindChanged) {
        controller?.handleOnlineChange(state.online, kindChanged);
      }
    });

    let lastLife: "active" | "inactive" | "background" = "active";
    let leftActiveAt: number | null = null;
    effect(() => {
      const state = lifecycle();
      if (state === lastLife) return;
      const prev = lastLife;
      lastLife = state;
      if (state === "background") {
        if (prev === "active") leftActiveAt = Date.now();
        controller?.handleBackground();
        return;
      }
      if (prev === "background") {
        // Leaving background (to `active`, or via `inactive` on iOS / unfocused
        // desktop windows) always resumes suspension and probes liveness.
        const awayMs = leftActiveAt !== null ? Date.now() - leftActiveAt : 0;
        leftActiveAt = state === "active" ? null : Date.now();
        controller?.handleForeground(Math.max(awayMs, FOREGROUND_PROBE_AFTER_MS));
        return;
      }
      if (state === "active") {
        const awayMs = leftActiveAt !== null ? Date.now() - leftActiveAt : 0;
        leftActiveAt = null;
        if (awayMs >= FOREGROUND_PROBE_AFTER_MS) {
          controller?.handleForeground(awayMs);
        }
      } else if (prev === "active") {
        leftActiveAt = Date.now();
      }
    });

    let lastWake = wakeCount();
    effect(() => {
      const count = wakeCount();
      if (count !== lastWake) {
        lastWake = count;
        controller?.handleWake();
      }
    });
  }

  return controller;
}

export function startInitialConnect(): Promise<BootOutcome> {
  return controller ? controller.startInitialConnect() : Promise.resolve({ ok: false, serverRestarted: false });
}

export function reconnectNow(options?: { force?: boolean; quiet?: boolean }): Promise<BootOutcome> {
  return controller ? controller.reconnectNow(options) : Promise.resolve({ ok: false, serverRestarted: false });
}

export function notifySocketClosed(info: RpcCloseInfo): void {
  controller?.handleClose(info);
}

export function notifySocketSuperseded(): void {
  controller?.handleSuperseded();
}
