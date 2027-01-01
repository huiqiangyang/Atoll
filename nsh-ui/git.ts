// Git write workflow: staging, committing and pushing through the host.
//
// The status itself lives in workbench.ts (the project tree colours rows with
// it); this module owns the writes and the small amount of form state the
// Commit/Git tool windows share.
import { Clipboard, signal } from "nsh";
import { closeCommitView, openCommitView } from "./commit-view-state";
import { closeDiff, refreshDiff } from "./diff";
import { clearAllDiagnostics } from "./lsp";
import { errorText, rpc } from "./rpc";
import { startProgress } from "./progress";
import type { ChangeKind, FileStatus } from "./types";
import { branch, closeTab, closeTabAt, openPath, project, refreshLoadedDirs, refreshVcs, relativePath, showNotice, tabs, vcsFileStatus } from "./workbench";

export const commitMessage = signal("");
export const amend = signal(false);
export const signOff = signal(false);
export const runHooks = signal(true);
export const author = signal("");
export const committing = signal(false);
export const pushing = signal(false);
export const staging = signal(false);
export const lastCommit = signal("");
export const pushOutput = signal("");
export const stashes = signal<Stash[]>([]);
export const stashDropTarget = signal<Stash | null>(null);
export const discardTarget = signal<string[] | null>(null);
export const stashWorking = signal(false);
export const discarding = signal(false);
export const conflictWorking = signal(false);
export const branchBusy = signal(false);
export type CommitFile = {
  path: string;
  relPath: string;
  kind: string;
  oldPath?: string | null;
};

export const commitDetails = signal<{
  commit: CommitRow;
  message: string;
  branches: string[];
  signature: string;
  signer: string;
  key: string;
  fingerprint: string;
  files: CommitFile[];
} | null>(null);
export const commitDetailsLoading = signal(false);
export const commitFileDiff = signal<{
  file: CommitFile;
  commit: CommitRow;
  parent: string | null;
  oldText: string;
  newText: string;
  loading: boolean;
  error: string;
} | null>(null);
let commitDiffSeq = 0;
export const historyText = signal("");
export const historyAuthor = signal("");
export const historyPath = signal<string | null>(null);
// The raw text of the path filter. A controlled Input resets to its value on
// every write to a signal it reads, so it must not bind to the normalized path.
export const historyPathInput = signal("");
export const historyBranch = signal<string | null>(null);
export const historySince = signal<number | null>(null);
export const blame = signal<{
  path: string;
  lines: BlameLine[];
  text: string;
  loading: boolean;
} | null>(null);

export type Stash = {
  index: number;
  message: string;
  timeMs: number | null;
  id: string;
  base: string | null;
  untracked?: string | null;
};

export type CommitRow = {
  id: string;
  shortId: string;
  summary: string;
  author: string;
  timeMs: number | null;
  refs: string[];
  parents?: string[];
  graphParents?: string[] | null;
  graphDashed?: boolean[];
  dashed?: boolean[];
};

export type BranchRow = {
  name: string;
  current: boolean;
  remote: boolean;
  upstream: string | null;
};

export type BlameLine = {
  commit: string;
  author: string;
  timeMs: number | null;
  summary: string;
  originPath?: string | null;
  originLine?: number | null;
};

export const recentCommits = signal<CommitRow[]>([]);
export const localBranches = signal<BranchRow[]>([]);
export const historyLoading = signal(false);
export const branchesLoading = signal(false);

export const CHANGE_LETTERS: Record<ChangeKind, string> = {
  added: "A",
  modified: "M",
  deleted: "D",
  renamed: "R",
  untracked: "?",
  ignored: "I",
  conflicted: "!",
};

let remoteRequest = 1;
let historyTimer: number | undefined;
let historyRequest = 0;

function cleanPaths(paths: string[]): string[] {
  return [...new Set(paths.filter((path) => typeof path === "string" && path.length > 0))];
}

export function isBusy(): boolean {
  return staging() || committing() || pushing() || stashWorking() || discarding() || conflictWorking() || branchBusy();
}

/** All changes, in one stable, case-insensitive path order. Ignored files are
 *  not part of the commit workflow, so they are left out. */
