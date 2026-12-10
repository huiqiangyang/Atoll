// LSP features of the editor: completion, hover cards and go-to-definition.
//
// The nsh Editor owns the interaction (when it asks, how answers are shown);
// this module translates between the editor's positions/items and the
// atoll-server `lsp_*` commands, and keeps the few pieces of UI state the
// editor cannot own itself (the hover card, and the latest request ids used to
// drop stale answers).
import { signal } from "nsh";
import type { Bounds } from "nsh";
import type {
  EditorCompletionItem,
  EditorCompletionKind,
  EditorCompletionRequest,
  EditorDefinitionRequest,
  EditorDiagnostic,
  EditorDiagnosticSeverity,
  EditorHoverEvent,
  EditorInlineCompletionRequest,
  EditorRange,
} from "nsh/base";
import { rpc, errorText } from "./rpc";
import { M, T } from "./theme";
import { activeTab, editorRuntime, openPath, revealLine, showNotice, tabs } from "./workbench";
import { findUsages } from "./usages";
import { chooseLocation } from "./location-chooser";
import { toNavLocations } from "./lsp-nav";

type LspPos = { line: number; col: number };
type LspRange = { start: LspPos; end: LspPos };
type LspMarkup = string | { kind?: string; value?: string } | null | undefined;

type LspCompletionItem = {
  label?: string | null;
  labelDetail?: string | null;
  labelDescription?: string | null;
  kind?: string | null;
  detail?: string | null;
  documentation?: LspMarkup;
  insertText?: string | null;
  filterText?: string | null;
  sortText?: string | null;
  range?: LspRange | null;
  replaceRange?: LspRange | null;
  deprecated?: boolean;
};

type LspCompletionList = { isIncomplete?: boolean; items?: LspCompletionItem[] } | null;
type LspInlineCompletionItem = { insertText?: string | null; range?: LspRange | null };
type LspHover = { contents?: LspMarkup; range?: LspRange | null } | null;
type LspLocation = { path?: string | null; range?: LspRange | null; uri?: string | null };

const COMPLETION_KINDS = new Set<string>([
  "text",
  "method",
  "function",
  "constructor",
  "field",
  "variable",
  "class",
  "interface",
  "module",
  "property",
  "unit",
  "value",
  "enum",
  "keyword",
  "snippet",
  "color",
  "file",
  "reference",
  "folder",
  "enumMember",
  "constant",
  "struct",
  "event",
  "operator",
  "typeParameter",
]);

/** What asks the editor for completions without a word being typed. */
export const completionTriggers = [".", "(", ":", "<"];

function toLspPos(position: { line: number; column: number }): LspPos {
  return { line: position.line, col: position.column };
}

function toEditorRange(range: LspRange | null | undefined): EditorRange | undefined {
  if (!range || !range.start || !range.end) return undefined;
  return {
    start: { line: range.start.line, column: range.start.col },
    end: { line: range.end.line, column: range.end.col },
  };
}

function markupValue(markup: LspMarkup): string {
  if (typeof markup === "string") return markup;
  return markup && typeof markup.value === "string" ? markup.value : "";
}

