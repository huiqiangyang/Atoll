// Language-server state for the editor and the Problems panel.
//
// The backend pushes full replacements for one (path, producer) pair at a
// time: an empty list removes that producer's diagnostics for the path. The
// editor reads the union through `diagnosticsFor`, while the Problems panel
// uses `problems()` for a stable, severity-ordered flat list.
import { signal } from "nsh";
import type {
  EditorDiagnostic,
  EditorDiagnosticSeverity,
  EditorDiagnosticTag,
} from "nsh/base";
import { rpc } from "./rpc";

export const diagnosticsByPath = signal<Record<string, EditorDiagnostic[]>>({});

const EMPTY_DIAGNOSTICS: EditorDiagnostic[] = [];
// path -> producer (language server) -> that producer's complete list.
const byPath = new Map<string, Map<string, EditorDiagnostic[]>>();

const SEVERITY_RANK: Record<EditorDiagnosticSeverity, number> = {
  error: 0,
  warning: 1,
  info: 2,
  hint: 3,
};

export type Problem = {
  path: string;
  source: string;
  diagnostic: EditorDiagnostic;
};

export type ProblemCounts = {
  error: number;
  warning: number;
  info: number;
  hint: number;
  total: number;
};

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as UnknownRecord)
    : null;
}

function asPosition(value: unknown): { line: number; column: number } | null {
  const record = asRecord(value);
  if (!record) return null;
  const line = record.line;
  const column = record.column ?? record.col;
  if (typeof line !== "number" || !Number.isFinite(line) || line < 0) return null;
  if (typeof column !== "number" || !Number.isFinite(column) || column < 0) return null;
  return { line: Math.trunc(line), column: Math.trunc(column) };
}

function asSeverity(value: unknown): EditorDiagnosticSeverity {
  return value === "warning" || value === "info" || value === "hint" ? value : "error";
}

function asText(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return undefined;
}

function diagnosticFor(raw: UnknownRecord, producer: string): EditorDiagnostic | null {
  const range = asRecord(raw.range);
  const start = asPosition(range?.start);
  const end = asPosition(range?.end);
  if (!start || !end || typeof raw.message !== "string") return null;

  const source = asText(raw.source) || producer;
  const code = asText(raw.code);
  const tags: EditorDiagnosticTag[] = [];
  if (raw.unnecessary === true) tags.push("unnecessary");
  if (raw.deprecated === true) tags.push("deprecated");

  const diagnostic: EditorDiagnostic = {
    range: { start, end },
    severity: asSeverity(raw.severity),
    message: raw.message,
    source,
  };
  if (code !== undefined) diagnostic.code = code;
  if (tags.length) diagnostic.tags = tags;

  const codeDescription = asRecord(raw.codeDescription);
  if (typeof codeDescription?.href === "string" && codeDescription.href) {
    diagnostic.codeDescription = { href: codeDescription.href };
  }
  return diagnostic;
}

function publishPath(path: string, sources: Map<string, EditorDiagnostic[]> | undefined): void {
  const next = { ...diagnosticsByPath() };
  if (!sources || sources.size === 0) {
    if (!(path in next)) return;
    delete next[path];
  } else {
    next[path] = [...sources.values()].flat();
  }
  diagnosticsByPath.set(next);
}

function applyDiagnosticsEvent(event: UnknownRecord): void {
  const path = typeof event.path === "string" ? event.path : "";
  if (!path || !Array.isArray(event.items)) return;

  const producer = asText(event.source)?.trim() || "lsp";
  const items = event.items;
  const mapped: EditorDiagnostic[] = [];
  let malformed = false;
  for (const item of items) {
    const raw = asRecord(item);
    const diagnostic = raw ? diagnosticFor(raw, producer) : null;
    if (diagnostic) mapped.push(diagnostic);
    else malformed = true;
  }
  // A non-empty list with nothing we can read is a malformed event, not a
  // request to drop this producer's diagnostics. An empty list is valid.
  if (items.length > 0 && mapped.length === 0 && malformed) return;

  let sources = byPath.get(path);
  if (mapped.length === 0) {
    if (!sources?.delete(producer)) return;
    if (sources.size === 0) byPath.delete(path);
  } else {
    if (!sources) byPath.set(path, (sources = new Map()));
    sources.set(producer, mapped);
  }
  publishPath(path, sources);
}

