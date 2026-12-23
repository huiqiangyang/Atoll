// Code actions, Rename, Reformat Code, Optimize Imports and the Find Usages
// command entry points. The host owns the language server and the workspace
// edit transaction; this module owns the IDE-shaped UI around it.
import { Overlay, Scroll, Text, View, effect, keymap, signal } from "nsh";
import type { Bounds } from "nsh";
import { Dialog, Input } from "nsh/base";
import type { EditorBounds, EditorRange } from "nsh/base";
import { Button } from "./ui-button";
import { MenuItem } from "./ui-menu-item";
import { M, S, T, disabled, focusRing, fs } from "./theme";
import { Icon } from "./ui";
import { fileIcon } from "./file-icons";
import { errorText, rpc, RpcError } from "./rpc";
import { startProgress } from "./progress";
import { prefs } from "./settings";
import {
  activeTab,
  editorRuntime,
  relativePath,
  requestSync,
  scheduleTreeRefresh,
  showNotice,
  type Tab,
} from "./workbench";
import { findUsages } from "./usages";

type LspPos = { line: number; col: number };
type LspRange = { start: LspPos; end: LspPos };
type TextEdit = { range: LspRange; new_text: string };
type FileEdit =
  | { kind: "edit"; path: string; edits: TextEdit[]; version?: number | null }
  | { kind: "create"; path: string; overwrite: boolean }
  | { kind: "rename"; from: string; to: string }
  | { kind: "delete"; path: string; recursive: boolean };
type WorkspaceEdit = { files: FileEdit[]; preconditions?: Array<{ path: string; hash: string }> };
type CodeAction = {
  title: string;
  kind?: string | null;
  isPreferred?: boolean;
  disabledReason?: string | null;
  edit?: WorkspaceEdit | null;
  command?: { title: string; command: string; arguments: string[] } | null;
  data?: string | null;
  server?: number;
};
type Renamed = { preview?: boolean; edit: WorkspaceEdit; incomplete?: string | null };

const CODE_ACTION_BASE = 3_200_000_000;
const RENAME_BASE = 3_300_000_000;
let requestSeq = 0;

function inputStyle() {
  return {
    height: 30,
    paddingHorizontal: 9,
    borderRadius: M.controlRadius,
    borderWidth: 1,
    get borderColor() {
      return T.borderStrong;
    },
    get backgroundColor() {
      return T.island;
    },
    get color() {
      return T.fg;
    },
    fontSize: M.ui,
    fontFamily: T.ui,
    placeholderColor: T.faint,
  } as const;
}

function toLspPos(position: { line: number; column: number }): LspPos {
  return { line: position.line, col: position.column };
}

function toLspRange(range: EditorRange): LspRange {
  return { start: toLspPos(range.start), end: toLspPos(range.end) };
}

function positionBefore(a: { line: number; column: number }, b: { line: number; column: number }): boolean {
  return a.line < b.line || (a.line === b.line && a.column < b.column);
}

function normalizeSelection(selection: { anchor: { line: number; column: number }; head: { line: number; column: number } }): EditorRange {
  return positionBefore(selection.anchor, selection.head)
    ? { start: selection.anchor, end: selection.head }
    : { start: selection.head, end: selection.anchor };
}

function sliceRange(text: string, range: LspRange): string {
  const lines = text.split("\n");
  if (range.start.line === range.end.line) {
    return (lines[range.start.line] ?? "").slice(range.start.col, range.end.col);
  }
  const out = [(lines[range.start.line] ?? "").slice(range.start.col)];
  for (let line = range.start.line + 1; line < range.end.line; line++) out.push(lines[line] ?? "");
  out.push((lines[range.end.line] ?? "").slice(0, range.end.col));
  return out.join("\n");
}

type CurrentDoc = { tab: Tab; doc: number; ref: NonNullable<typeof editorRuntime.ref>; caret: LspPos; range: EditorRange | null };