export function changeRows(): FileStatus[] {
  return Object.values(vcsFileStatus())
    .filter((status) => {
      const staged = status.staged !== null && status.staged !== "ignored";
      const unstaged = status.unstaged !== null && status.unstaged !== "ignored";
      return staged || unstaged;
    })
    .sort((a, b) => {
      const left = (a.relPath || a.path).toLowerCase();
      const right = (b.relPath || b.path).toLowerCase();
      return left < right ? -1 : left > right ? 1 : 0;
    });
}

export function stagedRows(): FileStatus[] {
  return changeRows().filter((status) => status.staged !== null && status.staged !== "ignored");
}

export function unstagedRows(): FileStatus[] {
  return changeRows().filter((status) => status.unstaged !== null && status.unstaged !== "ignored");
}

/** The files a commit should include: the explicitly staged ones, or every
 *  change when nothing is staged (the simple one-button workflow). */
export function commitPaths(): string[] {
  const staged = stagedRows().map((status) => status.path);
  return staged.length > 0 ? staged : changeRows().map((status) => status.path);
}

export function changeKind(status: FileStatus, staged: boolean): ChangeKind | null {
  return staged ? status.staged : status.unstaged;
}

export async function stage(paths: string[]): Promise<boolean> {
  const targets = cleanPaths(paths);
  if (targets.length === 0 || isBusy()) return false;
  staging.set(true);
  try {
    await rpc.invoke("vcs_stage", { paths: targets });
    await refreshVcs();
    refreshDiff();
    return true;
  } catch (error) {
    showNotice(`Stage failed: ${errorText(error)}`);
    return false;
  } finally {
    staging.set(false);
  }
}

export async function unstage(paths: string[]): Promise<boolean> {
  const targets = cleanPaths(paths);
  if (targets.length === 0 || isBusy()) return false;
  staging.set(true);
  try {
    await rpc.invoke("vcs_unstage", { paths: targets });
    await refreshVcs();
    refreshDiff();
    return true;
  } catch (error) {
    showNotice(`Unstage failed: ${errorText(error)}`);
    return false;
  } finally {
    staging.set(false);
  }
}

export async function stageAll(): Promise<boolean> {
  return stage(unstagedRows().map((status) => status.path));
}

export async function unstageAll(): Promise<boolean> {
  return unstage(stagedRows().map((status) => status.path));
}

export async function commit(
  message: string,
  options: { amend?: boolean; paths?: string[] } = {},
): Promise<string | null> {
  const text = message.trim();
  if (!text) {
    showNotice("Enter a commit message");
    return null;
  }
  if (isBusy()) return null;
  committing.set(true);
  const progress = startProgress("Committing…");
  try {
    // With something in the index, commit the index: the user's staging
    // choice is the selection, and a partially staged file keeps its unstaged
    // edits out. With nothing staged, the one-button workflow commits the
    // working-tree content of every change.
    const staged = stagedRows().length > 0;
    const stage = staged ? [] : cleanPaths(options.paths ?? changeRows().map((status) => status.path));
    const commitOptions: Record<string, unknown> = {
      amend: !!options.amend,
      signOff: signOff(),
      author: author().trim() || null,
      runHooks: runHooks(),
    };
    if (stage.length > 0) commitOptions.stage = stage;
    const id = await rpc.invoke<string>("vcs_commit", {
      repo: null,
      message: text,
      options: commitOptions,
    });
    commitMessage.set("");
    lastCommit.set(id);
    amend.set(false);
    await refreshVcs();
    refreshDiff();
    void loadHistory();
    progress.finish(`Committed ${id.slice(0, 7)}`);
    return id;
  } catch (error) {
    progress.fail(`Commit failed: ${errorText(error)}`);
    return null;
  } finally {
    committing.set(false);
  }
}

export async function push(): Promise<boolean> {
  if (isBusy()) return false;
  if (!project()) {
    showNotice("Open a project first");
    return false;
  }
  pushing.set(true);
  pushOutput.set("");
  const progress = startProgress("Pushing…");
  const channel = rpc.channel((data) => {
    const text = typeof data === "string" ? data : String(data);
    pushOutput.set(text);
    const last = text.trim().split("\n").pop();
    if (last) progress.detail(last.slice(0, 90));
  });
  try {
    await rpc.invoke("vcs_remote", {
      repo: null,
      request: remoteRequest++,
      op: { op: "push", force_with_lease: false, set_upstream: true },
      onOutput: channel.arg,
      shelfBatch: null,
    });
    await refreshVcs();
    void loadBranches();
    void loadHistory();
    progress.finish("Pushed");
    return true;
  } catch (error) {
    progress.fail(`Push failed: ${errorText(error)}`);
    return false;
  } finally {
    rpc.closeChannel(channel.id);
    pushing.set(false);
  }
}