/** A language server's Markdown without the Markdown: the hover card shows plain text. */
export function plainMarkdown(markup: LspMarkup): string {
  let value = markupValue(markup);
  if (!value) return "";
  value = value.replace(/\r\n?/g, "\n");
  value = value.replace(/^\s*```[^\n]*$/gm, "");
  value = value.replace(/^\s{0,3}#{1,6}\s+/gm, "");
  value = value.replace(/`([^`\n]+)`/g, "$1");
  value = value.replace(/\*\*([^*\n]+)\*\*/g, "$1");
  value = value.replace(/__([^_\n]+)__/g, "$1");
  value = value.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1");
  value = value.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  value = value.replace(/^\s*[-*+]\s+/gm, "• ");
  value = value.replace(/[ \t]+$/gm, "");
  value = value.replace(/\n{3,}/g, "\n\n").trim();
  return value;
}

function mapCompletionItem(item: LspCompletionItem): EditorCompletionItem | null {
  const label = typeof item.label === "string" ? item.label : "";
  if (!label) return null;
  const mapped: EditorCompletionItem = { label };

  if (item.kind && COMPLETION_KINDS.has(item.kind)) mapped.kind = item.kind as EditorCompletionKind;
  const detail = item.detail ?? item.labelDescription ?? item.labelDetail ?? null;
  if (detail) mapped.detail = detail;
  const documentation = plainMarkdown(item.documentation);
  if (documentation) mapped.documentation = documentation;
  if (typeof item.insertText === "string" && item.insertText && item.insertText !== label) {
    mapped.insertText = item.insertText;
  }
  if (item.filterText) mapped.filterText = item.filterText;
  if (item.sortText) mapped.sortText = item.sortText;

  const range = toEditorRange(item.range ?? item.replaceRange ?? null);
  if (range) mapped.range = range;
  return mapped;
}

function docOpen(doc: number): boolean {
  return tabs().some((tab) => tab.doc === doc);
}

function isActive(doc: number): boolean {
  return activeTab()?.doc === doc;
}

function cancelRequest(id: number): void {
  if (!id) return;
  void rpc.invoke("cancel_request", { id }).catch(() => undefined);
}

// ---------------------------------------------------------------------------
// Completion
// ---------------------------------------------------------------------------

let latestCompletionId = 0;
let pendingCompletionId = 0;

function completionTrigger(event: EditorCompletionRequest): string | null {
  if (event.trigger === "character") return event.character ?? null;
  if (event.trigger === "invoked") return "invoked";
  return null;
}

export function requestCompletion(event: EditorCompletionRequest, doc: number): void {
  latestCompletionId = event.id;
  if (pendingCompletionId && pendingCompletionId !== event.id) cancelRequest(pendingCompletionId);
  pendingCompletionId = event.id;
  void rpc
    .invoke<LspCompletionList>("lsp_completion", {
      request: event.id,
      doc,
      pos: toLspPos(event.position),
      trigger: completionTrigger(event),
    })
    .then((list) => {
      if (pendingCompletionId === event.id) pendingCompletionId = 0;
      if (latestCompletionId !== event.id || !docOpen(doc) || !isActive(doc)) return;
      const items: EditorCompletionItem[] = [];
      for (const raw of list?.items ?? []) {
        const item = mapCompletionItem(raw);
        if (item) items.push(item);
      }
      editorRuntime.ref?.presentCompletions(event.id, items, Boolean(list?.isIncomplete));
    })
    .catch(() => {
      if (pendingCompletionId === event.id) pendingCompletionId = 0;
    });
}

// ---------------------------------------------------------------------------
// Inline completion (ghost text)
// ---------------------------------------------------------------------------

let latestInlineCompletionId = 0;
let pendingInlineCompletionId = 0;

export function requestInlineCompletion(event: EditorInlineCompletionRequest, doc: number): void {
  latestInlineCompletionId = event.id;
  if (pendingInlineCompletionId && pendingInlineCompletionId !== event.id) {
    cancelRequest(pendingInlineCompletionId);
  }
  pendingInlineCompletionId = event.id;
  void rpc
    .invoke<LspInlineCompletionItem[]>("lsp_inline_completion", {
      request: event.id,
      doc,
      pos: toLspPos(event.position),
      automatic: true,
    })
    .then((items) => {
      if (pendingInlineCompletionId === event.id) pendingInlineCompletionId = 0;
      if (latestInlineCompletionId !== event.id || !docOpen(doc) || !isActive(doc)) return;
      const item = Array.isArray(items)
        ? items.find((candidate) => typeof candidate?.insertText === "string" && candidate.insertText.length > 0)
        : undefined;
      if (!item || typeof item.insertText !== "string") {
        editorRuntime.ref?.hideInlineCompletion();
        return;
      }
      // nsh's EditorRef.presentInlineCompletion(id, text) has no range
      // argument: the suggestion is always inserted at the caret. The common
      // server/plugin case (`range == null`, insert at caret) is exact; a
      // replace-range suggestion is still shown as ghost text, but nsh cannot
      // replace the earlier text until its API grows that argument.
      editorRuntime.ref?.presentInlineCompletion(event.id, item.insertText);
    })
    .catch(() => {
      if (pendingInlineCompletionId === event.id) pendingInlineCompletionId = 0;
    });
}

// ---------------------------------------------------------------------------
// Hover card
// ---------------------------------------------------------------------------

export type HoverDiagnostic = {
  message: string;
  severity: EditorDiagnosticSeverity;
};

export type HoverCardState = {
  /** The hover's sequence, so a new hover replaces the card even at the same place. */
  key: number;
  bounds: Bounds;
  text: string;
  diagnostics: HoverDiagnostic[];
};

export const hoverCard = signal<HoverCardState | null>(null);

// Editor request ids are small; the hover requests this module starts use a
// high range so `cancel_request` never cancels an editor-owned request.
const HOVER_REQUEST_BASE = 2_000_000_000;
let hoverSeq = 0;
let hoverTimer: number | undefined;
let hoverPendingId = 0;
let hoverDoc = -1;

function cancelHoverPending(): void {
  if (hoverPendingId) {
    cancelRequest(hoverPendingId);
    hoverPendingId = 0;
  }
}

function hoverDiagnostics(diagnostics: EditorDiagnostic[] | null | undefined): HoverDiagnostic[] {
  const mapped: HoverDiagnostic[] = [];
  for (const diagnostic of diagnostics ?? []) {
    if (!diagnostic || !diagnostic.message) continue;
    mapped.push({ message: diagnostic.message, severity: diagnostic.severity ?? "error" });
  }
  return mapped;
}

export function requestHover(event: EditorHoverEvent, doc: number): void {
  const seq = ++hoverSeq;
  hoverDoc = doc;
  if (hoverTimer !== undefined) clearTimeout(hoverTimer);
  cancelHoverPending();
  hoverCard.set(null);
  hoverTimer = setTimeout(() => {
    hoverTimer = undefined;
    if (seq !== hoverSeq || hoverDoc !== doc) return;
    const request = HOVER_REQUEST_BASE + seq;
    hoverPendingId = request;
    void rpc
      .invoke<LspHover>("lsp_hover", { request, doc, pos: toLspPos(event.position) })
      .then((hover) => {
        if (hoverPendingId === request) hoverPendingId = 0;
        if (seq !== hoverSeq || hoverDoc !== doc) return;
        if (!docOpen(doc) || !isActive(doc)) return;
        const text = plainMarkdown(hover?.contents);
        const diagnostics = hoverDiagnostics(event.diagnostics);
        if (!text && diagnostics.length === 0) return;
        hoverCard.set({ key: seq, bounds: event.pageBounds, text, diagnostics });
      })
      .catch(() => {
        if (hoverPendingId === request) hoverPendingId = 0;
      });
  }, 140);
}

export function endHover(): void {
  hoverSeq++;
  hoverDoc = -1;
  if (hoverTimer !== undefined) {
    clearTimeout(hoverTimer);
    hoverTimer = undefined;
  }
  cancelHoverPending();
  hoverCard.set(null);
}

export function diagnosticColor(severity: EditorDiagnosticSeverity): string {
  if (severity === "error") return T.danger;
  if (severity === "warning") return T.warning;
  if (severity === "info") return T.link;
  return T.muted;
}

// ---------------------------------------------------------------------------
// Definition
// ---------------------------------------------------------------------------

let latestDefinitionId = 0;

export function requestDefinition(event: EditorDefinitionRequest, doc: number): void {
  latestDefinitionId = event.id;
  if (event.trigger !== "hover") editorRuntime.ref?.hideDefinitionLink();
  void rpc
    .invoke<LspLocation[]>("lsp_goto", {
      doc,
      pos: toLspPos(event.position),
      kind: "definition",
    })
    .then((raw) => {
      const results = Array.isArray(raw) ? raw : [];
      if (event.trigger === "hover") {
        if (latestDefinitionId !== event.id || !docOpen(doc) || !isActive(doc)) return;
        if (results.length > 0) editorRuntime.ref?.presentDefinitionLink(event.id, event.range);
        return;
      }
      if (!docOpen(doc)) return;
      if (results.length === 0) {
        if (event.trigger === "key") showNotice("No definition found");
        return;
      }
      const target = results[0];
      const path = target.path || target.uri;
      if (!path) return;
      // IDEA: Mod-click on a declaration shows its usages; on a usage it
      // jumps to the declaration.
      if (event.trigger === "press" && activeTab()?.path === path && target.range) {
        const range = target.range;
        const onDeclaration = event.position.line >= range.start.line
          && event.position.line <= range.end.line
          && (event.position.line !== range.start.line || event.position.column >= range.start.col)
          && (event.position.line !== range.end.line || event.position.column <= range.end.col);
        if (onDeclaration) {
          void findUsages();
          return;
        }
      }
      // IDEA: several definitions open the chooser instead of the first hit.
      if (results.length > 1) {
        chooseLocation("Definitions", toNavLocations(results));
        return;
      }
      void openPath(path).then(() => {
        const line = target.range?.start?.line;
        if (line !== undefined) revealLine(line);
      });
    })
    .catch((error) => {
      if (event.trigger === "key") showNotice(`Go to definition failed: ${errorText(error)}`);
    });
}

/** Drops cards and pending answers when the editor moves to another document. */
export function clearLspTransient(): void {
  endHover();
  latestDefinitionId = 0;
  latestCompletionId = 0;
  latestInlineCompletionId = 0;
  if (pendingCompletionId) {
    cancelRequest(pendingCompletionId);
    pendingCompletionId = 0;
  }
  if (pendingInlineCompletionId) {
    cancelRequest(pendingInlineCompletionId);
    pendingInlineCompletionId = 0;
  }
  editorRuntime.ref?.hideCompletions();
  editorRuntime.ref?.hideInlineCompletion();
  editorRuntime.ref?.hideDefinitionLink();
}
