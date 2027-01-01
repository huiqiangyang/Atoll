// The phone shell's view model. It derives Files, Git, Agents, recent files
// and the active task from the same workbench/git/agent signals the desktop
// islands use, so the mobile screens do not grow parallel copies of that state
// or of the navigation that follows the active tab.
import { signal } from "nsh";
import type { AgentTask, ChangeKind, FileEntry, FileStatus } from "./types";
import {
  activeTab,
  branch,
  openAgentHomeTab,
  openFile,
  openPath,
  project,
  showNotice,
  vcsFileStatus,
  VCS_COLORS,
} from "./workbench";
import {
  CHANGE_LETTERS,
  changeRows,
  hasHistoryFilters,
  historyFilterCount,
  historySummary,
  stagedRows,
  stashes,
  unstagedRows,
  type Stash,
} from "./git";
import {
  agentGroupLabel,
  filterAgentTimeGroups,
  type AgentTimeGroup,
  agentTasks,
  filterAgentGroups,
  isAgentBusy,
  isAgentInterrupted,
  openAgentSession,
  type AgentGroup,
} from "./agent";
import { errorText, rpc } from "./rpc";

export type MobileTab = "files" | "git" | "agents" | "terminal" | "settings";
export type MobileView = "root" | "file" | "agent" | "agentHome";
export type MobileGitPane = "changes" | "history";

// Navigation/task state lives with the model, not in the shell component.
export const mobileTab = signal<MobileTab>("agents");
export const mobileView = signal<MobileView>("root");
export const mobileGitPane = signal<MobileGitPane>("changes");
export const mobileRecentFiles = signal<string[]>([]);
export const mobileRecentOpen = signal(true);

export const MOBILE_TABS: Array<{ id: MobileTab; label: string; icon: string }> = [
  { id: "agents", label: "Agents", icon: "tw-agents" },
  { id: "files", label: "Files", icon: "tw-project" },
  { id: "git", label: "Git", icon: "tw-vcs" },
  { id: "terminal", label: "Terminal", icon: "tw-terminal" },
  { id: "settings", label: "Settings", icon: "settings" },
];

export function showMobileRoot(tab?: MobileTab): void {
  if (tab) mobileTab.set(tab);
  mobileView.set("root");
}

export function showMobileFile(): void {
  mobileTab.set("files");
  mobileView.set("file");
}

export function showMobileAgent(): void {
  mobileTab.set("agents");
  mobileView.set("agent");
}

export function showMobileAgentHome(): void {
  mobileTab.set("agents");
  mobileView.set("agentHome");
}

export function showMobileGitHistory(): void {
  mobileTab.set("git");
  mobileGitPane.set("history");
  mobileView.set("root");
}

export function toggleMobileGitPane(): void {
  mobileGitPane.set(mobileGitPane() === "changes" ? "history" : "changes");
}

export async function openMobileFile(entry: FileEntry): Promise<void> {
  await openFile(entry);
  showMobileFile();
}

export async function openMobilePath(path: string): Promise<void> {
  await openPath(path);
  showMobileFile();
}

export function openMobileSession(task: string): void {
  showMobileAgent();
  openAgentSession(task);
}

export function newMobileAgentTask(): void {
  openAgentHomeTab();
  showMobileAgentHome();
}

let lastDoc = -1;

/** Follow the active tab without changing the Files/Git/Agents roots. */
export function syncMobileRoute(): void {
  const current = activeTab();
  if (current?.kind === "agent") {
    showMobileAgent();
    return;
  }
  if (current?.kind === "agentHome") {
    showMobileAgentHome();
    return;
  }
  if (current?.kind === "doc") {
    if (current.doc !== lastDoc) {
      lastDoc = current.doc;
      showMobileFile();
    }
    return;
  }
  mobileView.set("root");
}

// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------

export function mobileChangeCount(): number {
  return changeRows().length;
}

export function mobileFilesSubtitle(): string {
  const head = branch()?.head;
  const count = mobileChangeCount();
  return [head ? `⎇ ${head}` : "", count ? `${count} change${count === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ");
}

/** The current document's VCS change, if its row is in the working tree. */
export function mobileActiveFileChange(): { kind: ChangeKind; letter: string; color: string } | null {
  const tab = activeTab();
  if (!tab || tab.kind !== "doc") return null;
  const status = vcsFileStatus()[tab.path];
  const kind = status ? status.unstaged ?? status.staged : null;
  return kind ? { kind, letter: CHANGE_LETTERS[kind], color: VCS_COLORS[kind] } : null;
}

let recentRequest = 0;

export async function loadMobileRecentFiles(limit = 4): Promise<void> {
  const root = project()?.root;
  const request = ++recentRequest;
  if (!root) {
    mobileRecentFiles.set([]);
    return;
  }
  try {
    const paths = await rpc.invoke<string[]>("recent_files");
    if (request === recentRequest) mobileRecentFiles.set((paths ?? []).slice(0, limit));
  } catch (error) {
    if (request !== recentRequest) return;
    mobileRecentFiles.set([]);
    if (project()?.root) showNotice(`Recent files failed: ${errorText(error)}`);
  }
}

// ---------------------------------------------------------------------------
// Git
// ---------------------------------------------------------------------------

export type MobileGitModel = {
  isGit: boolean;
  branch: string;
  changes: FileStatus[];
  staged: FileStatus[];
  unstaged: FileStatus[];
  stashes: Stash[];
  commitLabel: string;
  canCommit: boolean;
};

export function mobileBranchLabel(): string {
  return branch()?.head ?? "No branch";
}

export function mobileGitModel(): MobileGitModel {
  const changes = changeRows();
  const staged = stagedRows();
  return {
    isGit: !!project()?.isGit,
    branch: mobileBranchLabel(),
    changes,
    staged,
    unstaged: unstagedRows(),
    stashes: stashes(),
    commitLabel: `Commit${changes.length ? ` (${changes.length})` : ""}`,
    canCommit: changes.length > 0 || staged.length > 0,
  };
}

export function mobileHistoryState(): { hasFilters: boolean; filterCount: number; summary: string } {
  return {
    hasFilters: hasHistoryFilters(),
    filterCount: historyFilterCount(),
    summary: historySummary(),
  };
}

// ---------------------------------------------------------------------------
// Agents
// ---------------------------------------------------------------------------

export function mobileAgentGroups(query: string): AgentTimeGroup[] {
  return filterAgentTimeGroups(query);
}

export function mobileSessionCount(): number {
  return Object.keys(agentTasks()).length;
}

export function mobileActiveTaskId(): string {
  const tab = activeTab();
  return tab?.kind === "agent" ? tab.task ?? "" : "";
}

export function mobileActiveTask(): AgentTask | undefined {
  const id = mobileActiveTaskId();
  return id ? agentTasks()[id] : undefined;
}

export function mobileSessionDetail(task: AgentTask): string {
  if (task.status === "needsInput") return "Needs input";
  if (isAgentInterrupted(task)) return "Interrupted";
  if (task.status === "failed" || task.status === "limited") return agentGroupLabel(task);
  if (isAgentBusy(task)) return "Running";
  return "Ready";
}