function scheduleHistoryLoad(): void {
  if (historyTimer !== undefined) clearTimeout(historyTimer);
  historyTimer = setTimeout(() => {
    historyTimer = undefined;
    void loadHistory();
  }, 180);
}

export function setHistoryText(value: string): void {
  historyText.set(value);
  scheduleHistoryLoad();
}

export function setHistoryAuthor(value: string): void {
  historyAuthor.set(value);
  scheduleHistoryLoad();
}

/** Opens the log with just this file's history (Show History in the project tree). */
export function showFileHistory(path: string): void {
  historyText.set("");
  historyAuthor.set("");
  historyBranch.set(null);
  historySince.set(null);
  historyPath.set(path);
  historyPathInput.set(relativePath(path));
  void loadHistory();
}

export function setHistoryPathInput(value: string): void {
  historyPathInput.set(value);
  const trimmed = value.trim();
  if (!trimmed) {
    historyPath.set(null);
  } else {
    const root = project()?.root?.replace(/\/+$/, "");
    historyPath.set(trimmed.startsWith("/") || !root ? trimmed : `${root}/${trimmed.replace(/^\/+/, "")}`);
  }
  scheduleHistoryLoad();
}

export function setHistoryBranch(value: string | null): void {
  historyBranch.set(value);
  void loadHistory();
}

export function setHistorySince(value: number | null): void {
  historySince.set(value);
  void loadHistory();
}

export function clearHistoryPath(): void {
  historyPath.set(null);
  historyPathInput.set("");
  void loadHistory();
}

export function clearHistoryFilters(): void {
  historyText.set("");
  historyAuthor.set("");
  historyPath.set(null);
  historyPathInput.set("");
  historyBranch.set(null);
  historySince.set(null);
  void loadHistory();
}

/** Whether any log filter narrows the list (desktop toolbar and mobile sheet). */
export function hasHistoryFilters(): boolean {
  return !!historyText() || !!historyAuthor() || !!historyPath() || !!historyBranch() || historySince() !== null;
}

export function historyFilterCount(): number {
  return [historyText(), historyAuthor(), historyPath(), historyBranch(), historySince()].filter(
    (value) => value !== null && value !== "",
  ).length;
}

export function historySummary(): string {
  if (historyLoading()) return "Loading…";
  const count = recentCommits().length;
  return `${count} commit${count === 1 ? "" : "s"}`;
}

export async function loadHistory(): Promise<void> {
  if (historyTimer !== undefined) {
    clearTimeout(historyTimer);
    historyTimer = undefined;
  }
  if (!project()?.isGit) {
    recentCommits.set([]);
    return;
  }
  const request = ++historyRequest;
  historyLoading.set(true);
  try {
    const text = historyText().trim();
    const author = historyAuthor().trim();
    const rows = await rpc.invoke<CommitRow[]>("vcs_log", {
      repo: null,
      query: {
        branch: historyBranch(),
        path: historyPath(),
        author: author || null,
        text: text || null,
        sinceMs: historySince(),
        skip: 0,
        limit: 25,
      },
    });
    if (request !== historyRequest) return;
    recentCommits.set(Array.isArray(rows) ? rows : []);
  } catch {
    if (request !== historyRequest) return;
    recentCommits.set([]);
  } finally {
    if (request === historyRequest) historyLoading.set(false);
  }
}

export async function openBlame(path: string): Promise<void> {
  if (!project()?.isGit) {
    showNotice("Git blame needs a Git project");
    return;
  }
  blame.set({ path, lines: [], text: "", loading: true });
  try {
    const tab = tabs().find((item) => item.path === path);
    const text = tab ? tab.text : await rpc.invoke<string>("fs_read_text", { path });
    if (blame()?.path !== path) return;
    const lines = await rpc.invoke<BlameLine[]>("vcs_blame", { path, text, revision: null });
    if (blame()?.path !== path) return;
    blame.set({ path, text, lines: Array.isArray(lines) ? lines : [], loading: false });
  } catch (error) {
    if (blame()?.path === path) blame.set(null);
    showNotice(`Cannot annotate ${baseNameOf(path)}: ${errorText(error)}`);
  }
}