export function diagnosticsFor(path: string): EditorDiagnostic[] {
  return diagnosticsByPath()[path] ?? EMPTY_DIAGNOSTICS;
}

/** Drops diagnostics for a path (and optionally a deleted/renamed subtree).
 *  A language server may publish the new path later; the old path must not
 *  linger in Problems in the meantime. */
export function clearAllDiagnostics(): void {
  if (byPath.size === 0 && Object.keys(diagnosticsByPath()).length === 0) return;
  byPath.clear();
  diagnosticsByPath.set({});
}

export function clearDiagnostics(path: string, includeChildren = false): void {
  const current = diagnosticsByPath();
  let next: Record<string, EditorDiagnostic[]> | null = null;
  for (const key of Object.keys(current)) {
    if (key !== path && !(includeChildren && key.startsWith(path + "/"))) continue;
    if (!next) next = { ...current };
    delete next[key];
    byPath.delete(key);
  }
  if (next) diagnosticsByPath.set(next);
}

function severityOf(diagnostic: EditorDiagnostic): EditorDiagnosticSeverity {
  return diagnostic.severity ?? "error";
}

/** Every diagnostic, grouped by path then severity then source position. */
export function problems(): Problem[] {
  // Read the signal so callers (and the panel) subscribe to replacements.
  diagnosticsByPath();
  const out: Problem[] = [];
  for (const [path, sources] of byPath) {
    for (const [source, items] of sources) {
      for (const diagnostic of items) out.push({ path, source, diagnostic });
    }
  }
  out.sort((a, b) => {
    if (a.path !== b.path) return a.path < b.path ? -1 : 1;
    const severity = SEVERITY_RANK[severityOf(a.diagnostic)] - SEVERITY_RANK[severityOf(b.diagnostic)];
    if (severity !== 0) return severity;
    const startA = a.diagnostic.range.start;
    const startB = b.diagnostic.range.start;
    if (startA.line !== startB.line) return startA.line - startB.line;
    if (startA.column !== startB.column) return startA.column - startB.column;
    if (a.source !== b.source) return a.source < b.source ? -1 : 1;
    return a.diagnostic.message < b.diagnostic.message ? -1 : a.diagnostic.message > b.diagnostic.message ? 1 : 0;
  });
  return out;
}

export function problemCounts(): ProblemCounts {
  // Read the signal so the summary updates with the list.
  diagnosticsByPath();
  const counts: ProblemCounts = { error: 0, warning: 0, info: 0, hint: 0, total: 0 };
  for (const sources of byPath.values()) {
    for (const items of sources.values()) {
      for (const diagnostic of items) {
        counts[severityOf(diagnostic)] += 1;
        counts.total += 1;
      }
    }
  }
  return counts;
}

// The server may still be connecting when the app starts. A short poll asks
// once the socket is ready; `adoptProject` also asks whenever a project opens.
let resendTimer: number | undefined;
let resendAttempts = 0;
const RESEND_INTERVAL = 100;
const RESEND_ATTEMPTS = 50;

export function resendDiagnostics(): void {
  if (rpc.status === "ready") {
    if (resendTimer !== undefined) {
      clearTimeout(resendTimer);
      resendTimer = undefined;
    }
    resendAttempts = 0;
    void rpc.invoke("lsp_resend_diagnostics").catch(() => undefined);
    return;
  }
  if (rpc.status !== "connecting" || resendTimer !== undefined || resendAttempts >= RESEND_ATTEMPTS) return;
  resendTimer = setTimeout(() => {
    resendTimer = undefined;
    resendAttempts += 1;
    resendDiagnostics();
  }, RESEND_INTERVAL);
}

let initialized = false;

export function initLsp(): void {
  if (initialized) return;
  initialized = true;
  rpc.on("ide", (payload) => {
    const event = asRecord(payload);
    if (!event || event.type !== "diagnostics") return;
    applyDiagnosticsEvent(event);
  });
  resendDiagnostics();
}
