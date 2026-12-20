// File operations and external-change handling.
//
// The project tree owns the dialogs; this module owns their state, the RPC
// calls and the editor/tree bookkeeping around them. App installs the events
// once, after the workbench boots.
import { signal } from "nsh";
import { clearDiagnostics } from "./lsp";
import { errorText, rpc } from "./rpc";
import type { FileEntry, TextChange } from "./types";
import {
  baseName,
  closeTab,
  expanded,
  openPath,
  parentPath,
  refreshLoadedDirs,
  relativePath,
  scheduleTreeRefresh,
  scheduleVcsRefresh,
  selectedDir,
  showNotice,
  tabs,
  tree,
  type Tab,
} from "./workbench";

export type FileDialog = {
  kind: "rename" | "delete";
  path: string;
  name: string;
};

export const fileDialog = signal<FileDialog | null>(null);
/** The name in the Rename dialog, separate from the entry's current name. */
export const renameDraft = signal("");
export const fileOpBusy = signal(false);
export const fileOpError = signal("");

let fileEventsInstalled = false;

// ---------------------------------------------------------------------------
// Path helpers
// ---------------------------------------------------------------------------

function isSameOrInside(path: string, root: string): boolean {
  const clean = root.replace(/\/+$/, "");
  if (!clean) return path === root;
  return path === clean || path.startsWith(clean + "/");
}

function mapPath(path: string, from: string, to: string): string {
  if (path === from) return to;
  if (path.startsWith(from + "/")) return to + path.slice(from.length);
  return path;
}

function joinPath(parent: string, name: string): string {
  const clean = parent.replace(/\/+$/, "");
  return clean ? `${clean}/${name}` : `/${name}`;
}

function validateName(name: string): string {
  if (!name) return "Enter a name";
  if (name === "." || name === "..") return "That name is reserved";
  if (name.includes("/") || name.includes("\\") || name.includes("\0")) {
    return "A name cannot contain / or \\";
  }
  return "";
}

function affectedTabs(path: string): Tab[] {
  return tabs().filter((tab) => isSameOrInside(tab.path, path));
}

function unsavedNotice(action: string, path: string, dirty: Tab[]): string {
  const names = dirty.map((tab) => tab.name).join(", ");
  return `Cannot ${action} ${relativePath(path)}: ${names} ${dirty.length === 1 ? "has" : "have"} unsaved changes. Save or close ${dirty.length === 1 ? "it" : "them"} first.`;
}

// ---------------------------------------------------------------------------
// Dialog state
// ---------------------------------------------------------------------------

export function beginRename(path: string): void {
  fileOpError.set("");
  renameDraft.set(baseName(path));
  fileDialog.set({ kind: "rename", path, name: baseName(path) });
}

export function beginDelete(path: string): void {
  fileOpError.set("");
  fileDialog.set({ kind: "delete", path, name: baseName(path) });
}

export function closeFileDialog(): void {
  if (fileOpBusy()) return;
  fileDialog.set(null);
  fileOpError.set("");
}

export async function submitRename(): Promise<void> {
  const dialog = fileDialog();
  if (!dialog || dialog.kind !== "rename" || fileOpBusy()) return;
  if (await renameEntry(dialog.path, renameDraft())) closeFileDialog();
}

export async function confirmDelete(): Promise<void> {
  const dialog = fileDialog();
  if (!dialog || dialog.kind !== "delete" || fileOpBusy()) return;
  await deleteEntry(dialog.path);
  // A refused delete is final for this dialog: close it so the tree (and the
  // reason in the notice) is visible again. A failed RPC can be retried from
  // the row's menu.
  if (!fileOpBusy()) closeFileDialog();
}

// ---------------------------------------------------------------------------
// Tree shape after a rename / delete
// ---------------------------------------------------------------------------

function remapTree(from: string, to: string): void {
  const nextTree: Record<string, FileEntry[]> = {};
  for (const [dir, entries] of Object.entries(tree())) {
    const mappedDir = mapPath(dir, from, to);
    nextTree[mappedDir] = entries.map((entry) => {
      const mapped = mapPath(entry.path, from, to);
      return mapped === entry.path ? entry : { ...entry, path: mapped, name: baseName(mapped) };
    });
  }
  tree.set(nextTree);

  const nextExpanded: Record<string, boolean> = {};
  for (const [dir, value] of Object.entries(expanded())) nextExpanded[mapPath(dir, from, to)] = value;
  expanded.set(nextExpanded);

  const selected = selectedDir();
  if (selected) selectedDir.set(mapPath(selected, from, to));
}