export function closeBlame(): void {
  blame.set(null);
}

export async function loadBranches(): Promise<void> {
  if (!project()?.isGit) {
    localBranches.set([]);
    return;
  }
  branchesLoading.set(true);
  try {
    const rows = await rpc.invoke<BranchRow[]>("vcs_branches", { repo: null });
    localBranches.set((Array.isArray(rows) ? rows : []).filter((row) => !row.remote));
  } catch {
    localBranches.set([]);
  } finally {
    branchesLoading.set(false);
  }
}

async function closeAllTabs(): Promise<void> {
  // Agent tabs have doc -1 and no document to close; keep them across a branch
  // switch, and close document tabs from the end so indices stay valid.
  for (let index = tabs().length - 1; index >= 0; index--) {
    if (tabs()[index]?.kind === "doc") await closeTabAt(index, true);
  }
}

/** Checkout a local branch. The workspace must be clean: unsaved editors would
 *  be lost or show the previous branch's text. On success the old documents are
 *  closed and the workbench reloads the tree and status. */
export async function checkoutBranch(name: string): Promise<boolean> {
  if (!project()?.isGit || isBusy()) return false;
  if (tabs().some((tab) => tab.dirty)) {
    showNotice("Save or close unsaved editors before switching branches");
    return false;
  }
  const current = branch()?.head;
  if (current === name) return true;
  committing.set(true);
  try {
    const outcome = await rpc.invoke<{ kind: string; files?: string[]; message?: string }>("vcs_checkout", {
      repo: null,
      branch: name,
      create: false,
      options: { mode: "normal" },
      shelfBatch: null,
    });
    if (outcome?.kind !== "done") {
      const files = outcome?.files ?? [];
      const detail = files.length ? ` (${files.slice(0, 3).join(", ")}${files.length > 3 ? "…" : ""})` : "";
      showNotice(`Cannot switch to ${name}: ${outcome?.kind ?? "checkout failed"}${detail}`);
      return false;
    }
    await closeAllTabs();
    closeDiff();
    clearAllDiagnostics();
    refreshLoadedDirs();
    await refreshVcs();
    await loadBranches();
    await loadHistory();
    showNotice(`Switched to ${name}`);
    return true;
  } catch (error) {
    showNotice(`Cannot switch to ${name}: ${errorText(error)}`);
    return false;
  } finally {
    committing.set(false);
  }
}

export async function openCommitDetails(commit: CommitRow): Promise<void> {
  if (!project()?.isGit) return;
  commitDiffSeq++;
  commitFileDiff.set(null);
  openCommitView();
  commitDetailsLoading.set(true);
  try {
    const [details, files] = await Promise.all([
      rpc.invoke<{
        message: string;
        containingBranches: string[];
        signature: string;
        signer: string;
        key: string;
        fingerprint: string;
      }>("vcs_log_details", { repo: null, revision: commit.id }),
      rpc.invoke<{ path: string; kind: string; oldPath?: string | null }[]>("vcs_commit_files", {
        repo: null,
        commit: commit.id,
      }),
    ]);
    commitDetails.set({
      commit,
      message: details.message,
      branches: details.containingBranches ?? [],
      signature: details.signature,
      signer: details.signer,
      key: details.key,
      fingerprint: details.fingerprint,
      files: (files ?? []).map((file) => ({
        path: file.path,
        relPath: relativePathOf(file.path),
        kind: file.kind,
        oldPath: file.oldPath ?? null,
      })),
    });
  } catch (error) {
    showNotice(`Cannot load commit: ${errorText(error)}`);
  } finally {
    commitDetailsLoading.set(false);
  }
}

export function closeCommitDetails(): void {
  commitDetails.set(null);
  commitFileDiff.set(null);
  commitDiffSeq++;
  closeCommitView();
}

export function closeCommitDiff(): void {
  commitDiffSeq++;
  commitFileDiff.set(null);
}

/** Loads one file of a commit against its first parent. Root commits compare
 *  against empty text; renames read the old path from the parent. */
