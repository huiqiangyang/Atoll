import { Storage, batch, effect, signal } from "nsh";
import { ToastManager, type ToastEntry } from "nsh/base";
import type { CommandItem, EditorRef, TerminalRef } from "nsh/base";
import { closeDiffState } from "./diff-state";
import { closeCommitView } from "./commit-view-state";
import { loadWorkbenchSettings } from "./settings";
import { actionPaletteItems, runAction } from "./actions";
import { errorText, rpc, type RpcStatus } from "./rpc";
import { connectionSummary, type BootOutcome } from "./reconnect";
import { startProgress } from "./progress";
import { postFileClosed, postFileOpened, postFileSaved, postVcsChanged } from "./plugin-events";
import { loadServerAddress } from "./server-settings";
import { T, type Theme } from "./theme";
import type {
  BranchInfo,
  ChangeKind,
  DocumentInfo,
  FileEntry,
  FileMatch,
  FileStatus,
  Launch,
  ProjectInfo,
  SearchEvent,
  SymbolFilter,
  SymbolMatch,
  TerminalAttach,
  TerminalInfo,
  TerminalSessionInfo,
  TextChange,
} from "./types";

/** A document tab holds a file the host opened; an agent tab is a session's
 *  conversation (or the New Task page), which has no document behind it. */
export type TabKind = "doc" | "pluginCustom" | "agent" | "agentHome";

export type Tab = {
  kind: TabKind;
  /** The host document; `-1` on agent tabs. */
  doc: number;
  path: string;
  name: string;
  text: string;
  sentText: string;
  savedText: string;
  version: number;
  language: string;
  encoding: string;
  lineEnding: string;
  readOnly: boolean;
  dirty: boolean;
  /** Agent tabs: the session whose conversation it shows (`null` on New Task). */
  task: string | null;
  /** Plugin custom editor that owns this document, when its kind is `pluginCustom`. */
  pluginId?: string | null;
  pluginView?: string | null;
  pluginLayout?: string | null;
};

export type CustomEditorTarget = { pluginId: string; view: string; title: string; layout?: string | null };
let customEditorResolver: ((path: string) => CustomEditorTarget | null) | null = null;

/** Installed plugin custom editors, resolved by the plugin snapshot. */
export function setCustomEditorResolver(resolver: ((path: string) => CustomEditorTarget | null) | null): void {
  customEditorResolver = resolver;
}