function dropTree(path: string): void {
  const nextTree: Record<string, FileEntry[]> = {};
  for (const [dir, entries] of Object.entries(tree())) {
    if (!isSameOrInside(dir, path)) nextTree[dir] = entries;
  }
  tree.set(nextTree);

  const nextExpanded: Record<string, boolean> = {};
  for (const [dir, value] of Object.entries(expanded())) {
    if (!isSameOrInside(dir, path)) nextExpanded[dir] = value;
  }
  expanded.set(nextExpanded);

  const selected = selectedDir();
  if (selected && isSameOrInside(selected, path)) selectedDir.set(parentPath(path));
}

// ---------------------------------------------------------------------------
// Operations
// ---------------------------------------------------------------------------

export async function renameEntry(path: string, newName: string): Promise<boolean> {
  if (fileOpBusy()) return false;

  const name = newName.trim();
  const invalid = validateName(name);
  if (invalid) {
    fileOpError.set(invalid);
    showNotice(invalid);
    return false;
  }

  const parent = parentPath(path);
  const destination = joinPath(parent, name);
  if (destination === path) {
    fileOpError.set("");
    return true;
  }

  const siblings = tree()[parent] ?? [];
  if (siblings.some((entry) => entry.path === destination && entry.path !== path)) {
    const message = `Cannot rename: ${name} already exists`;
    fileOpError.set(message);
    showNotice(message);
    return false;
  }

  const affected = affectedTabs(path);
  const dirty = affected.filter((tab) => tab.dirty);
  if (dirty.length) {
    const message = unsavedNotice("rename", path, dirty);
    fileOpError.set(message);
    showNotice(message);
    return false;
  }

  fileOpError.set("");
  fileOpBusy.set(true);
  const moves = affected.map((tab) => ({ doc: tab.doc, to: mapPath(tab.path, path, destination) }));
  try {
    await rpc.invoke("fs_rename", { from: path, to: destination });
    clearDiagnostics(path, true);

    // Editors are tied to the old document path. Close them only after the
    // rename succeeded, then reopen the destination so tabs and the backend
    // agree on where the file lives.
    for (const move of moves) await closeTab(move.doc, true);
    remapTree(path, destination);
    refreshLoadedDirs();
    scheduleVcsRefresh();
    for (const move of moves) await openPath(move.to);

    showNotice(`Renamed ${baseName(path)} to ${name}`);
    return true;
  } catch (error) {
    const message = `Cannot rename ${baseName(path)}: ${errorText(error)}`;
    fileOpError.set(message);
    showNotice(message);
    return false;
  } finally {
    fileOpBusy.set(false);
  }
}

export async function deleteEntry(path: string): Promise<boolean> {
  if (fileOpBusy()) return false;

  const affected = affectedTabs(path);
  const dirty = affected.filter((tab) => tab.dirty);
  if (dirty.length) {
    const message = unsavedNotice("delete", path, dirty);
    fileOpError.set(message);
    showNotice(message);
    return false;
  }

  fileOpError.set("");
  fileOpBusy.set(true);
  try {
    const undo = await rpc.invoke<unknown>("fs_delete_with_undo", { path });
    clearDiagnostics(path, true);

    for (const tab of affected) await closeTab(tab.doc, true);
    dropTree(path);
    refreshLoadedDirs();
    scheduleVcsRefresh();

    showNotice(`Deleted ${relativePath(path)}`, {
      actionLabel: "Undo",
      timeout: 9000,
      onAction: () => void restoreDeletedEntry(undo, path),
    });
    return true;
  } catch (error) {
    const message = `Cannot delete ${baseName(path)}: ${errorText(error)}`;
    fileOpError.set(message);
    showNotice(message);
    return false;
  } finally {
    fileOpBusy.set(false);
  }
}