export async function openCommitDiff(commit: CommitRow, file: CommitFile): Promise<void> {
  const seq = ++commitDiffSeq;
  const parent = commit.parents?.[0] ?? null;
  const root = project()?.root?.replace(/[\\/]+$/, "") ?? "";
  const absolute = (path: string) =>
    !path || path.startsWith("/") || /^[A-Za-z]:[\\/]/.test(path) ? path : `${root}/${path}`;
  const oldPath = absolute(file.oldPath ?? file.path);
  const newPath = absolute(file.path);
  commitFileDiff.set({
    file,
    commit,
    parent,
    oldText: "",
    newText: "",
    loading: true,
    error: "",
  });
  try {
    const [oldText, newText] = await Promise.all([
      parent
        ? rpc.invoke<string | null>("vcs_file_at", { path: oldPath, rev: parent }).catch(() => null)
        : Promise.resolve(null),
      rpc.invoke<string | null>("vcs_file_at", { path: newPath, rev: commit.id }).catch(() => null),
    ]);
    if (seq !== commitDiffSeq) return;
    commitFileDiff.set({
      file,
      commit,
      parent,
      oldText: oldText ?? "",
      newText: newText ?? "",
      loading: false,
      error: "",
    });
  } catch (error) {
    if (seq !== commitDiffSeq) return;
    commitFileDiff.set({
      file,
      commit,
      parent,
      oldText: "",
      newText: "",
      loading: false,
      error: errorText(error),
    });
  }
}

function relativePathOf(path: string): string {
  const root = project()?.root?.replace(/\/+$/, "");
  if (!root) return path;
  return path.startsWith(root + "/") ? path.slice(root.length + 1) : path;
}

export function conflictedRows(): FileStatus[] {
  return changeRows().filter(
    (status) => status.unstaged === "conflicted" || status.staged === "conflicted",
  );
}

export async function loadStashes(): Promise<void> {
  if (!project()?.isGit) {
    stashes.set([]);
    return;
  }
  try {
    const rows = await rpc.invoke<Stash[]>("vcs_stashes", { repo: null });
    stashes.set(Array.isArray(rows) ? rows : []);
  } catch {
    stashes.set([]);
  }
}

async function afterWorkingTreeChange(): Promise<void> {
  await closeAllTabs();
  closeDiff();
  clearAllDiagnostics();
  refreshLoadedDirs();
  await refreshVcs();
  await loadStashes();
}

export async function saveStash(): Promise<boolean> {
  if (!project()?.isGit || isBusy()) return false;
  if (tabs().some((tab) => tab.dirty)) {
    showNotice("Save or close unsaved editors before stashing");
    return false;
  }
  stashWorking.set(true);
  try {
    await rpc.invoke("vcs_stash_push", {
      repo: null,
      message: null,
      includeUntracked: true,
      keepIndex: false,
      paths: null,
    });
    await afterWorkingTreeChange();
    showNotice("Changes stashed");
    return true;
  } catch (error) {
    showNotice(`Cannot stash changes: ${errorText(error)}`);
    return false;
  } finally {
    stashWorking.set(false);
  }
}

export async function applyStash(stash: Stash, pop: boolean): Promise<boolean> {
  if (!project()?.isGit || isBusy()) return false;
  if (tabs().some((tab) => tab.dirty)) {
    showNotice("Save or close unsaved editors before applying a stash");
    return false;
  }
  stashWorking.set(true);
  try {
    const result = await rpc.invoke<{ outcome?: { kind?: string } }>("vcs_stash_apply", {
      repo: null,
      stash,
      pop,
      reinstateIndex: true,
      branch: null,
    });
    await afterWorkingTreeChange();
    if (result?.outcome?.kind === "conflicts") showNotice("Stash applied with conflicts");
    else showNotice(pop ? "Stash popped" : "Stash applied");
    return true;
  } catch (error) {
    showNotice(`Cannot apply stash: ${errorText(error)}`);
    return false;
  } finally {
    stashWorking.set(false);
  }
}

export async function dropStash(stash: Stash): Promise<boolean> {
  if (!project()?.isGit || isBusy()) return false;
  stashWorking.set(true);
  try {
    await rpc.invoke("vcs_stash_drop", { repo: null, stash });
    await loadStashes();
    showNotice("Stash dropped");
    return true;
  } catch (error) {
    showNotice(`Cannot drop stash: ${errorText(error)}`);
    return false;
  } finally {
    stashWorking.set(false);
  }
}