/** A tab's identity in the strip: a document's id, else what the agent tab shows. */
export function tabKey(tab: Tab): string {
  if (tab.kind === "doc" || tab.kind === "pluginCustom") return `doc:${tab.doc}`;
  return tab.kind === "agent" ? `agent:${tab.task}` : "agent:new";
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

export const connection = signal<RpcStatus>("connecting");
export const project = signal<ProjectInfo | null>(null);
export const tree = signal<Record<string, FileEntry[]>>({});
export const expanded = signal<Record<string, boolean>>({});
export const tabs = signal<Tab[]>([]);
export const activeIndex = signal(-1);

export type PaneId = "primary" | "secondary";
export type SplitMode = "none" | "right" | "down";

/** One side of the editor split: the tab keys it owns and the tab it shows.
 *  The tab pool in `tabs` is shared, so both groups can own the same key: a
 *  split clones the current tab, while moving a tab takes it from one group. */
export type EditorGroup = {
  id: PaneId;
  keys: string[];
  activeKey: string | null;
};

export const splitMode = signal<SplitMode>("none");
export const activePane = signal<PaneId>("primary");
export const editorGroups = signal<Record<PaneId, EditorGroup>>({
  primary: { id: "primary", keys: [], activeKey: null },
  secondary: { id: "secondary", keys: [], activeKey: null },
});

function emptyGroups(): Record<PaneId, EditorGroup> {
  return {
    primary: { id: "primary", keys: [], activeKey: null },
    secondary: { id: "secondary", keys: [], activeKey: null },
  };
}

function sameKeys(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((key, index) => key === b[index]);
}

/** Replaces one group, leaving the other group (and its active tab) untouched. */
function updateGroup(pane: PaneId, patch: { keys?: string[]; activeKey?: string | null }): void {
  const groups = editorGroups();
  const current = groups[pane];
  if (
    (patch.keys === undefined || sameKeys(patch.keys, current.keys)) &&
    (patch.activeKey === undefined || patch.activeKey === current.activeKey)
  ) {
    return;
  }
  editorGroups.set({
    ...groups,
    [pane]: {
      id: pane,
      keys: patch.keys ?? current.keys,
      activeKey: patch.activeKey !== undefined ? patch.activeKey : current.activeKey,
    },
  });
}

function keyAt(index: number): string | null {
  const tab = tabs()[index];
  return tab ? tabKey(tab) : null;
}

export function paneKeys(pane: PaneId): string[] {
  return editorGroups()[pane].keys;
}

/** The tab index a group shows: its active key, else its first tab. */
export function paneIndex(pane: PaneId): number {
  const group = editorGroups()[pane];
  if (group.activeKey !== null && group.keys.includes(group.activeKey)) {
    const index = tabs().findIndex((tab) => tabKey(tab) === group.activeKey);
    if (index >= 0) return index;
  }
  return tabs().findIndex((tab) => group.keys.includes(tabKey(tab)));
}

/** Sets the global active tab and the active tab of the focused group. */
function activateIndex(index: number): void {
  activeIndex.set(index);
  const key = keyAt(index);
  if (splitMode() === "none") {
    const keys = tabs().map(tabKey);
    updateGroup("primary", {
      keys,
      activeKey: key !== null && keys.includes(key) ? key : firstKey(keys),
    });
    return;
  }
  const pane = activePane();
  const group = editorGroups()[pane];
  updateGroup(pane, {
    activeKey: key !== null && group.keys.includes(key) ? key : firstKey(group.keys),
  });
}

/** Puts a newly opened tab in the focused group while editors are split. With
 *  no split the primary group follows the whole pool (see the effect below). */
function addTabToActivePane(tab: Tab): void {
  if (splitMode() === "none") return;
  const pane = activePane();
  const group = editorGroups()[pane];
  const key = tabKey(tab);
  updateGroup(pane, {
    keys: group.keys.includes(key) ? group.keys : [...group.keys, key],
    activeKey: key,
  });
}

function firstKey(keys: string[]): string | null {
  return keys[0] ?? null;
}

export function selectPaneTab(pane: PaneId, index: number): void {
  if (splitMode() === "none") {
    activateIndex(index);
    return;
  }
  activePane.set(pane);
  const group = editorGroups()[pane];
  const key = keyAt(index);
  updateGroup(pane, {
    activeKey: key !== null && group.keys.includes(key) ? key : firstKey(group.keys),
  });
  activeIndex.set(index);
  focusPaneEditor(pane);
}

/** IDEA "Split Right/Down": keep every tab in the original group and put a
 *  clone of the current tab in the new group, so the same file can be viewed
 *  twice. Moving a tab between groups is a separate action. */
export function splitEditor(mode: Exclude<SplitMode, "none">): void {
  const currentTab = activeTab();
  if (!currentTab) return;
  batch(() => {
    const current = activeIndex();
    const key = tabKey(currentTab);
    if (splitMode() !== "none") {
      const secondary = editorGroups().secondary;
      updateGroup("secondary", {
        keys: secondary.keys.includes(key) ? secondary.keys : [...secondary.keys, key],
        activeKey: key,
      });
      activePane.set("secondary");
      activeIndex.set(current);
      splitMode.set(mode);
      return;
    }
    updateGroup("primary", { keys: tabs().map(tabKey), activeKey: key });
    updateGroup("secondary", { keys: [key], activeKey: key });
    splitMode.set(mode);
    activePane.set("secondary");
    activeIndex.set(current);
    focusPaneEditor("secondary");
  });
}

/** Move a tab (not clone) to the other editor group. */
export function moveTabToPane(index: number, target: PaneId, mode: Exclude<SplitMode, "none"> = "right"): void {
  const tab = tabs()[index];
  if (!tab) return;
  batch(() => {
    const key = tabKey(tab);
    if (splitMode() === "none") {
      if (target === "primary") return;
      const remainingPrimary = tabs().map(tabKey).filter((item) => item !== key);
      updateGroup("primary", { keys: remainingPrimary, activeKey: firstKey(remainingPrimary) });
      updateGroup("secondary", { keys: [key], activeKey: key });
      splitMode.set(mode);
      activePane.set("secondary");
      activeIndex.set(index);
      focusPaneEditor("secondary");
      return;
    }
    if (target === "secondary") {
      const primary = editorGroups().primary;
      const secondary = editorGroups().secondary;
      const remainingPrimary = primary.keys.filter((item) => item !== key);
      updateGroup("primary", { keys: remainingPrimary, activeKey: firstKey(remainingPrimary) });
      updateGroup("secondary", {
        keys: secondary.keys.includes(key) ? secondary.keys : [...secondary.keys, key],
        activeKey: key,
      });
      activePane.set("secondary");
      activeIndex.set(index);
      focusPaneEditor("secondary");
      if (remainingPrimary.length === 0) unsplitEditor();
      return;
    }
    const primary = editorGroups().primary;
    const secondary = editorGroups().secondary;
    const remainingSecondary = secondary.keys.filter((item) => item !== key);
    updateGroup("secondary", { keys: remainingSecondary, activeKey: firstKey(remainingSecondary) });
    updateGroup("primary", {
      keys: primary.keys.includes(key) ? primary.keys : [...primary.keys, key],
      activeKey: key,
    });
    activePane.set("primary");
    activeIndex.set(index);
    focusPaneEditor("primary");
    if (remainingSecondary.length === 0) unsplitEditor();
  });
}

/** Open/clone a tab in the opposite group without removing the source. */
export function openInOppositePane(index: number, source: PaneId): void {
  const tab = tabs()[index];
  if (!tab) return;
  batch(() => {
    const key = tabKey(tab);
    if (splitMode() === "none") {
      updateGroup("primary", { keys: tabs().map(tabKey), activeKey: key });
      updateGroup("secondary", { keys: [key], activeKey: key });
      splitMode.set("right");
      activePane.set("secondary");
      activeIndex.set(index);
      focusPaneEditor("secondary");
      return;
    }
    const target: PaneId = source === "primary" ? "secondary" : "primary";
    const group = editorGroups()[target];
    updateGroup(target, {
      keys: group.keys.includes(key) ? group.keys : [...group.keys, key],
      activeKey: key,
    });
    activePane.set(target);
    activeIndex.set(index);
    focusPaneEditor(target);
  });
}

/** Merge both groups into the primary one, keeping the focused tab. */
export function unsplitEditor(): void {
  if (splitMode() === "none") return;
  batch(() => {
    const current = activeIndex();
    const keys = tabs().map(tabKey);
    const key = keyAt(current);
    const primary = editorGroups().primary;
    const activeKey =
      key !== null && keys.includes(key)
        ? key
        : primary.activeKey !== null && keys.includes(primary.activeKey)
          ? primary.activeKey
          : firstKey(keys);
    splitMode.set("none");
    activePane.set("primary");
    updateGroup("primary", { keys, activeKey });
    updateGroup("secondary", { keys: [], activeKey: null });
    if (current >= 0) activeIndex.set(current);
  });
}

export function focusPane(pane: PaneId): void {
  if (splitMode() === "none") return;
  activePane.set(pane);
  const index = paneIndex(pane);
  if (index >= 0) {
    updateGroup(pane, { activeKey: keyAt(index) });
    activeIndex.set(index);
  }
  editorRuntime.ref = editorRuntime.refs[pane] ?? editorRuntime.ref;
}

/** Programmatic focus for actions (tab select, move, split). Kept separate
 *  from focusPane so an editor's own focus event cannot call focus() again. */
function focusPaneEditor(pane: PaneId): void {
  editorRuntime.ref = editorRuntime.refs[pane] ?? editorRuntime.ref;
  editorRuntime.ref?.focus();
}

// With no split the primary group owns the whole tab pool; the secondary
// group is empty. This also picks up tabs opened by any code path.
effect(() => {
  if (splitMode() !== "none") return;
  updateGroup("primary", { keys: tabs().map(tabKey) });
});

// The focused group follows the global active tab, which also covers code
// paths (opening, saving, agent events) that only set `activeIndex`.
effect(() => {
  const index = activeIndex();
  const pane = splitMode() === "none" ? "primary" : activePane();
  const group = editorGroups()[pane];
  const key = keyAt(index);
  updateGroup(pane, {
    activeKey: key !== null && group.keys.includes(key) ? key : firstKey(group.keys),
  });
});

// ---------------------------------------------------------------------------
// Session restore: the tab pool, split and active tab are saved per project
// and reopened on boot, so a reload keeps the workbench where it was.
// Document ids are assigned by the host on each open, so groups are stored
// as tab indices and remapped through `tabKey` after reopening.
// ---------------------------------------------------------------------------

const SESSION_KEY = "atoll.nsh.session.v1";

/** Per-project session storage: the key names the project the snapshot belongs
 *  to, so opening another project no longer overwrites this one's tab pool. */
function sessionKey(root: string): string {
  let hash = 5381;
  for (let index = 0; index < root.length; index++) hash = ((hash << 5) + hash + root.charCodeAt(index)) | 0;
  return `${SESSION_KEY}.${(hash >>> 0).toString(36)}`;
}

type SessionEntry =
  | { type: "file"; path: string }
  | { type: "agent"; task: string; name: string }
  | { type: "home" };

type SessionGroup = { indices: number[]; active: number | null };

type SessionData = {
  root: string;
  entries: SessionEntry[];
  splitMode: SplitMode;
  activePane: PaneId;
  activeIndex: number;
  groups: Record<PaneId, SessionGroup>;
};

function sessionGroupFrom(pane: PaneId): SessionGroup {
  const group = editorGroups()[pane];
  const indexOf = (key: string | null): number | null => {
    if (key === null) return null;
    const index = tabs().findIndex((tab) => tabKey(tab) === key);
    return index >= 0 ? index : null;
  };
  return {
    indices: group.keys.map(indexOf).filter((index): index is number => index !== null),
    active: indexOf(group.activeKey),
  };
}

let sessionSaveTimer: ReturnType<typeof setTimeout> | undefined;
let sessionRestoring = false;
let sessionEpoch = 0;

function cancelSessionSave(): void {
  if (sessionSaveTimer !== undefined) {
    clearTimeout(sessionSaveTimer);
    sessionSaveTimer = undefined;
  }
}

function scheduleSessionSave(): void {
  if (sessionRestoring) return;
  cancelSessionSave();
  sessionSaveTimer = setTimeout(() => {
    sessionSaveTimer = undefined;
    if (sessionRestoring) return;
    const current = project();
    if (!current?.root) return;
    const data: SessionData = {
      root: current.root,
      entries: tabs().map((tab): SessionEntry =>
        tab.kind === "agent"
          ? { type: "agent", task: tab.task ?? "", name: tab.name }
          : tab.kind === "agentHome"
            ? { type: "home" }
            : { type: "file", path: tab.path },
      ),
      splitMode: splitMode(),
      activePane: activePane(),
      activeIndex: activeIndex(),
      groups: { primary: sessionGroupFrom("primary"), secondary: sessionGroupFrom("secondary") },
    };
    void Storage.setItem(sessionKey(current.root), JSON.stringify(data)).catch(() => undefined);
  }, 250);
}

effect(() => {
  // Subscribe to every signal the snapshot reads; the snapshot itself is
  // taken when the debounce fires, so it never pairs stale values.
  void project();
  void tabs();
  void splitMode();
  void editorGroups();
  void activePane();
  void activeIndex();
  if (sessionRestoring || !project()?.root) return;
  scheduleSessionSave();
});

function validSessionEntry(value: unknown): SessionEntry | null {
  if (!value || typeof value !== "object") return null;
  const entry = value as Record<string, unknown>;
  if (entry.type === "file" && typeof entry.path === "string" && entry.path.length > 0) {
    return { type: "file", path: entry.path };
  }
  if (entry.type === "agent" && typeof entry.task === "string") {
    return {
      type: "agent",
      task: entry.task,
      name: typeof entry.name === "string" && entry.name.length > 0 ? entry.name : "Agent Task",
    };
  }
  if (entry.type === "home") return { type: "home" };
  return null;
}

async function loadSession(root: string): Promise<SessionData | null> {
  try {
    const raw = await Storage.getItem(sessionKey(root));
    if (!raw) return null;
    const data = JSON.parse(raw) as SessionData;
    if (!data || data.root !== root || !Array.isArray(data.entries) || data.entries.length === 0) return null;
    return data;
  } catch {
    return null;
  }
}

async function restoreSession(root: string, epoch: number): Promise<void> {
  const stale = () => epoch !== sessionEpoch || project()?.root !== root;
  if (stale()) return;
  const data = await loadSession(root);
  if (stale() || !data || data.entries.length === 0) return;
  // Map each saved pool index to the tab reopened for it. A file that no
  // longer opens maps to null, so the later entries do not shift.
  const remap: (number | null)[] = [];
  for (const raw of data.entries) {
    if (stale()) return;
    // Invalid entries still take a slot so saved indices keep pointing at the
    // right entries.
    const entry = validSessionEntry(raw);
    if (!entry) {
      remap.push(null);
      continue;
    }
    const before = tabs().length;
    if (entry.type === "file") await openPath(entry.path, true);
    else if (entry.type === "agent") openAgentTab(entry.task, entry.name);
    else openAgentHomeTab();
    if (stale()) return;
    if (tabs().length > before) {
      remap.push(before);
      continue;
    }
    // Already open (a duplicate entry) or failed: bind to the existing tab
    // when there is one, else drop the index.
    const index = tabs().findIndex((tab) =>
      entry.type === "file"
        ? tab.path === entry.path
        : entry.type === "agent"
          ? tab.kind === "agent" && tab.task === entry.task
          : tab.kind === "agentHome",
    );
    remap.push(index >= 0 ? index : null);
  }
  const pool = tabs();
  if (pool.length === 0) return;
  const mapIndex = (value: unknown): number | null => {
    if (typeof value !== "number" || value < 0 || value >= remap.length) return null;
    return remap[value] ?? null;
  };
  const groupFrom = (id: PaneId, stored: SessionGroup | undefined): EditorGroup => {
    const keys: string[] = [];
    const indices = Array.isArray(stored?.indices) ? stored.indices : [];
    for (const saved of indices) {
      const index = mapIndex(saved);
      const tab = index !== null ? pool[index] : undefined;
      if (tab) keys.push(tabKey(tab));
    }
    const active = mapIndex(stored?.active);
    const activeTab = active !== null ? pool[active] : undefined;
    return { id, keys, activeKey: activeTab ? tabKey(activeTab) : null };
  };
  const primary = groupFrom("primary", data.groups?.primary);
  const secondary = groupFrom("secondary", data.groups?.secondary);
  const mode = data.splitMode === "right" || data.splitMode === "down" ? data.splitMode : "none";
  const canSplit = mode !== "none" && primary.keys.length > 0 && secondary.keys.length > 0;
  const savedActive = mapIndex(data.activeIndex);
  batch(() => {
    if (canSplit) {
      splitMode.set(mode);
      editorGroups.set({ primary, secondary });
      activePane.set(data.activePane === "secondary" ? "secondary" : "primary");
    } else {
      splitMode.set("none");
      editorGroups.set({
        primary: {
          id: "primary",
          keys: pool.map(tabKey),
          activeKey: savedActive !== null ? tabKey(pool[savedActive]) : null,
        },
        secondary: { id: "secondary", keys: [], activeKey: null },
      });
      activePane.set("primary");
    }
    if (savedActive !== null) activeIndex.set(savedActive);
  });
}

// An empty pool has no split: drop both groups' keys and any stale selection.
effect(() => {
  if (tabs().length !== 0) return;
  if (splitMode() !== "none") splitMode.set("none");
  if (activePane() !== "primary") activePane.set("primary");
  const groups = editorGroups();
  if (
    groups.primary.keys.length > 0 ||
    groups.primary.activeKey !== null ||
    groups.secondary.keys.length > 0 ||
    groups.secondary.activeKey !== null
  ) {
    editorGroups.set(emptyGroups());
  }
  if (activeIndex() !== -1) activeIndex.set(-1);
});
export const cursor = signal({ line: 1, column: 1 });
export const welcome = signal(false);
export const pathInput = signal("");
export const projectOpenError = signal("");

export type RecentProject = {
  path: string;
  name: string;
  displayName: string;
  isGit: boolean;
  openedAt: number;
};

const RECENT_PROJECTS_KEY = "atoll.recentProjects";
export const recentProjects = signal<RecentProject[]>([]);
let recentProjectsReady = false;

export async function loadRecentProjects(): Promise<void> {
  try {
    const raw = await Storage.getItem(RECENT_PROJECTS_KEY);
    const parsed = raw ? (JSON.parse(raw) as RecentProject[]) : [];
    recentProjects.set(
      Array.isArray(parsed)
        ? parsed.filter((item) => item && typeof item.path === "string").slice(0, 8)
        : [],
    );
  } catch {
    recentProjects.set([]);
  } finally {
    recentProjectsReady = true;
  }
}

function rememberProject(info: ProjectInfo): void {
  if (!recentProjectsReady) {
    void loadRecentProjects().then(() => rememberProject(info));
    return;
  }
  const recent: RecentProject = {
    path: info.root,
    name: info.name,
    displayName: info.displayName || info.name,
    isGit: info.isGit,
    openedAt: Date.now(),
  };
  const next = [recent, ...recentProjects().filter((item) => item.path !== info.root)].slice(0, 8);
  recentProjects.set(next);
  void Storage.setItem(RECENT_PROJECTS_KEY, JSON.stringify(next)).catch(() => undefined);
}
export const busy = signal("");
export const searchText = signal("");
export const pendingClose = signal<{ doc: number; name: string } | null>(null);

// Command palette: Go to File, Recent Files, Find in Files, Find Action.
export type PaletteMode = "files" | "recent" | "text" | "actions" | "everywhere" | "classes" | "symbols" | "line";
export const paletteOpen = signal(false);
export const paletteMode = signal<PaletteMode>("files");
export const paletteQuery = signal("");
export const paletteItems = signal<CommandItem[]>([]);
export const paletteLoading = signal(false);
export const paletteSummary = signal("");
export const paletteTargets = new Map<string, { path: string; line?: number }>();
let paletteTimer: number | undefined;
let paletteRequest = 0;
let paletteChannel = 0;
let paletteRequestSeq = 1;

// VCS: branch in the status bar, change colours in the tree.
export const branch = signal<BranchInfo | null>(null);
export const vcsFileStatus = signal<Record<string, FileStatus>>({});
let vcsTimer: number | undefined;

// Terminal: one PTY per project, kept while the panel is mounted.
export const terminalStarted = signal(false);
export const terminalId = signal<number | null>(null);
export const terminalTitle = signal("");
export const terminalError = signal("");
let terminalChannelId = 0;

// Mutable handles live in objects so the component modules can set them.
export const terminalRuntime = {
  ref: null as TerminalRef | null,
  /** The whole PTY stream of this terminal, replayed when the Terminal view
   *  remounts after a tool-window move. Capped so a long session cannot grow
   *  without bound. */
  history: "",
  /** False until a newly mounted Terminal view has replayed `history`; output
   *  that arrives before then stays in history and is written by the replay. */
  ready: false,
  cols: 80,
  rows: 24,
};
export const editorRuntime = {
  ref: null as EditorRef | null,
  refs: { primary: null, secondary: null } as Record<PaneId, EditorRef | null>,
};

// New file / folder
export const newEntryOpen = signal(false);
export const newEntryTemplate = signal("");
export const newEntryTemplateBody = signal<string | null>(null);
export const newEntryKind = signal<"file" | "dir">("file");
export const newEntryName = signal("");
export const newEntryError = signal("");
export const selectedDir = signal<string | null>(null);

export const syncTimers: Record<number, number> = {};
export const syncLocks: Record<number, Promise<void>> = {};
let treeRefreshTimer: number | undefined;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** The one user-facing project name: custom display name, then directory name. */
export function projectName(): string {
  return project()?.displayName || project()?.name || "Atoll";
}

export type NoticeKind = "info" | "error" | "success";
export type NoticeOptions = {
  id?: string;
  kind?: NoticeKind;
  actionLabel?: string;
  onAction?: () => void;
  timeout?: number;
};
export type NoticeToast = { text: string; kind: NoticeKind; actionLabel: string | null };

const toastManager = new ToastManager({ duration: 3500, exitDuration: 220 });
const toastCallbacks = new Map<string, () => void>();
let toastSeq = 0;
export const toastEntries = signal<ToastEntry[]>([]);

function syncToasts(): void {
  toastEntries.set(toastManager.visible(4));
  const alive = new Set(toastManager.entries().map((entry) => entry.id));
  for (const id of toastCallbacks.keys()) {
    if (!alive.has(id)) toastCallbacks.delete(id);
  }
}

/** A short message over the workbench; multiple notices stack and expire on their own. */
export function showNotice(text: string, options: NoticeOptions = {}): void {
  const id = options.id ?? `notice:${++toastSeq}`;
  const actionLabel = options.actionLabel ?? null;
  if (options.onAction) toastCallbacks.set(id, options.onAction);
  else toastCallbacks.delete(id);
  const value: NoticeToast = { text, kind: options.kind ?? "info", actionLabel };
  toastManager.push(id, value, { timeout: options.timeout ?? (actionLabel ? 8000 : 4200) });
  syncToasts();
}

export function noticeValue(entry: ToastEntry): NoticeToast {
  return entry.value as NoticeToast;
}

export function dismissNotice(id: string): void {
  toastCallbacks.delete(id);
  if (toastManager.dismiss(id)) syncToasts();
}

export function cancelNewestNotice(): void {
  const live = toastEntries().filter((entry) => entry.status !== "ending");
  const newest = live[live.length - 1];
  if (newest) dismissNotice(newest.id);
}

export function runNoticeAction(id: string): void {
  const run = toastCallbacks.get(id);
  dismissNotice(id);
  run?.();
}

export function advanceNotices(expanded: boolean): void {
  if (toastManager.advance(expanded).changed) syncToasts();
}

export function baseName(path: string): string {
  const clean = path.replace(/\/+$/, "");
  const index = clean.lastIndexOf("/");
  return index >= 0 ? clean.slice(index + 1) : clean;
}

export function relativePath(path: string): string {
  const root = project()?.root?.replace(/\/+$/, "");
  if (root && path === root) return baseName(path);
  if (root && path.startsWith(root + "/")) return path.slice(root.length + 1);
  return path;
}

export function isDir(entry: FileEntry): boolean {
  return entry.kind === "dir" || (entry.kind === "symlink" && entry.targetKind === "dir");
}

export function compareEntries(a: FileEntry, b: FileEntry): number {
  const da = isDir(a) ? 0 : 1;
  const db = isDir(b) ? 0 : 1;
  if (da !== db) return da - db;
  const an = a.name.toLowerCase();
  const bn = b.name.toLowerCase();
  return an < bn ? -1 : an > bn ? 1 : 0;
}

const LANGUAGE_LABELS: Record<string, string> = {
  c: "C",
  cpp: "C++",
  csharp: "C#",
  fsharp: "F#",
  css: "CSS",
  scss: "SCSS",
  html: "HTML",
  json: "JSON",
  yaml: "YAML",
  toml: "TOML",
  xml: "XML",
  sql: "SQL",
  jsx: "JavaScript React",
  tsx: "TypeScript React",
  javascript: "JavaScript",
  typescript: "TypeScript",
  markdown: "Markdown",
  plaintext: "Plain Text",
  text: "Plain Text",
  shellscript: "Shell Script",
  bash: "Bash",
  dockerfile: "Dockerfile",
  makefile: "Makefile",
};

/** A language id as the status bar shows it ("cpp" → "C++", "markdown" → "Markdown"). */
export function languageLabel(language: string | null | undefined): string {
  const id = (language ?? "").trim();
  if (!id) return "";
  const lower = id.toLowerCase();
  return LANGUAGE_LABELS[lower] ?? lower.charAt(0).toUpperCase() + lower.slice(1);
}

export function languageFor(path: string): string {
  const name = baseName(path).toLowerCase();
  if (name === "dockerfile") return "dockerfile";
  if (name === "makefile") return "makefile";
  const ext = name.includes(".") ? name.slice(name.lastIndexOf(".") + 1) : "";
  const map: Record<string, string> = {
    ts: "typescript",
    tsx: "tsx",
    js: "javascript",
    jsx: "jsx",
    mjs: "javascript",
    cjs: "javascript",
    json: "json",
    rs: "rust",
    py: "python",
    go: "go",
    java: "java",
    kt: "kotlin",
    kts: "kotlin",
    c: "c",
    h: "c",
    cc: "cpp",
    cpp: "cpp",
    hpp: "cpp",
    cs: "csharp",
    rb: "ruby",
    php: "php",
    swift: "swift",
    sh: "bash",
    bash: "bash",
    zsh: "bash",
    css: "css",
    scss: "scss",
    less: "less",
    html: "html",
    htm: "html",
    md: "markdown",
    mdx: "markdown",
    yaml: "yaml",
    yml: "yaml",
    toml: "toml",
    xml: "xml",
    sql: "sql",
    vue: "vue",
    svelte: "svelte",
    lua: "lua",
    dart: "dart",
    gradle: "groovy",
  };
  return map[ext] ?? "text";
}

type BadgeColor = "link" | "warning" | "success" | "info" | "accent" | "danger" | "muted" | "subtle";

export function fileBadge(name: string): { text: string; color: string } {
  const lower = name.toLowerCase();
  if (lower === "dockerfile") return { text: "DK", color: T.link };
  if (lower === "makefile") return { text: "MK", color: T.warning };
  const ext = lower.includes(".") ? lower.slice(lower.lastIndexOf(".") + 1) : "";
  const badges: Record<string, [string, BadgeColor]> = {
    ts: ["TS", "link"],
    tsx: ["TS", "link"],
    js: ["JS", "warning"],
    jsx: ["JS", "warning"],
    mjs: ["JS", "warning"],
    cjs: ["JS", "warning"],
    json: ["{}", "warning"],
    rs: ["RS", "warning"],
    py: ["PY", "success"],
    go: ["GO", "info"],
    java: ["JV", "warning"],
    kt: ["KT", "accent"],
    kts: ["KT", "accent"],
    c: ["C", "link"],
    h: ["H", "link"],
    cc: ["C+", "link"],
    cpp: ["C+", "link"],
    hpp: ["H+", "link"],
    cs: ["C#", "accent"],
    rb: ["RB", "danger"],
    php: ["PHP", "accent"],
    swift: ["SW", "warning"],
    sh: ["SH", "success"],
    bash: ["SH", "success"],
    zsh: ["SH", "success"],
    css: ["CSS", "info"],
    scss: ["SC", "danger"],
    less: ["LE", "link"],
    html: ["HT", "warning"],
    htm: ["HT", "warning"],
    md: ["MD", "muted"],
    mdx: ["MD", "muted"],
    yaml: ["YM", "warning"],
    yml: ["YM", "warning"],
    toml: ["TM", "warning"],
    xml: ["XML", "success"],
    sql: ["SQL", "info"],
    vue: ["VU", "success"],
    svelte: ["SV", "danger"],
    lua: ["LU", "link"],
    dart: ["DA", "info"],
    gradle: ["GR", "success"],
    lock: ["LK", "subtle"],
  };
  const found = badges[ext];
  return found ? { text: found[0], color: T[found[1]] } : { text: "·", color: T.faint };
}

export function activeTab(): Tab | undefined {
  return tabs()[activeIndex()];
}

export function connLabel(): string {
  return connectionSummary().label;
}

export function connColor(): string {
  switch (connectionSummary().tone) {
    case "success":
      return T.success;
    case "warning":
      return T.warning;
    default:
      return T.danger;
  }
}

// ---------------------------------------------------------------------------
// Command palette, VCS, terminal, new entries
// ---------------------------------------------------------------------------

export function cancelPaletteRequest(): void {
  if (paletteRequest > 0) {
    void rpc.invoke("cancel_request", { id: paletteRequest }).catch(() => undefined);
    paletteRequest = 0;
  }
  if (paletteChannel > 0) {
    rpc.closeChannel(paletteChannel);
    paletteChannel = 0;
  }
}

export function openPalette(mode: PaletteMode): void {
  if (!project() && mode !== "recent" && mode !== "actions" && mode !== "everywhere") {
    showNotice("Open a project first");
    return;
  }
  cancelPaletteRequest();
  paletteMode.set(mode);
  paletteQuery.set("");
  paletteItems.set([]);
  paletteSummary.set("");
  paletteTargets.clear();
  paletteOpen.set(true);
  void runPalette("");
}

export function onPaletteQuery(query: string): void {
  paletteQuery.set(query);
  if (paletteTimer !== undefined) clearTimeout(paletteTimer);
  paletteTimer = setTimeout(() => {
    paletteTimer = undefined;
    void runPalette(query);
  }, 160);
}

export function paletteRecentItems(paths: string[], query: string, section: string): CommandItem[] {
  const needle = query.trim().toLowerCase();
  const filtered = (needle ? paths.filter((path) => relativePath(path).toLowerCase().includes(needle)) : paths).slice(0, 80);
  for (const path of filtered) paletteTargets.set(path, { path });
  return filtered.map((path) => ({ id: path, label: relativePath(path), group: section }));
}

function hiddenDirectoryMatch(relPath: string): boolean {
  return relPath
    .split(/[\\/]/)
    .slice(0, -1)
    .some((part) => part.startsWith("."));
}

/** Hide files under dot-directories from the file palette, matching the
 *  project tree; a query that starts with `.` still finds them. */
function visibleFileMatches(matches: FileMatch[], query: string): FileMatch[] {
  if (query.trim().startsWith(".")) return matches;
  return matches.filter((match) => !hiddenDirectoryMatch(match.relPath));
}

function commandPaletteItems(query: string, group?: string): CommandItem[] {
  return actionPaletteItems(query, group);
}

function symbolItems(symbols: SymbolMatch[], group: string): CommandItem[] {
  return symbols.map((symbol, index) => {
    const id = `symbol:${index}`;
    paletteTargets.set(id, { path: symbol.path, line: symbol.range?.start?.line });
    const container = symbol.container ? ` · ${symbol.container}` : "";
    return {
      id,
      label: `${symbol.name}${container}`,
      group,
      keywords: [symbol.kind, symbol.relPath],
    };
  });
}

export async function runPalette(query: string): Promise<void> {
  cancelPaletteRequest();
  paletteTargets.clear();
  paletteItems.set([]);
  paletteSummary.set("");
  const mode = paletteMode();
  if (mode === "text" && !query.trim()) {
    paletteLoading.set(false);
    return;
  }
  if (mode === "actions") {
    const rows = commandPaletteItems(query);
    paletteItems.set(rows);
    paletteSummary.set(`${rows.length} action${rows.length === 1 ? "" : "s"}`);
    paletteLoading.set(false);
    return;
  }
  if (mode === "line") {
    const line = Number.parseInt(query.trim(), 10);
    if (query.trim() && Number.isFinite(line) && line > 0) {
      paletteItems.set([{ id: `line:${line}`, label: `Go to line ${line}`, group: "Line" }]);
      paletteSummary.set("Enter to go");
    } else {
      paletteItems.set([]);
      paletteSummary.set("Type a line number");
    }
    paletteLoading.set(false);
    return;
  }
  if (mode === "classes" || mode === "symbols" || mode === "everywhere") {
    const needle = query.trim();
    const filter: SymbolFilter = mode === "classes" ? "types" : "all";
    const group = mode === "classes" ? "Classes" : "Symbols";
    paletteLoading.set(true);
    const searches: Promise<unknown>[] = [];
    let symbols: SymbolMatch[] = [];
    let files: FileMatch[] = [];
    if (needle && mode !== "classes" && mode !== "symbols") {
      searches.push(
        rpc.invoke<FileMatch[]>("find_files", { query: needle, limit: 40 }).catch(() => []).then((value) => {
          files = Array.isArray(value) ? value : [];
        }),
      );
    }
    if (needle || mode === "classes" || mode === "symbols") {
      searches.push(
        rpc
          .invoke<SymbolMatch[]>("find_symbols", { query: needle, filter, limit: 80 })
          .catch(() => [])
          .then((value) => {
            symbols = Array.isArray(value) ? value : [];
          }),
      );
    }
    await Promise.all(searches);
    const items: CommandItem[] = [];
    if (mode === "everywhere") {
      items.push(...commandPaletteItems(needle, "Actions"));
      if (needle) {
        const visible = visibleFileMatches(files, needle);
        for (const file of visible) paletteTargets.set(file.path, { path: file.path });
        items.push(...visible.map((file) => ({ id: file.path, label: file.relPath, group: "Files" })));
      } else {
        const paths = await rpc.invoke<string[]>("recent_files").catch(() => []);
        items.push(...paletteRecentItems(paths, "", "Recent"));
      }
    }
    items.push(...symbolItems(symbols, group));
    paletteItems.set(items);
    if (mode === "everywhere") {
      const filesCount = items.filter((item) => item.group === "Files" || item.group === "Recent").length;
      const actionCount = items.filter((item) => item.id.startsWith("command:")).length;
      const parts = [
        filesCount > 0 ? `${filesCount} file${filesCount === 1 ? "" : "s"}` : "",
        symbols.length > 0 ? `${symbols.length} symbol${symbols.length === 1 ? "" : "s"}` : "",
        actionCount > 0 ? `${actionCount} action${actionCount === 1 ? "" : "s"}` : "",
      ].filter(Boolean);
      paletteSummary.set(parts.length > 0 ? parts.join(" · ") : "No matches");
    } else {
      const noun = mode === "classes" ? (symbols.length === 1 ? "class" : "classes") : symbols.length === 1 ? "symbol" : "symbols";
      paletteSummary.set(`${symbols.length} ${noun}`);
    }
    paletteLoading.set(false);
    return;
  }
  paletteLoading.set(true);
  try {
    if (mode === "recent" || (mode === "files" && !query.trim())) {
      const paths = await rpc.invoke<string[]>("recent_files").catch(() => []);
      const items = paletteRecentItems(paths, query, mode === "recent" ? "Recent files" : "Recent");
      paletteItems.set(items);
      paletteSummary.set(`${items.length} recent file${items.length === 1 ? "" : "s"}`);
      paletteLoading.set(false);
      return;
    }
    if (mode === "files") {
      const raw = await rpc.invoke<FileMatch[]>("find_files", { query, limit: 60 });
      const matches = visibleFileMatches(Array.isArray(raw) ? raw : [], query);
      for (const match of matches) paletteTargets.set(match.path, { path: match.path });
      paletteItems.set(matches.map((match) => ({ id: match.path, label: match.relPath, group: "Files" })));
      paletteSummary.set(`${matches.length} file${matches.length === 1 ? "" : "s"}`);
      paletteLoading.set(false);
      return;
    }

    const request = ++paletteRequestSeq;
    const channel = rpc.channel((data) => {
      const event = data as SearchEvent;
      if (!event || typeof event !== "object") return;
      if (event.type === "file") {
        const file = event.file;
        const additions: CommandItem[] = [];
        file.matches.slice(0, 12).forEach((match, index) => {
          const id = `${file.path}\u0000${match.line}\u0000${index}`;
          paletteTargets.set(id, { path: file.path, line: match.line });
          const text = match.text.trim().replace(/\s+/g, " ");
          additions.push({
            id,
            label: `${file.relPath}:${match.line + 1}  ${text.slice(0, 120)}`,
            group: file.relPath,
          });
        });
        paletteItems.set([...paletteItems(), ...additions]);
      } else if (event.type === "done") {
        const summary = event.summary;
        paletteSummary.set(
          `${summary.matches} match${summary.matches === 1 ? "" : "es"} in ${summary.files} file${summary.files === 1 ? "" : "s"}${summary.limitHit ? " · limit reached" : ""}`,
        );
        paletteLoading.set(false);
        paletteChannel = 0;
      }
    });
    paletteChannel = channel.id;
    paletteRequest = request;
    await rpc.invoke("search_start", {
      request,
      query: {
        pattern: query,
        isRegex: false,
        caseSensitive: false,
        wholeWord: false,
        include: [],
        exclude: [],
        scope: { kind: "project" },
        maxMatches: 500,
      },
      onEvent: channel.arg,
    });
  } catch (error) {
    if (paletteOpen()) {
      paletteLoading.set(false);
      showNotice(`Search failed: ${errorText(error)}`);
    }
  }
}

export function revealLine(line: number, attempt = 0): void {
  setTimeout(() => {
    if (editorRuntime.ref) editorRuntime.ref.goToLine(line);
    else if (attempt < 12) revealLine(line, attempt + 1);
  }, 60);
}

export async function choosePalette(id: string): Promise<void> {
  paletteOpen.set(false);
  cancelPaletteRequest();
  if (id.startsWith("command:")) {
    runAction(id.slice("command:".length), "search");
    return;
  }
  if (id.startsWith("line:")) {
    const line = Number.parseInt(id.slice("line:".length), 10);
    if (Number.isFinite(line) && line > 0) revealLine(line - 1);
    return;
  }
  const target = paletteTargets.get(id);
  if (!target) return;
  await openPath(target.path);
  if (target.line !== undefined) revealLine(target.line);
}

export async function refreshVcs(): Promise<void> {
  if (!project()) {
    branch.set(null);
    vcsFileStatus.set({});
    return;
  }
  try {
    const [info, statuses] = await Promise.all([
      rpc.invoke<BranchInfo | null>("vcs_branch_info", { repo: null }).catch(() => null),
      rpc.invoke<FileStatus[]>("vcs_status").catch(() => []),
    ]);
    branch.set(info);
    const map: Record<string, FileStatus> = {};
    for (const status of statuses) map[status.path] = status;
    vcsFileStatus.set(map);
    const root = project()?.root;
    if (root) postVcsChanged(root);
  } catch {
    branch.set(null);
    vcsFileStatus.set({});
  }
}

export function scheduleVcsRefresh(): void {
  if (vcsTimer !== undefined) clearTimeout(vcsTimer);
  vcsTimer = setTimeout(() => {
    vcsTimer = undefined;
    void refreshVcs();
  }, 450);
}

const VCS_TOKEN: Record<ChangeKind, keyof Theme> = {
  added: "vcsAdded",
  modified: "vcsModified",
  deleted: "vcsDeleted",
  renamed: "vcsModified",
  untracked: "vcsUntracked",
  ignored: "vcsIgnored",
  conflicted: "vcsConflict",
};
export const VCS_COLORS = new Proxy({} as Record<ChangeKind, string>, {
  get(_target, kind: string | symbol) {
    const token = VCS_TOKEN[kind as ChangeKind];
    return token ? T[token] : T.faint;
  },
});

export function vcsColor(path: string): string | null {
  const status = vcsFileStatus()[path];
  if (!status) return null;
  const kind = status.unstaged ?? status.staged;
  return kind ? VCS_COLORS[kind] : null;
}

export function resetTerminal(): void {
  const id = terminalId();
  if (id !== null) void rpc.invoke("term_kill", { id }).catch(() => undefined);
  detachTerminal(true);
  terminalRuntime.cols = 80;
  terminalRuntime.rows = 24;
  terminalTitle.set("");
  terminalStarted.set(false);
}

/** Detaches this client's terminal channel without killing the PTY on the server,
 *  so a transient WebSocket reconnect can reattach to the running shell. */
export function detachTerminal(clearHistory = false): void {
  if (terminalChannelId > 0) {
    rpc.closeChannel(terminalChannelId);
    terminalChannelId = 0;
  }
  terminalId.set(null);
  terminalRuntime.ref = null;
  terminalRuntime.ready = false;
  if (clearHistory) terminalRuntime.history = "";
  terminalError.set("");
}

function terminalOutputChannel(onChunk?: (text: string) => void): { $channel: number } {
  const channel = rpc.channel((data) => {
    const text = typeof data === "string" ? data : String(data);
    if (onChunk) {
      onChunk(text);
      return;
    }
    terminalRuntime.history += text;
    if (terminalRuntime.history.length > 500_000) {
      terminalRuntime.history = terminalRuntime.history.slice(-400_000);
    }
    if (terminalRuntime.ref && terminalRuntime.ready) {
      try {
        terminalRuntime.ref.write(text);
      } catch {
        terminalRuntime.ref = null;
      }
    }
  });
  terminalChannelId = channel.id;
  return channel.arg;
}

/** Reuse a PTY this window left running before a reload or disconnect, instead
 *  of spawning a new shell and orphaning the old one. Older leaks are extra
 *  sessions and are terminated once one is attached. */
async function attachExistingTerminal(): Promise<boolean> {
  const sessions = await rpc.invoke<TerminalSessionInfo[]>("term_list").catch(() => []);
  if (sessions.length === 0) return false;
  const session = sessions[0];
  let liveDelta = "";
  let attachedReady = false;
  const onOutput = terminalOutputChannel((text) => {
    if (!attachedReady) {
      liveDelta += text;
      return;
    }
    terminalRuntime.history += text;
    if (terminalRuntime.history.length > 500_000) {
      terminalRuntime.history = terminalRuntime.history.slice(-400_000);
    }
    if (terminalRuntime.ref && terminalRuntime.ready) {
      try {
        terminalRuntime.ref.write(text);
      } catch {
        terminalRuntime.ref = null;
      }
    }
  });
  const attached = await rpc.invoke<TerminalAttach>("term_attach", {
    id: session.id,
    cols: terminalRuntime.cols || 80,
    rows: terminalRuntime.rows || 24,
    onOutput,
  });
  // Replace local history with the server's ring buffer so reattaching does not
  // duplicate output already rendered before the disconnect.
  terminalRuntime.history = attached.buffered + liveDelta;
  if (terminalRuntime.history.length > 500_000) {
    terminalRuntime.history = terminalRuntime.history.slice(-400_000);
  }
  attachedReady = true;
  terminalId.set(attached.session.id);
  terminalTitle.set(attached.session.title);
  void rpc.invoke("term_resize", { id: attached.session.id, cols: terminalRuntime.cols, rows: terminalRuntime.rows }).catch(() => undefined);
  // Sessions from earlier reloads (before reattach existed) should not stay
  // behind. The window key is one client, so only one can be live.
  for (const extra of sessions.slice(1)) {
    void rpc.invoke("term_kill", { id: extra.id }).catch(() => undefined);
  }
  return true;
}

export async function ensureTerminal(): Promise<void> {
  if (terminalId() !== null || !project()) return;
  terminalError.set("");
  try {
    if (await attachExistingTerminal()) return;
    const onOutput = terminalOutputChannel();
    const info = await rpc.invoke<TerminalInfo>("term_spawn", {
      options: {
        cwd: project()!.root,
        shell: null,
        args: [],
        env: {},
        cols: 80,
        rows: 24,
        shellIntegration: true,
      },
      onOutput,
    });
    terminalId.set(info.id);
    terminalTitle.set(info.title);
    void rpc.invoke("term_resize", { id: info.id, cols: terminalRuntime.cols, rows: terminalRuntime.rows }).catch(() => undefined);
  } catch (error) {
    terminalError.set(errorText(error));
    showNotice(`Terminal failed: ${errorText(error)}`);
  }
}

export function focusTerminal(attempt = 0): void {
  setTimeout(() => {
    if (terminalRuntime.ref) terminalRuntime.ref.focus();
    else if (attempt < 12) focusTerminal(attempt + 1);
  }, 70);
}

export function parentPath(path: string): string {
  const clean = path.replace(/\/+$/, "");
  const index = clean.lastIndexOf("/");
  return index > 0 ? clean.slice(0, index) : "/";
}

function utf8Base64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export async function createEntry(): Promise<void> {
  const current = project();
  if (!current) return;
  const name = newEntryName().trim();
  newEntryError.set("");
  if (!name) {
    newEntryError.set("Enter a name");
    return;
  }
  const base = (selectedDir() ?? current.root).replace(/\/+$/, "");
  const path = `${base}/${name.replace(/^\/+/, "")}`;
  try {
    const body = newEntryTemplateBody();
    if (newEntryKind() === "file" && body !== null) {
      const stem = name.replace(/\.[^.]*$/, "");
      const projectName = current.displayName || current.name;
      const now = new Date();
      const date = now.toISOString().slice(0, 10);
      const time = now.toTimeString().slice(0, 8);
      const expanded = body
        .replace(/\$NAME\$/g, stem)
        .replace(/\$FILE_NAME\$/g, name)
        .replace(/\$PROJECT_NAME\$/g, projectName)
        .replace(/\$PACKAGE\$/g, "")
        .replace(/\$PACKAGE_NAME\$/g, "")
        .replace(/\$USER\$/g, rpc.serverHome.split(/[\\/]/).filter(Boolean).pop() ?? "")
        .replace(/\$DATE\$/g, date)
        .replace(/\$TIME\$/g, time)
        .replace(/\$YEAR\$/g, String(now.getUTCFullYear()))
        .replace(/\$END\$/g, "");
      await rpc.invoke("fs_create_file_bytes", { path, data: utf8Base64(expanded) });
    } else {
      await rpc.invoke(newEntryKind() === "dir" ? "fs_create_dir" : "fs_create_file", { path });
    }
    newEntryOpen.set(false);
    newEntryName.set("");
    newEntryTemplate.set("");
    newEntryTemplateBody.set(null);
    newEntryError.set("");
    await loadDir(base);
    if (newEntryKind() === "file") await openPath(path);
  } catch (error) {
    newEntryError.set(`Cannot create ${newEntryKind()}: ${errorText(error)}`);
  }
}

// ---------------------------------------------------------------------------
// Backend actions
// ---------------------------------------------------------------------------

let lastConnectedInstance = "";
let lastConnectedUrl = "";

/** Re-opens every open document handle on a freshly restarted server instance,
 *  remapping editor group keys and preserving unsaved local edits. */
async function reopenDocumentTabs(): Promise<void> {
  const snapshot = tabs();
  if (snapshot.length === 0) return;
  const keyRemap = new Map<string, string>();
  const toSync: number[] = [];
  const nextTabs: Tab[] = [];

  for (const tab of snapshot) {
    if (tab.kind !== "doc" && tab.kind !== "pluginCustom") {
      nextTabs.push(tab);
      continue;
    }
    try {
      const info = await rpc.invoke<DocumentInfo>("doc_open", { path: tab.path });
      const oldKey = tabKey(tab);
      const dirty = tab.dirty && tab.text !== info.text;
      const updated: Tab = {
        ...tab,
        doc: info.id,
        path: info.path,
        version: info.version,
        text: dirty ? tab.text : info.text,
        sentText: info.text,
        savedText: info.text,
        encoding: info.encoding || tab.encoding,
        lineEnding: info.lineEnding || tab.lineEnding,
        readOnly: info.readOnly,
        dirty,
      };
      const newKey = tabKey(updated);
      if (oldKey !== newKey) keyRemap.set(oldKey, newKey);
      nextTabs.push(updated);
      if (dirty && !info.readOnly) toSync.push(info.id);
    } catch {
      // Keep dirty tabs so unsaved edits are never silently discarded.
      if (tab.dirty) nextTabs.push(tab);
    }
  }

  batch(() => {
    tabs.set(nextTabs);
    const groups = editorGroups();
    const alive = new Set(nextTabs.map(tabKey));
    const remapKeys = (keys: string[]) => keys.map((k) => keyRemap.get(k) ?? k).filter((k) => alive.has(k));
    const remapActive = (key: string | null, keys: string[]) => {
      const mapped = key !== null ? (keyRemap.get(key) ?? key) : null;
      return mapped !== null && keys.includes(mapped) ? mapped : firstKey(keys);
    };
    const primaryKeys = remapKeys(groups.primary.keys);
    const secondaryKeys = remapKeys(groups.secondary.keys);
    editorGroups.set({
      primary: { id: "primary", keys: primaryKeys, activeKey: remapActive(groups.primary.activeKey, primaryKeys) },
      secondary: { id: "secondary", keys: secondaryKeys, activeKey: remapActive(groups.secondary.activeKey, secondaryKeys) },
    });
    if (nextTabs.length === 0) {
      splitMode.set("none");
      activePane.set("primary");
      editorGroups.set(emptyGroups());
      activeIndex.set(-1);
    } else {
      if (activeIndex() >= nextTabs.length) {
        activeIndex.set(nextTabs.length - 1);
      }
      if (splitMode() !== "none" && (primaryKeys.length === 0 || secondaryKeys.length === 0)) {
        unsplitEditor();
      }
    }
  });

  for (const doc of toSync) void requestSync(doc);
}

/** Flushes any edits buffered locally while the socket was disconnected. */
function syncPendingDocumentEdits(): void {
  for (const tab of tabs()) {
    if ((tab.kind === "doc" || tab.kind === "pluginCustom") && !tab.readOnly && tab.text !== tab.sentText) {
      void requestSync(tab.doc);
    }
  }
}

/** Restores the active project in place after a reconnect to the same project. */
async function recoverSameProject(info: ProjectInfo, serverRestarted: boolean): Promise<void> {
  project.set(info);
  projectOpenError.set("");
  welcome.set(false);
  if (serverRestarted) {
    await reopenDocumentTabs();
    detachTerminal(true);
    terminalStarted.set(true);
    void ensureTerminal();
  } else {
    syncPendingDocumentEdits();
    const wasStarted = terminalStarted();
    detachTerminal(false);
    if (wasStarted) {
      terminalStarted.set(true);
      void ensureTerminal();
    }
  }
  refreshLoadedDirs();
  void refreshVcs();
  void loadWorkbenchSettings();
  void rpc.invoke("lsp_resend_diagnostics").catch(() => undefined);
}

async function openProjectOnServer(path: string): Promise<ProjectInfo> {
  const clean = path.trim();
  const canonical = clean.replace(/[\\/]+$/, "");
  await rpc.invoke("project_trust_set", { path: clean, trusted: true, folder: true }).catch(() => undefined);
  try {
    return await rpc.invoke<ProjectInfo>("open_project", { path: clean });
  } catch (error) {
    const current = await rpc.invoke<ProjectInfo | null>("project_current").catch(() => null);
    if (!current || current.root !== canonical) throw error;
    return current;
  }
}

export async function boot(options: { quiet?: boolean } = {}): Promise<BootOutcome> {
  void loadRecentProjects();
  await loadServerAddress();
  const prevInstance = lastConnectedInstance;
  const prevUrl = lastConnectedUrl;
  const prevRoot = project()?.root ?? null;

  try {
    connection.set("connecting");
    await rpc.connect();
    connection.set("ready");

    const sameUrl = !!prevUrl && prevUrl === rpc.connectedUrl;
    const switchedServer = !!prevUrl && prevUrl !== rpc.connectedUrl;
    const serverRestarted =
      !!prevInstance && !!rpc.serverInstance && prevInstance !== rpc.serverInstance && sameUrl;
    lastConnectedInstance = rpc.serverInstance;
    lastConnectedUrl = rpc.connectedUrl;

    const launch = await rpc.invoke<Launch | null>("window_take_launch").catch(() => null);
    const current = await rpc.invoke<ProjectInfo | null>("project_current").catch(() => null);

    if (current) {
      if (launch?.project) {
        await rpc.invoke("window_complete_launch").catch(() => undefined);
      }
      if (!switchedServer && prevRoot === current.root) {
        await recoverSameProject(current, serverRestarted);
      } else {
        await adoptProject(current, true);
      }
      for (const file of launch?.files ?? []) void openPath(file);
      return { ok: true, serverRestarted };
    }

    // Server has no open project yet (fresh launch or after a server restart).
    const targetPath = launch?.project || (serverRestarted && sameUrl && prevRoot ? prevRoot : null);
    if (targetPath) {
      const info = await openProjectOnServer(targetPath);
      if (launch?.project) {
        await rpc.invoke("window_complete_launch").catch(() => undefined);
      }
      if (!switchedServer && prevRoot === info.root) {
        await recoverSameProject(info, true);
      } else {
        await adoptProject(info, true);
      }
      pathInput.set(targetPath);
      welcome.set(false);
      for (const file of launch?.files ?? []) void openPath(file);
      return { ok: true, serverRestarted };
    }

    tabs.set([]);
    activeIndex.set(-1);
    pendingClose.set(null);
    project.set(null);
    welcome.set(true);
    return { ok: true, serverRestarted };
  } catch (error) {
    const message = errorText(error);
    connection.set("error");
    if (!options.quiet) {
      showNotice(`Cannot connect to the host server: ${message}`, {
        id: "connection-status",
        kind: "error",
      });
    }
    // Never pop the Welcome dialog over an already-open workspace during reconnect retries.
    if (!options.quiet && !project()) {
      welcome.set(true);
    }
    return { ok: false, serverRestarted: false, error: message };
  }
}

export async function adoptProject(info: ProjectInfo, resetTabs = true): Promise<void> {
  closeCommitView();
  const epoch = resetTabs ? ++sessionEpoch : sessionEpoch;
  if (resetTabs) {
    // Hold the session save until the restore has read the stored session and
    // reopened its tabs; otherwise the boot snapshot clobbers it with an empty tab pool.
    sessionRestoring = true;
    cancelSessionSave();
  }
  project.set(info);
  rememberProject(info);
  projectOpenError.set("");
  tree.set({});
  expanded.set({ [info.root]: true });
  if (resetTabs) {
    tabs.set([]);
    activeIndex.set(-1);
    pendingClose.set(null);
  }
  resetTerminal();
  // The Terminal tool starts with the project; if its dock is restored on
  // reload it should open a shell instead of the manual Start panel.
  terminalStarted.set(true);
  void ensureTerminal();
  branch.set(null);
  vcsFileStatus.set({});
  selectedDir.set(info.root);
  await loadDir(info.root);
  if (project()?.root !== info.root) {
    if (resetTabs && epoch === sessionEpoch) {
      sessionRestoring = false;
      scheduleSessionSave();
    }
    return;
  }
  if (resetTabs) {
    try {
      await restoreSession(info.root, epoch);
    } finally {
      if (epoch === sessionEpoch) {
        sessionRestoring = false;
        scheduleSessionSave();
      }
    }
  }
  void refreshVcs();
  void loadWorkbenchSettings();
  // Language servers publish diagnostics before a reloaded UI listens; ask
  // for them again whenever a project is adopted.
  void rpc.invoke("lsp_resend_diagnostics").catch(() => undefined);
}

export async function openProject(path: string): Promise<void> {
  const clean = path.trim();
  if (!clean) {
    projectOpenError.set("Enter a project path");
    return;
  }
  const canonical = clean.replace(/[\\/]+$/, "");
  if (project()?.root === canonical) {
    projectOpenError.set("");
    welcome.set(false);
    return;
  }
  if (tabs().some((tab) => tab.dirty)) {
    projectOpenError.set("Save or close unsaved editors before switching projects");
    return;
  }
  projectOpenError.set("");
  busy.set("Opening project…");
  const progress = startProgress("Opening project…", { detail: clean });
  try {
    await rpc.invoke("project_trust_set", { path: clean, trusted: true, folder: true }).catch(() => undefined);
    let info: ProjectInfo;
    try {
      info = await rpc.invoke<ProjectInfo>("open_project", { path: clean });
    } catch (error) {
      const current = await rpc.invoke<ProjectInfo | null>("project_current").catch(() => null);
      // Only a reconnect to the project that is already open may reuse it.
      // Falling back for any failed path would silently "open" the old
      // project and hide the real error.
      if (!current || current.root !== canonical) throw error;
      info = current;
    }
    await adoptProject(info);
    pathInput.set(clean);
    welcome.set(false);
    progress.finish(`Opened ${info.displayName || info.name}`);
  } catch (error) {
    const message = errorText(error);
    projectOpenError.set(`Cannot open project: ${message}`);
    progress.fail(`Cannot open project: ${message}`);
  } finally {
    busy.set("");
  }
}

export async function loadDir(path: string): Promise<void> {
  try {
    const entries = await rpc.invoke<FileEntry[]>("fs_read_dir", { path });
    const visible = entries
      .filter((entry) => !entry.ignored && !entry.excluded && !(entry.hidden && isDir(entry)))
      .sort(compareEntries);
    tree.set({ ...tree(), [path]: visible });
  } catch (error) {
    showNotice(`Cannot read ${baseName(path)}: ${errorText(error)}`);
  }
}

export function toggleDir(entry: FileEntry): void {
  const next = { ...expanded() };
  if (next[entry.path]) delete next[entry.path];
  else {
    next[entry.path] = true;
    if (!tree()[entry.path]) void loadDir(entry.path);
  }
  expanded.set(next);
}

export async function openFile(entry: FileEntry): Promise<void> {
  closeCommitView();
  closeDiffState();
  const existing = tabs().findIndex((tab) => tab.path === entry.path);
  if (existing >= 0) {
    activateIndex(existing);
    postFileOpened(entry.path);
    return;
  }
  await openPath(entry.path);
}

export async function openPath(path: string, quiet = false): Promise<void> {
  closeCommitView();
  // A diff is a transient review view over the editor island; opening a
  // document must bring the document forward.
  closeDiffState();
  const existing = tabs().findIndex((tab) => tab.path === path);
  if (existing >= 0) {
    activateIndex(existing);
    postFileOpened(tabs()[existing]?.path ?? path);
    return;
  }
  busy.set(`Opening ${baseName(path)}…`);
  try {
    const info = await rpc.invoke<DocumentInfo>("doc_open", { path });
    const customEditor = customEditorResolver?.(info.path) ?? null;
    const tab: Tab = {
      kind: customEditor ? "pluginCustom" : "doc",
      doc: info.id,
      path: info.path,
      name: baseName(info.path),
      text: info.text,
      sentText: info.text,
      savedText: info.text,
      version: info.version,
      language: languageFor(info.path) === "text" ? info.language || "text" : languageFor(info.path),
      encoding: info.encoding || "UTF-8",
      lineEnding: info.lineEnding || "LF",
      readOnly: info.readOnly,
      dirty: false,
      task: null,
      pluginId: customEditor?.pluginId ?? null,
      pluginView: customEditor?.view ?? null,
      pluginLayout: customEditor?.layout ?? null,
    };
    tabs.set([...tabs(), tab]);
    addTabToActivePane(tab);
    activateIndex(tabs().length - 1);
    postFileOpened(tab.path);
  } catch (error) {
    if (!quiet) showNotice(`Cannot open ${baseName(path)}: ${errorText(error)}`);
  } finally {
    busy.set("");
  }
}

export function diffText(before: string, after: string): TextChange {
  let start = 0;
  const limit = Math.min(before.length, after.length);
  while (start < limit && before[start] === after[start]) start++;
  let endBefore = before.length;
  let endAfter = after.length;
  while (endBefore > start && endAfter > start && before[endBefore - 1] === after[endAfter - 1]) {
    endBefore--;
    endAfter--;
  }
  return { from: start, to: endBefore, insert: after.slice(start, endAfter) };
}

export async function syncLoop(doc: number): Promise<void> {
  while (true) {
    const index = tabs().findIndex((tab) => tab.doc === doc);
    if (index < 0) return;
    const tab = tabs()[index];
    if (tab.readOnly || tab.text === tab.sentText) return;
    // Wait for reconnect rather than spamming sync error toasts on every keystroke;
    // `syncPendingDocumentEdits()` flushes buffered edits as soon as the socket is ready.
    if (connection() !== "ready") return;

    const base = tab.sentText;
    const nextText = tab.text;
    const change = diffText(base, nextText);
    let version: number;
    try {
      version = await rpc.invoke<number>("doc_edit", {
        doc,
        baseVersion: tab.version,
        changes: { changes: [change] },
      });
    } catch (error) {
      showNotice(`Edit sync failed: ${errorText(error)}`);
      return;
    }

    const after = tabs().findIndex((item) => item.doc === doc);
    if (after < 0) return;
    const current = tabs()[after];
    tabs.set(
      tabs().map((item, i) =>
        i === after ? { ...item, sentText: nextText, version, dirty: item.text !== item.savedText } : item,
      ),
    );
    if (current.text === nextText) return;
  }
}

export function requestSync(doc: number): Promise<void> {
  const existing = syncLocks[doc];
  if (existing) return existing.then(() => requestSync(doc));
  const task = syncLoop(doc).finally(() => {
    if (syncLocks[doc] === task) delete syncLocks[doc];
  });
  syncLocks[doc] = task;
  return task;
}

export function scheduleSync(doc: number): void {
  if (syncTimers[doc] !== undefined) clearTimeout(syncTimers[doc]);
  syncTimers[doc] = setTimeout(() => {
    delete syncTimers[doc];
    void requestSync(doc);
  }, 220);
}

export function onEditorChange(value: string): void {
  const index = activeIndex();
  const tab = tabs()[index];
  if (!tab || tab.readOnly) return;
  const doc = tab.doc;
  tabs.set(
    tabs().map((item) =>
      item.doc === doc ? { ...item, text: value, dirty: value !== item.savedText } : item,
    ),
  );
  scheduleSync(doc);
}

export async function saveDoc(doc: number): Promise<boolean> {
  const index = tabs().findIndex((item) => item.doc === doc);
  if (index < 0) return false;
  const tab = tabs()[index];
  if (tab.readOnly) {
    showNotice("This file is read-only");
    return false;
  }
  busy.set("Saving…");
  const progress = startProgress(`Saving ${tab.name}…`);
  try {
    await requestSync(doc);
    const before = tabs().find((item) => item.doc === doc);
    const savedText = before?.text ?? tab.text;
    await rpc.invoke("doc_save", { doc });
    const after = tabs().findIndex((item) => item.doc === doc);
    if (after >= 0) {
      const current = tabs()[after];
      tabs.set(
        tabs().map((item, i) =>
          i === after ? { ...item, savedText, dirty: current.text !== savedText } : item,
        ),
      );
    }
    progress.finish(`Saved ${tab.name}`);
    postFileSaved(tab.path);
    scheduleVcsRefresh();
    return true;
  } catch (error) {
    progress.fail(`Save failed: ${errorText(error)}`);
    return false;
  } finally {
    busy.set("");
  }
}

export async function saveActive(): Promise<void> {
  const tab = activeTab();
  if (tab?.kind === "doc" || tab?.kind === "pluginCustom") await saveDoc(tab.doc);
}

/** Saves every dirty document; agent tabs have no document to write. */
export async function saveAll(): Promise<void> {
  const dirty = tabs().filter((tab) => (tab.kind === "doc" || tab.kind === "pluginCustom") && tab.dirty);
  if (dirty.length === 0) {
    showNotice("No unsaved documents");
    return;
  }
  for (const tab of dirty) await saveDoc(tab.doc);
}

export async function closeTab(doc: number, force = false): Promise<void> {
  await closeTabAt(
    tabs().findIndex((item) => item.doc === doc),
    force,
  );
}

/** Closes the tab at `index`: a document's host copy too, an agent tab just itself. */
export async function closeTabAt(index: number, force = false, pane?: PaneId): Promise<void> {
  const tab = tabs()[index];
  if (!tab) return;
  const removedKey = tabKey(tab);
  if (splitMode() !== "none" && pane) {
    const other: PaneId = pane === "secondary" ? "primary" : "secondary";
    const inThis = paneKeys(pane).includes(removedKey);
    const inOther = paneKeys(other).includes(removedKey);
    if (inThis && inOther) {
      // The same key is shown by both groups: closing it here leaves the
      // other group's copy open, without touching the shared tab.
      batch(() => {
        const group = editorGroups()[pane];
        const removedAt = group.keys.indexOf(removedKey);
        const keys = group.keys.filter((key) => key !== removedKey);
        let activeKey = group.activeKey;
        if (activeKey === removedKey || !keys.includes(activeKey ?? "")) {
          activeKey = keys.length > 0 ? keys[Math.min(removedAt, keys.length - 1)] : null;
        }
        updateGroup(pane, { keys, activeKey });
        if (keys.length === 0) unsplitEditor();
        else if (activePane() === pane && activeIndex() === index) {
          focusPane(pane);
          focusPaneEditor(pane);
        }
      });
      return;
    }
  }
  if (tab.kind === "doc" || tab.kind === "pluginCustom") {
    if (tab.dirty && !force) {
      pendingClose.set({ doc: tab.doc, name: tab.name });
      return;
    }
    await rpc.invoke("doc_close", { doc: tab.doc }).catch(() => undefined);
    postFileClosed(tab.path);
  }
  batch(() => {
    const beforeActive = activeIndex();
    const groups = editorGroups();
    const activeBefore: Record<PaneId, number> = {
      primary: paneIndex("primary"),
      secondary: paneIndex("secondary"),
    };
    const remaining = tabs().filter((_, i) => i !== index);
    const remap = (paneIndex: number): number => {
      if (paneIndex < 0) return -1;
      if (paneIndex < index) return paneIndex;
      if (paneIndex > index) return paneIndex - 1;
      return Math.min(index, remaining.length - 1);
    };
    const nextGroups: Record<PaneId, EditorGroup> = {
      primary: { id: "primary", keys: [], activeKey: null },
      secondary: { id: "secondary", keys: [], activeKey: null },
    };
    for (const id of ["primary", "secondary"] as const) {
      const keys = groups[id].keys.filter((key) => key !== removedKey);
      let activeKey = groups[id].activeKey;
      if (activeKey === removedKey || !keys.includes(activeKey ?? "")) {
        const moved = remap(activeBefore[id]);
        const candidate = moved >= 0 ? tabKey(remaining[moved]) : null;
        activeKey = candidate !== null && keys.includes(candidate) ? candidate : firstKey(keys);
      }
      nextGroups[id] = { id, keys, activeKey };
    }
    tabs.set(remaining);
    editorGroups.set(nextGroups);
    if (remaining.length === 0) {
      splitMode.set("none");
      activePane.set("primary");
      editorGroups.set(emptyGroups());
      activeIndex.set(-1);
      return;
    }
    if (index < beforeActive) activeIndex.set(beforeActive - 1);
    else if (index === beforeActive) activeIndex.set(Math.min(index, remaining.length - 1));
    if (splitMode() !== "none" && (nextGroups.primary.keys.length === 0 || nextGroups.secondary.keys.length === 0)) {
      unsplitEditor();
    }
  });
}

/** A session's conversation tab, or the New Task page: the editor island shows
 *  it instead of a document, so it has no host document behind it. */
function agentTab(kind: "agent" | "agentHome", name: string, task: string | null): Tab {
  return {
    kind,
    doc: -1,
    path: "",
    name,
    text: "",
    sentText: "",
    savedText: "",
    version: 0,
    language: "text",
    encoding: "UTF-8",
    lineEnding: "LF",
    readOnly: true,
    dirty: false,
    task,
  };
}

/** Shows the session's conversation in the editor island (a tab of its own). */
export function openAgentTab(task: string, title?: string): void {
  closeCommitView();
  closeDiffState();
  const existing = tabs().findIndex((tab) => tab.kind === "agent" && tab.task === task);
  if (existing >= 0) {
    activateIndex(existing);
    return;
  }
  const tab = agentTab("agent", title ?? "Agent Task", task);
  tabs.set([...tabs(), tab]);
  addTabToActivePane(tab);
  activateIndex(tabs().length - 1);
}

/** Shows the New Task page in the editor island. */
export function openAgentHomeTab(): void {
  closeCommitView();
  closeDiffState();
  const existing = tabs().findIndex((tab) => tab.kind === "agentHome");
  if (existing >= 0) {
    activateIndex(existing);
    return;
  }
  const tab = agentTab("agentHome", "New Agent Task", null);
  tabs.set([...tabs(), tab]);
  addTabToActivePane(tab);
  activateIndex(tabs().length - 1);
}

/** Follows a session's title (the agent names it, or the user renames it). */
export function renameAgentTab(task: string, title: string): void {
  let changed = false;
  const next = tabs().map((tab) => {
    if (tab.kind !== "agent" || tab.task !== task || tab.name === title) return tab;
    changed = true;
    return { ...tab, name: title };
  });
  if (changed) tabs.set(next);
}

/** The session the editor island shows, when its active tab is a conversation. */
export function activeAgentTask(): string | null {
  const tab = activeTab();
  return tab?.kind === "agent" ? tab.task : null;
}

export async function saveAndClosePending(): Promise<void> {
  const target = pendingClose();
  if (!target) return;
  pendingClose.set(null);
  if (await saveDoc(target.doc)) await closeTab(target.doc, true);
}

export async function discardAndClosePending(): Promise<void> {
  const target = pendingClose();
  if (!target) return;
  pendingClose.set(null);
  await closeTab(target.doc, true);
}

export function refreshLoadedDirs(): void {
  for (const path of Object.keys(tree())) void loadDir(path);
}

export function scheduleTreeRefresh(): void {
  if (treeRefreshTimer !== undefined) clearTimeout(treeRefreshTimer);
  treeRefreshTimer = setTimeout(() => {
    treeRefreshTimer = undefined;
    refreshLoadedDirs();
    scheduleVcsRefresh();
  }, 350);
}