async function restoreDeletedEntry(undo: unknown, path: string): Promise<void> {
  try {
    await rpc.invoke("fs_undo_delete", { undo });
    refreshLoadedDirs();
    scheduleVcsRefresh();
    showNotice(`Restored ${relativePath(path)}`, { kind: "success" });
  } catch (error) {
    showNotice(`Cannot restore ${baseName(path)}: ${errorText(error)}`, { kind: "error" });
  }
}

// ---------------------------------------------------------------------------
// External changes
// ---------------------------------------------------------------------------

type DocDirtyEvent = { doc: number; dirty: boolean; version: number };
type DocPatchedEvent = {
  doc: number;
  baseVersion: number;
  version: number;
  changes: TextChange[];
};
type DocDiskConflictEvent = { doc: number; path: string; deleted: boolean };
type WorkspaceEditApplied = {
  type: "workspaceEditApplied";
  paths?: string[];
  moves?: Array<{ from: string; to: string }>;
};

type DiskEvent = {
  type?: string;
  created?: string[];
  modified?: string[];
  removed?: string[];
  ignoreRules?: string[];
};

/** A code-intelligence / Replace in Files patch: apply it to the open buffer. */
function applyDocPatched(event: DocPatchedEvent): void {
  const index = tabs().findIndex((tab) => tab.doc === event.doc);
  if (index < 0) return;
  const tab = tabs()[index]!;
  if (tab.version !== event.baseVersion) return;
  let text = tab.text;
  const changes = [...event.changes].sort((a, b) => b.from - a.from);
  for (const change of changes) {
    text = text.slice(0, change.from) + change.insert + text.slice(change.to);
  }
  const dirty = tab.dirty;
  tabs.set(
    tabs().map((item, i) =>
      i === index
        ? {
            ...item,
            text,
            sentText: text,
            savedText: dirty ? item.savedText : text,
            version: event.version,
            dirty: dirty ? text !== item.savedText : false,
          }
        : item,
    ),
  );
}

function applyWorkspaceMoves(event: WorkspaceEditApplied): void {
  const moves = event.moves ?? [];
  if (moves.length > 0) {
    const byFrom = new Map(moves.map((move) => [move.from, move.to]));
    tabs.set(
      tabs().map((tab) => {
        const to = byFrom.get(tab.path);
        return to ? { ...tab, path: to, name: baseName(to) } : tab;
      }),
    );
  }
  scheduleTreeRefresh();
  scheduleVcsRefresh();
}

function applyDocDirty(event: DocDirtyEvent): void {
  const index = tabs().findIndex((tab) => tab.doc === event.doc);
  if (index < 0) return;
  const tab = tabs()[index];

  // Ignore an event older than the version this tab already reached. A dirty
  // transition names a text version; it never carries text, so it can only
  // touch the flag. In particular it must not clear a dirty marker while the
  // buffer still holds text the user has not saved.
  if (event.version < tab.version) return;
  if (tab.dirty === event.dirty) return;
  if (!event.dirty && tab.text !== tab.savedText) return;

  tabs.set(tabs().map((item, i) => (i === index ? { ...item, dirty: event.dirty } : item)));
}

function announceDiskConflict(event: DocDiskConflictEvent): void {
  const name = baseName(event.path || `document ${event.doc}`);
  if (event.deleted) {
    showNotice(`${name} was deleted on disk; unsaved changes are kept. Save to recreate it.`);
  } else {
    showNotice(`${name} changed on disk; unsaved changes are kept.`);
  }
}

export function initFileEvents(): void {
  if (fileEventsInstalled) return;
  fileEventsInstalled = true;

  rpc.on("ide", (payload) => {
    const event = payload as DiskEvent | DocDirtyEvent | DocDiskConflictEvent | null;
    if (!event || typeof event !== "object" || typeof (event as DiskEvent).type !== "string") return;
    switch ((event as DiskEvent).type) {
      case "fsChanged":
        // A debounced, batched notification for anything that changed on
        // disk, our own operations included.
        scheduleTreeRefresh();
        return;
      case "docDiskConflict":
        announceDiskConflict(event as DocDiskConflictEvent);
        return;
      case "docDirty":
        applyDocDirty(event as DocDirtyEvent);
        return;
      case "workspaceEditApplied":
        applyWorkspaceMoves(event as WorkspaceEditApplied);
        return;
      case "docPatched":
        applyDocPatched(payload as DocPatchedEvent);
        return;
      default:
        return;
    }
  });
}