/** Open the shared Drop Stash confirmation for `stash`. */
export function requestDropStash(stash: Stash): void {
  if (!project()?.isGit || isBusy()) return;
  stashDropTarget.set(stash);
}

export function cancelDropStash(): void {
  if (!stashWorking()) stashDropTarget.set(null);
}

export async function confirmDropStash(): Promise<boolean> {
  const target = stashDropTarget();
  if (!target) return false;
  const ok = await dropStash(target);
  if (ok) stashDropTarget.set(null);
  return ok;
}

export function requestDiscard(paths: string[]): void {
  const clean = cleanPaths(paths);
  if (clean.length) discardTarget.set(clean);
}

export function cancelDiscard(): void {
  if (!discarding()) discardTarget.set(null);
}

export async function confirmDiscard(): Promise<boolean> {
  const paths = discardTarget();
  if (!paths || isBusy()) return false;
  const dirty = tabs().filter(
    (tab) => tab.dirty && paths.some((path) => tab.path === path || tab.path.startsWith(path.replace(/\/+$/, "") + "/")),
  );
  if (dirty.length) {
    showNotice(`Save or close ${dirty.map((tab) => tab.name).join(", ")} before discarding`);
    return false;
  }
  discarding.set(true);
  try {
    await rpc.invoke("vcs_discard", { paths });
    discardTarget.set(null);
    await refreshVcs();
    await loadStashes();
    refreshDiff();
    for (const path of paths) await reloadOpenPath(path);
    showNotice(paths.length === 1 ? `Discarded changes in ${baseNameOf(paths[0])}` : "Discarded changes");
    return true;
  } catch (error) {
    showNotice(`Cannot discard changes: ${errorText(error)}`);
    return false;
  } finally {
    discarding.set(false);
  }
}

async function reloadOpenPath(path: string): Promise<void> {
  const tab = tabs().find((item) => item.path === path);
  if (!tab || tab.dirty) return;
  await closeTab(tab.doc, true);
  await openPath(path);
}

export async function acceptConflict(path: string, side: "ours" | "theirs"): Promise<boolean> {
  if (!project()?.isGit || isBusy()) return false;
  const tab = tabs().find((item) => item.path === path);
  if (tab?.dirty) {
    showNotice(`Save or close ${tab.name} before resolving the conflict`);
    return false;
  }
  conflictWorking.set(true);
  try {
    await rpc.invoke("vcs_accept_conflict_side", { paths: [path], side });
    await reloadOpenPath(path);
    await refreshVcs();
    refreshDiff();
    showNotice(`Accepted ${side === "ours" ? "ours" : "theirs"} for ${baseNameOf(path)}`);
    return true;
  } catch (error) {
    showNotice(`Cannot resolve conflict: ${errorText(error)}`);
    return false;
  } finally {
    conflictWorking.set(false);
  }
}

export async function markResolved(path: string): Promise<boolean> {
  if (!project()?.isGit || isBusy()) return false;
  conflictWorking.set(true);
  try {
    await rpc.invoke("vcs_mark_resolved", { paths: [path] });
    await reloadOpenPath(path);
    await refreshVcs();
    refreshDiff();
    showNotice(`Marked ${baseNameOf(path)} resolved`);
    return true;
  } catch (error) {
    showNotice(`Cannot mark conflict resolved: ${errorText(error)}`);
    return false;
  } finally {
    conflictWorking.set(false);
  }
}

function baseNameOf(path: string): string {
  const clean = path.replace(/\/+$/, "");
  return clean.slice(clean.lastIndexOf("/") + 1);
}

async function afterBranchChange(): Promise<void> {
  await closeAllTabs();
  closeDiff();
  clearAllDiagnostics();
  refreshLoadedDirs();
  await refreshVcs();
  await loadBranches();
  await loadHistory();
  await loadStashes();
}

function hasDirtyTabs(): boolean {
  return tabs().some((tab) => tab.dirty);
}