async function currentDoc(): Promise<CurrentDoc | null> {
  const tab = activeTab();
  const ref = editorRuntime.ref;
  if (!tab || tab.kind !== "doc" || !ref) {
    showNotice("Open a file first");
    return null;
  }
  if (tab.readOnly) {
    showNotice("This file is read-only");
    return null;
  }
  await requestSync(tab.doc);
  const synced = activeTab();
  if (!synced || synced.doc !== tab.doc || synced.kind !== "doc") return null;
  const selections = await ref.selections();
  const primary = selections[selections.length - 1];
  if (!primary) return null;
  const range = normalizeSelection(primary);
  return {
    tab: synced,
    doc: synced.doc,
    ref,
    caret: toLspPos(primary.head),
    range: range.start.line === range.end.line && range.start.column === range.end.column ? null : range,
  };
}

function isUnavailable(error: unknown): boolean {
  return error instanceof RpcError && (error.kind === "notFound" || error.kind === "unavailable");
}

// ---------------------------------------------------------------------------
// Code actions
// ---------------------------------------------------------------------------

export type CodeActionMenuState = {
  doc: number;
  path: string;
  bounds: Bounds;
  actions: CodeAction[];
  loading: boolean;
  error: string;
};

export const codeActionMenu = signal<CodeActionMenuState | null>(null);
const selectedAction = signal(0);
let codeActionSeq = 0;
let codeActionRequest = 0;

function statusBounds(bounds: Bounds | null | undefined): Bounds {
  return bounds ?? { origin: { x: 0, y: 0 }, size: { width: 0, height: 0 } };
}

export function closeCodeActions(): void {
  codeActionSeq++;
  if (codeActionRequest) {
    void rpc.invoke("cancel_request", { id: codeActionRequest }).catch(() => undefined);
    codeActionRequest = 0;
  }
  codeActionMenu.set(null);
}

async function loadCodeActions(doc: number, path: string, range: EditorRange, bounds: Bounds | null | undefined): Promise<void> {
  const mine = ++codeActionSeq;
  codeActionMenu.set({ doc, path, bounds: statusBounds(bounds), actions: [], loading: true, error: "" });
  selectedAction.set(0);
  const request = CODE_ACTION_BASE + mine;
  codeActionRequest = request;
  let actions: CodeAction[] = [];
  try {
    const query = await rpc.invoke<{ actions?: CodeAction[] }>("lsp_code_action_query", {
      request,
      doc,
      range: toLspRange(range),
      only: [],
    });
    actions = Array.isArray(query?.actions) ? query.actions : [];
  } catch (error) {
    if (mine !== codeActionSeq) return;
    if (error instanceof RpcError && error.kind === "cancelled") return;
    if (isUnavailable(error)) {
      try {
        actions = await rpc.invoke<CodeAction[]>("lsp_code_actions", {
          doc,
          range: toLspRange(range),
          only: [],
        });
      } catch (fallback) {
        if (mine !== codeActionSeq) return;
        const message = errorText(fallback);
        codeActionMenu.set({ doc, path, bounds: statusBounds(bounds), actions: [], loading: false, error: message });
        showNotice(`Code actions unavailable: ${message}`);
        return;
      }
    } else {
      const message = errorText(error);
      codeActionMenu.set({ doc, path, bounds: statusBounds(bounds), actions: [], loading: false, error: message });
      showNotice(`Code actions failed: ${message}`);
      return;
    }
  } finally {
    if (codeActionRequest === request) codeActionRequest = 0;
  }
  if (mine !== codeActionSeq) return;
  if (actions.length === 0) {
    codeActionMenu.set(null);
    showNotice("No code actions available here");
    return;
  }
  codeActionMenu.set({ doc, path, bounds: statusBounds(bounds), actions, loading: false, error: "" });
  selectedAction.set(firstEnabled(actions));
}

