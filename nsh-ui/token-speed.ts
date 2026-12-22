// Live model output speed for the Agent session header.
//
// ACP streams a reply as text chunks but does not report per-chunk token
// counts, so count the text the model emits and estimate tokens from it (four
// ASCII characters or roughly one non-ASCII character per token). Each task
// keeps its own meter; the header hides the chip once its session stops
// emitting text for a moment.
import { signal } from "nsh";

/** Estimated output tokens per second by task id; tasks without output are absent. */
export const agentTokenSpeeds = signal<Record<string, number>>({});

type Meter = {
  total: number;
  lastAt: number;
  sampledTotal: number;
  sampledAt: number;
};

const meters = new Map<string, Meter>();
const SAMPLE_MS = 500;
const HIDE_AFTER_MS = 1500;
let timer: ReturnType<typeof setInterval> | null = null;

/** Estimated tokens in a streamed model text fragment. */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  let ascii = 0;
  let other = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) ascii++;
    else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      other++;
      i++;
    } else other++;
  }
  return ascii / 4 + other;
}

function sample(): void {
  const now = Date.now();
  const next = { ...agentTokenSpeeds() };
  let changed = false;
  for (const [task, meter] of meters) {
    const idle = now - meter.lastAt;
    if (idle >= HIDE_AFTER_MS) {
      meters.delete(task);
      if (task in next) {
        delete next[task];
        changed = true;
      }
      continue;
    }
    const elapsed = Math.max(0.1, (now - meter.sampledAt) / 1000);
    const delta = Math.max(0, meter.total - meter.sampledTotal);
    meter.sampledTotal = meter.total;
    meter.sampledAt = now;
    if (delta > 0) {
      const rate = Math.max(1, Math.round(delta / elapsed));
      if (next[task] !== rate) {
        next[task] = rate;
        changed = true;
      }
    }
  }
  if (changed) agentTokenSpeeds.set(next);
  if (meters.size === 0 && timer !== null) {
    clearInterval(timer);
    timer = null;
  }
}

/** Counts model text streamed into an `agent` or `thought` entry of `task`. */
export function recordTokenOutput(task: string, text: string): void {
  if (!task) return;
  const tokens = estimateTokens(text);
  if (tokens <= 0) return;
  const now = Date.now();
  let meter = meters.get(task);
  if (!meter) {
    meter = { total: 0, lastAt: now, sampledTotal: 0, sampledAt: now };
    meters.set(task, meter);
  }
  meter.total += tokens;
  meter.lastAt = now;
  if (timer === null) timer = setInterval(sample, SAMPLE_MS);
}