async function runGitOperation(op: Record<string, unknown>, label: string, title = "Applying…"): Promise<boolean> {
  if (!project()?.isGit || isBusy()) return false;
  if (hasDirtyTabs()) {
    showNotice("Save or close unsaved editors before changing history");
    return false;
  }
  branchBusy.set(true);
  const progress = startProgress(title);
  const channel = rpc.channel(() => undefined);
  try {
    await rpc.invoke("vcs_operation", {
      repo: null,
      request: remoteRequest++,
      op,
      onOutput: channel.arg,
    });
    await afterBranchChange();
    progress.finish(label);
    return true;
  } catch (error) {
    progress.fail(`${label} failed: ${errorText(error)}`);
    return false;
  } finally {
    rpc.closeChannel(channel.id);
    branchBusy.set(false);
  }
}

export async function copyCommitHash(commit: CommitRow): Promise<void> {
  try {
    await Clipboard.writeText(commit.id);
    showNotice(`Copied ${commit.shortId}`);
  } catch {
    showNotice(commit.id);
  }
}

export async function cherryPickCommit(commit: CommitRow): Promise<boolean> {
  return runGitOperation(
    { op: "cherryPick", commits: [commit.id] },
    `Cherry-picked ${commit.shortId}`,
    "Cherry-picking…",
  );
}

export async function revertCommit(commit: CommitRow): Promise<boolean> {
  return runGitOperation({ op: "revert", commits: [commit.id] }, `Reverted ${commit.shortId}`, "Reverting…");
}

export async function resetToCommit(commit: CommitRow, mode: "soft" | "mixed" | "hard"): Promise<boolean> {
  return runGitOperation(
    { op: "reset", commit: commit.id, mode },
    `Reset to ${commit.shortId} (${mode})`,
    "Resetting…",
  );
}

export async function createTagAt(name: string, commit: CommitRow): Promise<boolean> {
  const tag = name.trim();
  if (!tag || !project()?.isGit || isBusy()) return false;
  branchBusy.set(true);
  try {
    await rpc.invoke("vcs_create_tag", {
      repo: null,
      name: tag,
      commit: commit.id,
      message: null,
      force: false,
    });
    await loadHistory();
    showNotice(`Tagged ${commit.shortId} as ${tag}`);
    return true;
  } catch (error) {
    showNotice(`Cannot create tag: ${errorText(error)}`);
    return false;
  } finally {
    branchBusy.set(false);
  }
}

export async function deleteBranch(name: string): Promise<boolean> {
  if (!name || !project()?.isGit || isBusy()) return false;
  if (branch()?.head === name) {
    showNotice("Cannot delete the current branch");
    return false;
  }
  branchBusy.set(true);
  try {
    await rpc.invoke("vcs_delete_branch", { repo: null, branch: name });
    await loadBranches();
    await loadHistory();
    showNotice(`Deleted branch ${name}`);
    return true;
  } catch (error) {
    showNotice(`Cannot delete ${name}: ${errorText(error)}`);
    return false;
  } finally {
    branchBusy.set(false);
  }
}

export async function renameBranch(from: string, to: string): Promise<boolean> {
  const name = to.trim();
  if (!from || !name || !project()?.isGit || isBusy()) return false;
  branchBusy.set(true);
  try {
    await rpc.invoke("vcs_rename_branch", { repo: null, from, to: name, unsetUpstream: false });
    await loadBranches();
    await refreshVcs();
    showNotice(`Renamed ${from} to ${name}`);
    return true;
  } catch (error) {
    showNotice(`Cannot rename ${from}: ${errorText(error)}`);
    return false;
  } finally {
    branchBusy.set(false);
  }
}

export async function rebaseOnto(name: string): Promise<boolean> {
  if (!name || !project()?.isGit || isBusy()) return false;
  if (tabs().some((tab) => tab.dirty)) {
    showNotice("Save or close unsaved editors before rebasing");
    return false;
  }
  branchBusy.set(true);
  try {
    await rpc.invoke("vcs_rebase", { repo: null, onto: name, shelfBatch: null });
    await afterBranchChange();
    showNotice(`Rebased onto ${name}`);
    return true;
  } catch (error) {
    showNotice(`Cannot rebase onto ${name}: ${errorText(error)}`);
    return false;
  } finally {
    branchBusy.set(false);
  }
}