export async function requestCodeActions(): Promise<void> {
  const current = await currentDoc();
  if (!current) return;
  const at = { line: current.caret.line, column: current.caret.col };
  const range: EditorRange = current.range ?? { start: at, end: at };
  let bounds: Bounds | null = null;
  try {
    bounds = (await current.ref.rangeBounds(range))[0]?.pageBounds ?? null;
  } catch {
    // The menu still opens at the top-left if the caret has no box yet.
  }
  await loadCodeActions(current.doc, current.tab.path, range, bounds);
}

export async function codeActionsAt(event: {
  range: EditorRange;
  position: { line: number; column: number };
  bounds?: EditorBounds | null;
}): Promise<void> {
  const tab = activeTab();
  if (!tab || tab.kind !== "doc" || tab.readOnly) return;
  await requestSync(tab.doc);
  const synced = activeTab();
  if (!synced || synced.doc !== tab.doc || synced.kind !== "doc") return;
  await loadCodeActions(synced.doc, synced.path, event.range, event.bounds?.pageBounds);
}

function actionGroup(action: CodeAction): string {
  const kind = action.kind ?? "";
  if (kind.startsWith("quickfix")) return "Quick Fix";
  if (kind.startsWith("refactor")) return "Refactor";
  if (kind.startsWith("source")) return "Source";
  return "Actions";
}

type ActionRow = { action: CodeAction; index: number; group: string; first: boolean };

function firstEnabled(actions: CodeAction[]): number {
  const index = actions.findIndex((action) => !action.disabledReason);
  return index >= 0 ? index : 0;
}

function moveActionSelection(delta: number): void {
  const rows = menuRows();
  if (!rows.length) return;
  let index = selectedAction();
  for (let step = 0; step < rows.length; step++) {
    index = (index + delta + rows.length) % rows.length;
    if (!rows[index]?.action.disabledReason) {
      selectedAction.set(index);
      return;
    }
  }
}

function actionRows(actions: CodeAction[]): ActionRow[] {
  const rows: ActionRow[] = [];
  let last = "";
  actions.forEach((action, index) => {
    const group = actionGroup(action);
    rows.push({ action, index, group, first: group !== last });
    last = group;
  });
  return rows;
}

async function applyCodeAction(action: CodeAction): Promise<void> {
  const state = codeActionMenu();
  if (!state || state.loading) return;
  if (action.disabledReason) {
    showNotice(action.disabledReason);
    return;
  }
  closeCodeActions();
  const progress = startProgress("Applying code action…", { detail: action.title });
  try {
    await requestSync(state.doc);
    await rpc.invoke("lsp_apply_code_action", { doc: state.doc, action });
    scheduleTreeRefresh();
    progress.finish("Code action applied");
  } catch (error) {
    progress.fail(`Code action failed: ${errorText(error)}`);
  }
}

const menuRows = () => actionRows(codeActionMenu()?.actions ?? []);

let actionKeyDisposers: Array<() => void> = [];

function bindActionKeys(): void {
  unbindActionKeys();
  actionKeyDisposers.push(
    keymap.bind("down", () => moveActionSelection(1), { when: "always", overFocused: true }),
    keymap.bind("up", () => moveActionSelection(-1), { when: "always", overFocused: true }),
    keymap.bind("enter", () => {
      const row = menuRows()[selectedAction()];
      if (row) void applyCodeAction(row.action);
    }, { when: "always", overFocused: true }),
    keymap.bind("escape", closeCodeActions, { when: "always", overFocused: true }),
  );
}

function unbindActionKeys(): void {
  for (const dispose of actionKeyDisposers) dispose();
  actionKeyDisposers = [];
}

export function CodeActionMenu() {
  effect(() => {
    if (codeActionMenu()) bindActionKeys();
    else unbindActionKeys();
  });
  return (
    <If when={codeActionMenu()}>
      {(state) => (
        <Overlay
          anchor={state().bounds}
          placement="bottom"
          align="start"
          offset={4}
          onPressOutside={closeCodeActions}
          onCancel={closeCodeActions}
        >
          <View
            testID="code-action-menu"
            style={{
              width: 360,
              maxWidth: "90%",
              maxHeight: 420,
              borderRadius: M.islandRadius,
              borderWidth: 1,
              borderColor: T.borderStrong,
              backgroundColor: T.popup,
              overflow: "hidden",
              boxShadow: T.shadowMenu,
            }}
          >
            <View style={{ paddingHorizontal: 10, paddingTop: 8, paddingBottom: 6, borderBottomWidth: 1, borderBottomColor: T.border }}>
              <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
                Code actions · {relativePath(state().path)}
              </Text>
            </View>
            <Scroll style={{ maxHeight: 365 }}>
              <View style={{ padding: 4 }}>
                <If when={state().loading}>
                  <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui, padding: 10 }}>
                    Looking for actions…
                  </Text>
                </If>
                <If when={state().error}>
                  <Text style={{ color: T.danger, fontSize: M.small, fontFamily: T.ui, padding: 10 }}>
                    {state().error}
                  </Text>
                </If>
                <Each of={menuRows()} key={(row) => `${row.index}:${row.action.title}`}>
                  {(row) => (
                    <View>
                      <If when={row().first}>
                        <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui, paddingHorizontal: 8, paddingTop: 6, paddingBottom: 4 }}>
                          {row().group}
                        </Text>
                      </If>
                      <Button
                        onPress={() => void applyCodeAction(row().action)}
                        disabled={!!row().action.disabledReason || state().loading}
                        style={{
                          minHeight: 30,
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 8,
                          paddingHorizontal: 8,
                          borderRadius: M.controlRadius,
                          backgroundColor: selectedAction() === row().index ? T.selected : "transparent",
                          cursor: row().action.disabledReason ? "default" : "pointer",
                        }}
                        hoverStyle={{ backgroundColor: selectedAction() === row().index ? T.selected : T.hover }}
                        disabledStyle={{ opacity: 0.45 }}
                        focusVisibleStyle={focusRing}
                        accessibilityLabel={row().action.title}
                      >
                        <Icon name={actionGroup(row().action) === "Quick Fix" ? "intention-bulb" : "file-text"} size={15} />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={{ color: T.fg, fontSize: M.ui, fontFamily: T.ui, numberOfLines: 2 }}>
                            {row().action.title}
                          </Text>
                          <If when={row().action.disabledReason}>
                            <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
                              {row().action.disabledReason}
                            </Text>
                          </If>
                          <If when={row().action.isPreferred && !row().action.disabledReason}>
                            <Text style={{ color: T.accent, fontSize: M.tiny, fontFamily: T.ui }}>Preferred</Text>
                          </If>
                        </View>
                      </Button>
                    </View>
                  )}
                </Each>
              </View>
            </Scroll>
          </View>
        </Overlay>
      )}
    </If>
  );
}

// ---------------------------------------------------------------------------
// Rename
// ---------------------------------------------------------------------------

export type RenameState = {
  doc: number;
  path: string;
  pos: LspPos;
  name: string;
  draft: string;
  error: string;
  busy: boolean;
};

export type RenamePreviewState = {
  target: string;
  renamed: Renamed;
  error: string;
  busy: boolean;
};

export const renameState = signal<RenameState | null>(null);
export const renamePreview = signal<RenamePreviewState | null>(null);

function resetRename(): void {
  renameState.set(null);
  renamePreview.set(null);
}

export function cancelRename(): void {
  if (renameState()?.busy || renamePreview()?.busy) return;
  resetRename();
}