export async function createBranch(name: string, start: string | null = null): Promise<boolean> {
  const branchName = name.trim();
  if (!branchName || !project()?.isGit || isBusy()) return false;
  if (tabs().some((tab) => tab.dirty)) {
    showNotice("Save or close unsaved editors before creating a branch");
    return false;
  }
  branchBusy.set(true);
  try {
    const outcome = await rpc.invoke<{
      created?: unknown;
      checkout?: { kind?: string; files?: string[] };
    }>("vcs_create_branch", {
      repo: null,
      name: branchName,
      start,
      checkout: true,
      overwrite: null,
      expectedTip: null,
      options: { mode: "normal" },
      shelfBatch: null,
    });
    if (!outcome?.created) {
      showNotice(`Cannot create branch ${branchName}`);
      return false;
    }
    if (outcome.checkout?.kind !== "done") {
      const files = outcome.checkout?.files ?? [];
      showNotice(`Branch created; checkout incomplete${files.length ? ` (${files.slice(0, 3).join(", ")})` : ""}`);
    }
    await afterBranchChange();
    showNotice(`Created branch ${branchName}`);
    return true;
  } catch (error) {
    showNotice(`Cannot create branch: ${errorText(error)}`);
    return false;
  } finally {
    branchBusy.set(false);
  }
}

async function runRemote(
  op: Record<string, unknown>,
  label: string,
  closeEditors: boolean,
  title = "Updating…",
): Promise<boolean> {
  if (!project()?.isGit || isBusy()) return false;
  branchBusy.set(true);
  const progress = startProgress(title);
  const channel = rpc.channel(() => undefined);
  try {
    await rpc.invoke("vcs_remote", {
      repo: null,
      request: remoteRequest++,
      op,
      onOutput: channel.arg,
      shelfBatch: null,
    });
    if (closeEditors) {
      await afterBranchChange();
    } else {
      await refreshVcs();
      await loadBranches();
      await loadHistory();
      await loadStashes();
    }
    progress.finish(label);
    return true;
  } catch (error) {
    progress.fail(`${label} failed: ${errorText(error)}`);
    return false;
  } finally {
    rpc.closeChannel(channel.id);
    branchBusy.set(false);
  }
}

export async function fetchRepository(): Promise<boolean> {
  return runRemote({ op: "fetch", background: false, report: false, skipRemotes: [] }, "Fetched", false, "Fetching…");
}

export async function pullRepository(): Promise<boolean> {
  if (!project()?.isGit || isBusy()) return false;
  if (tabs().some((tab) => tab.dirty)) {
    showNotice("Save or close unsaved editors before pulling");
    return false;
  }
  return runRemote(
    { op: "pull", rebase: false, expectedBranch: branch()?.head ?? null },
    "Pulled",
    true,
    "Pulling…",
  );
}

export async function mergeBranch(name: string): Promise<boolean> {
  const target = name.trim();
  if (!target || !project()?.isGit || isBusy()) return false;
  if (tabs().some((tab) => tab.dirty)) {
    showNotice("Save or close unsaved editors before merging");
    return false;
  }
  branchBusy.set(true);
  try {
    const outcome = await rpc.invoke<{ kind?: string }>("vcs_merge", {
      repo: null,
      branch: target,
      shelfBatch: null,
      smart: true,
    });
    if (outcome?.kind === "localChanges") {
      await refreshVcs();
      showNotice(`Cannot merge ${target}: local changes`);
      return false;
    }
    const kind = outcome?.kind ?? "done";
    if (kind === "done" || kind === "conflicts" || kind === "readyToCommit" || kind === "squashed") {
      await afterBranchChange();
    } else {
      await refreshVcs();
    }
    if (kind === "conflicts") showNotice(`Merged ${target} with conflicts`);
    else showNotice(`Merged ${target}`);
    return true;
  } catch (error) {
    showNotice(`Cannot merge ${target}: ${errorText(error)}`);
    return false;
  } finally {
    branchBusy.set(false);
  }
}

export async function refresh(): Promise<void> {
  await refreshVcs();
  void loadHistory();
  void loadBranches();
  void loadStashes();
}

/** Branch line for the tool windows. `branch()` is the same signal the status
 *  bar uses, so the two stay in step after every write. */
export function branchLabel(): string {
  if (!project()) return "No project";
  if (!project()?.isGit) return "Not a Git repository";
  const info = branch();
  if (!info) return "Loading…";
  return info.head ?? "Detached HEAD";
}