export async function requestRename(): Promise<void> {
  const current = await currentDoc();
  if (!current) return;
  const progress = startProgress("Preparing rename…");
  try {
    const prepared = await rpc.invoke<LspRange | null>("lsp_prepare_rename", {
      doc: current.doc,
      pos: current.caret,
    });
    if (!prepared) {
      progress.fail("Cannot rename this element");
      return;
    }
    const name = sliceRange(current.tab.text, prepared).trim();
    renameState.set({
      doc: current.doc,
      path: current.tab.path,
      pos: current.caret,
      name,
      draft: name,
      error: "",
      busy: false,
    });
    progress.finish("Rename ready");
  } catch (error) {
    if (error instanceof RpcError && error.kind === "cancelled") {
      progress.finish("Rename cancelled");
      return;
    }
    progress.fail(`Rename is not available here: ${errorText(error)}`);
  }
}

export async function submitRename(): Promise<void> {
  const state = renameState();
  if (!state || state.busy) return;
  const draft = state.draft.trim();
  if (!draft) {
    renameState.set({ ...state, error: "Enter a name" });
    return;
  }
  if (draft === state.name) {
    resetRename();
    return;
  }
  renameState.set({ ...state, busy: true, error: "" });
  const progress = startProgress("Renaming…", { detail: state.name });
  try {
    await requestSync(state.doc);
    const renamed = await rpc.invoke<Renamed>("lsp_rename", {
      request: RENAME_BASE + ++requestSeq,
      doc: state.doc,
      pos: state.pos,
      newName: draft,
    });
    const files = renamed.edit?.files ?? [];
    if (files.length === 0) {
      resetRename();
      progress.finish("Nothing to rename");
      return;
    }
    if (needsRenamePreview(renamed)) {
      renameState.set(null);
      renamePreview.set({ target: draft, renamed, error: "", busy: false });
      progress.finish("Rename preview ready");
      return;
    }
    progress.detail("Applying changes…");
    await applyRenameEdit(renamed.edit);
    resetRename();
    progress.finish(`Renamed to ${draft}`);
  } catch (error) {
    if (error instanceof RpcError && error.kind === "cancelled") {
      renameState.set({ ...state, busy: false });
      progress.finish("Rename cancelled");
      return;
    }
    renameState.set({ ...state, busy: false, error: errorText(error) });
    progress.fail(`Rename failed: ${errorText(error)}`);
  }
}

function needsRenamePreview(renamed: Renamed): boolean {
  if (renamed.preview) return true;
  const files = renamed.edit?.files ?? [];
  if (files.length > 1) return true;
  return files.some((file) => file.kind !== "edit");
}

async function applyRenameEdit(edit: WorkspaceEdit): Promise<void> {
  await rpc.invoke("apply_workspace_edit", { edit });
  scheduleTreeRefresh();
}

export async function confirmRenamePreview(): Promise<void> {
  const preview = renamePreview();
  if (!preview || preview.busy) return;
  renamePreview.set({ ...preview, busy: true, error: "" });
  const progress = startProgress("Applying rename…", { detail: preview.target });
  try {
    await applyRenameEdit(preview.renamed.edit);
    const target = preview.target;
    resetRename();
    progress.finish(`Renamed to ${target}`);
  } catch (error) {
    renamePreview.set({ ...preview, busy: false, error: errorText(error) });
    progress.fail(`Rename failed: ${errorText(error)}`);
  }
}

function fileEditLabel(file: FileEdit): string {
  if (file.kind === "edit") return `${file.edits.length} change${file.edits.length === 1 ? "" : "s"}`;
  if (file.kind === "create") return "Create file";
  if (file.kind === "rename") return `Rename to ${file.to}`;
  return "Delete file";
}

function fileEditPath(file: FileEdit): string {
  return file.kind === "rename" ? file.from : file.path;
}

export function RenameDialog() {
  const state = () => renameState();
  return (
    <Dialog
      open={!!state()}
      animation="fade"
      accessibilityLabel="Rename Symbol"
      onOpenChange={(event) => {
        if (!event.open) cancelRename();
      }}
      backdropStyle={{ backgroundColor: T.scrim }}
      style={{
        width: 460,
        maxWidth: "92%",
        margin: "auto",
        borderRadius: M.islandRadius,
        borderWidth: 1,
        borderColor: T.borderStrong,
        backgroundColor: T.popup,
        overflow: "hidden",
        boxShadow: T.shadowDialog,
      }}
    >
      <View style={{ padding: 20, gap: 11 }}>
        <Text style={{ color: T.fgStrong, fontSize: fs(15), fontWeight: "600", fontFamily: T.ui }}>
          Rename Symbol
        </Text>
        <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 1 }}>
          {state() ? relativePath(state()!.path) : ""}
        </Text>
        <Input autoCorrect={false}
          value={state()?.draft ?? ""}
          onChange={({ value }) => {
            const current = renameState();
            if (current) renameState.set({ ...current, draft: value, error: "" });
          }}
          onSubmit={() => void submitRename()}
          autoFocus
          selectTextOnFocus
          autoComplete="off"
          autoCapitalize="none"
          style={{ ...inputStyle() }}
          focusStyle={{ borderColor: T.accent }}
          accessibilityLabel="New name"
        />
        <If when={state()?.error}>
          <Text style={{ color: T.danger, fontSize: M.small, fontFamily: T.ui }}>{state()?.error}</Text>
        </If>
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 2 }}>
          <Button
            onPress={cancelRename}
            disabled={state()?.busy}
            style={[S.button, { height: 28 }]}
            hoverStyle={S.buttonHover}
            disabledStyle={disabled}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Cancel"
          >
            <Text style={S.ghostLabel}>Cancel</Text>
          </Button>
          <Button
            onPress={() => void submitRename()}
            disabled={!state()?.draft.trim() || state()?.busy}
            style={{
              height: 28,
              paddingHorizontal: 14,
              borderRadius: M.controlRadius,
              backgroundColor: T.accent,
              cursor: "pointer",
            }}
            hoverStyle={{ filter: "brightness(1.08)" }}
            disabledStyle={disabled}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Rename"
          >
            <Text style={{ color: T.onAccent, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>
              {state()?.busy ? "Renaming…" : "Rename"}
            </Text>
          </Button>
        </View>
      </View>
    </Dialog>
  );
}

export function RenamePreviewDialog() {
  const preview = () => renamePreview();
  const files = () => preview()?.renamed.edit.files ?? [];
  return (
    <Dialog
      open={!!preview()}
      animation="fade"
      accessibilityLabel="Rename preview"
      onOpenChange={(event) => {
        if (!event.open) cancelRename();
      }}
      backdropStyle={{ backgroundColor: T.scrim }}
      style={{
        width: 560,
        maxWidth: "94%",
        margin: "auto",
        borderRadius: M.islandRadius,
        borderWidth: 1,
        borderColor: T.borderStrong,
        backgroundColor: T.popup,
        overflow: "hidden",
        boxShadow: T.shadowDialog,
      }}
    >
      <View style={{ padding: 20, gap: 11 }}>
        <Text style={{ color: T.fgStrong, fontSize: fs(15), fontWeight: "600", fontFamily: T.ui }}>
          Rename to {preview()?.target}
        </Text>
        <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>
          {files().length} file{files().length === 1 ? "" : "s"} will change.
        </Text>
        <Scroll style={{ maxHeight: 280 }}>
          <View style={{ gap: 2 }}>
            <Each of={files()} key={(file) => `${file.kind}:${fileEditPath(file)}`}>
              {(file) => (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 7, paddingVertical: 4 }}>
                  <Icon name={fileIcon(fileEditPath(file()))} size={14} />
                  <Text style={{ flex: 1, minWidth: 0, color: T.fg, fontSize: M.small, fontFamily: T.ui, numberOfLines: 1 }}>
                    {relativePath(fileEditPath(file()))}
                  </Text>
                  <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>{fileEditLabel(file())}</Text>
                </View>
              )}
            </Each>
          </View>
        </Scroll>
        <If when={preview()?.renamed.incomplete}>
          <Text style={{ color: T.warning, fontSize: M.tiny, fontFamily: T.ui }}>
            Some usages may be missing: {preview()?.renamed.incomplete}
          </Text>
        </If>
        <If when={preview()?.error}>
          <Text style={{ color: T.danger, fontSize: M.small, fontFamily: T.ui }}>{preview()?.error}</Text>
        </If>
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 2 }}>
          <Button
            onPress={cancelRename}
            disabled={preview()?.busy}
            style={[S.button, { height: 28 }]}
            hoverStyle={S.buttonHover}
            disabledStyle={disabled}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Cancel"
          >
            <Text style={S.ghostLabel}>Cancel</Text>
          </Button>
          <Button
            onPress={() => void confirmRenamePreview()}
            disabled={preview()?.busy}
            style={{
              height: 28,
              paddingHorizontal: 14,
              borderRadius: M.controlRadius,
              backgroundColor: T.accent,
              cursor: "pointer",
            }}
            hoverStyle={{ filter: "brightness(1.08)" }}
            disabledStyle={disabled}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Refactor"
          >
            <Text style={{ color: T.onAccent, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>
              {preview()?.busy ? "Refactoring…" : "Refactor"}
            </Text>
          </Button>
        </View>
      </View>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Format / Optimize Imports
// ---------------------------------------------------------------------------

export const formatBusy = signal(false);

function formatOptions() {
  return {
    tabSize: prefs().editorTabSize,
    insertSpaces: prefs().editorInsertSpaces,
    onSave: false,
  };
}

export async function formatDocument(): Promise<void> {
  if (formatBusy()) return;
  const current = await currentDoc();
  if (!current) return;
  formatBusy.set(true);
  const progress = startProgress(current.range ? "Reformatting selection…" : "Reformatting file…");
  try {
    const edits = await rpc.invoke<TextEdit[]>("lsp_format", {
      doc: current.doc,
      range: current.range ? toLspRange(current.range) : null,
      options: formatOptions(),
    });
    if (!edits || edits.length === 0) {
      progress.finish("Already formatted");
      return;
    }
    const tab = activeTab();
    if (!tab || tab.doc !== current.doc) return;
    current.ref.edit(
      edits.map((edit) => ({
        range: {
          start: { line: edit.range.start.line, column: edit.range.start.col },
          end: { line: edit.range.end.line, column: edit.range.end.col },
        },
        text: edit.new_text,
      })),
    );
    const lines = new Set(edits.map((edit) => edit.range.start.line)).size;
    progress.finish(`Formatted ${lines} line${lines === 1 ? "" : "s"}`);
  } catch (error) {
    const message = errorText(error);
    progress.fail(isUnavailable(error) ? "No formatter for this file" : `Reformat failed: ${message}`);
  } finally {
    formatBusy.set(false);
  }
}

export async function optimizeImports(): Promise<void> {
  const current = await currentDoc();
  if (!current) return;
  const progress = startProgress("Optimizing imports…");
  try {
    const lines = current.tab.text.split("\n");
    const lastLine = Math.max(0, lines.length - 1);
    const actions = await rpc.invoke<CodeAction[]>("lsp_code_actions", {
      doc: current.doc,
      range: {
        start: { line: 0, col: 0 },
        end: { line: lastLine, col: (lines[lastLine] ?? "").length },
      },
      only: ["source.organizeImports"],
    });
    const action = actions?.[0];
    if (!action) {
      progress.fail("No import optimizer for this file");
      return;
    }
    await rpc.invoke("lsp_apply_code_action", { doc: current.doc, action });
    scheduleTreeRefresh();
    progress.finish("Imports optimized");
  } catch (error) {
    progress.fail(isUnavailable(error) ? "No import optimizer for this file" : `Optimize Imports failed: ${errorText(error)}`);
  }
}

export function LspRefactorDialogs() {
  return (
    <View>
      <RenameDialog />
      <RenamePreviewDialog />
    </View>
  );
}

export function LspCodeActionMenu() {
  return <CodeActionMenu />;
}

export function findUsagesCommand(): void {
  void findUsages();
}
