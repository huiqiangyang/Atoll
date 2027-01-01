// The slice of the ide-host IPC surface this workbench uses.
// The full generated surface was 18k lines (the removed src/bindings.ts); these are the
// commands and shapes the nsh shell needs for project + editor + save.
export interface ProjectInfo {
  trusted: boolean;
  root: string;
  name: string;
  displayName: string;
  isGit: boolean;
}

export type EntryKind = "file" | "dir" | "symlink";

export interface FileEntry {
  name: string;
  path: string;
  kind: EntryKind;
  size: number;
  mtimeMs: number | null;
  ignored: boolean;
  excluded: boolean;
  hidden: boolean;
  targetKind?: EntryKind | null;
}

export interface DocumentInfo {
  id: number;
  path: string;
  text: string;
  version: number;
  language: string;
  encoding: string;
  hasBom: boolean;
  lineEnding: string;
  readOnly: boolean;
  dirty: boolean;
  large?: boolean;
  tooLarge?: boolean;
}

export interface TextChange {
  from: number;
  to: number;
  insert: string;
}

export interface Launch {
  project: string | null;
  files: string[];
}

export interface ReadyInfo {
  version: string;
  protocol: number;
  os: string;
  arch: string;
  home: string;
}

export interface FileMatch {
  path: string;
  relPath: string;
  score: number;
  indices: number[];
}

export interface LineMatch {
  line: number;
  text: string;
  ranges: [number, number][];
  textOffset: number;
}

export interface FileMatches {
  path: string;
  relPath: string;
  matches: LineMatch[];
}

export interface SearchSummary {
  files: number;
  matches: number;
  limitHit: boolean;
  cancelled: boolean;
  elapsedMs: number;
}

export type SearchEvent = { type: "file"; file: FileMatches } | { type: "done"; summary: SearchSummary };

export type ChangeKind = "added" | "modified" | "deleted" | "renamed" | "untracked" | "ignored" | "conflicted";

export interface FileStatus {
  path: string;
  relPath: string;
  staged: ChangeKind | null;
  unstaged: ChangeKind | null;
  renamedFrom: string | null;
}

export interface BranchInfo {
  head: string | null;
  upstream: string | null;
  ahead: number;
  behind: number;
}

export interface TerminalInfo {
  id: number;
  title: string;
  pid: number | null;
}

export interface TerminalSessionInfo {
  id: number;
  title: string;
  pid: number | null;
  cwd: string;
  appTitle: string | null;
  commandRunning: boolean;
}

export interface TerminalAttach {
  session: TerminalSessionInfo;
  buffered: string;
}

// ---------------------------------------------------------------------------
// Agents (`agent_*`; the ACP coding agents the host runs)
// ---------------------------------------------------------------------------

export type AgentStatus = "starting" | "running" | "needsInput" | "ready" | "failed" | "limited" | "archived";

export type Isolation = "worktree" | "local";

export interface AgentConfigValue {
  value: string;
  name: string;
  description?: string | null;
  /** Relative cost tier from ACP `_meta` (`low`, `medium`, `high`…). */
  costCategory?: string | null;
  /** Usage multiplier from ACP `_meta` (`1x`, `0x`, `3x`…). */
  usageMultiplier?: string | null;
}

export interface AgentCommand {
  name: string;
  description: string;
  hint?: string | null;
  source: string;
  choices?: AgentConfigValue[];
}

export interface AgentConfigOption {
  id: string;
  name: string;
  description?: string | null;
  category: string | null;
  current: string | null;
  defaultValue?: string | null;
  values: AgentConfigValue[];
}

export interface AgentQueued {
  id: string;
  prompt: { text: string; files: string[]; images: unknown[] };
}

export interface AgentInterrupted {
  reason: string;
  atMs?: number | null;
  wasWaitingForInput?: boolean;
  autoResumeOnce?: boolean;
}

export interface AgentCost {
  amount: number;
  /** ISO 4217 code (e.g. `USD`), or `credits` for AI-credit billing. */
  currency: string;
}

export interface AgentUsage {
  used: number;
  size: number;
  cost?: AgentCost | null;
}

/** An API request the agent is about to retry (ACP `atoll_retry` update), or Atoll holding
 *  a turn while the network is down (`deadlineMs` set). */
export interface AgentRetry {
  attempt: number;
  maxRetries?: number | null;
  retryAtMs: number;
  error?: string | null;
  deadlineMs?: number | null;
}

export interface AgentTokens {
  input: number;
  cached: number;
  output: number;
}

export interface AgentSessionStats {
  tokens?: AgentTokens | null;
  compressions?: number;
}

export interface AgentTask {
  id: string;
  title: string;
  provider: string;
  model: string | null;
  status: AgentStatus;
  isolation: Isolation;
  cwd: string;
  branch: string | null;
  base: string | null;
  error: string | null;
  createdMs: number | null;
  updatedMs: number | null;
  config: AgentConfigOption[];
  commands?: AgentCommand[];
  queue?: AgentQueued[];
  usage: AgentUsage | null;
  stats?: AgentSessionStats | null;
  /** When a `limited` task's usage limit resets (ms since the epoch), if the agent said. */
  resetsMs?: number | null;
  /** Pending network or API retry. */
  retry?: AgentRetry | null;
  interrupted?: AgentInterrupted | null;
  unread?: boolean;
  automation?: { automationName: string; runNumber: number } | null;
}

export interface AgentProvider {
  id: string;
  name: string;
  installed: boolean;
  command: string;
  loginHint: string | null;
  cliInstallCommand?: string | null;
  config: AgentConfigOption[];
}

export interface AgentQuestionOption {
  label: string;
  description?: string;
}

export interface AgentQuestion {
  header?: string;
  question: string;
  multiSelect?: boolean;
  options: AgentQuestionOption[];
}

export interface AgentPermissionOption {
  id: string;
  name: string;
  /** `allow_once`, `allow_always`, `reject_once` or `reject_always`. */
  kind: string;
}

export interface AgentToolDiff {
  path: string;
  added: number;
  removed: number;
}

export interface AgentImage {
  mimeType: string;
  /** Base64 image bytes; empty when a history entry carries metadata only until loaded. */
  data: string;
  name?: string | null;
  inlineNumber?: number | null;
}

export interface AgentImageChunk {
  mimeType: string;
  data: string;
  name?: string | null;
  inlineNumber?: number | null;
  next: number | null;
}

export type AgentEntry =
  | { type: "user"; text: string; attachments: string[]; images?: AgentImage[]; sentMs?: number | null; doneMs?: number | null; steered?: boolean }
  | { type: "agent"; text: string }
  | { type: "thought"; text: string }
  | {
      type: "tool";
      id: string;
      title: string;
      kind: string;
      status: "pending" | "running" | "completed" | "failed";
      output: string | null;
      command?: string | null;
      images?: AgentImage[];
      diffs?: AgentToolDiff[];
      startedMs?: number | null;
      endedMs?: number | null;
    }
  | { type: "question"; id: string; title: string; questions: AgentQuestion[]; chosen: string | null }
  | {
      type: "permission";
      id: number;
      title: string;
      command?: string | null;
      options: AgentPermissionOption[];
      chosen: string | null;
    }
  | { type: "plan"; items: { content: string; status: string }[] }
  | {
      type: "subagent";
      id: string;
      title: string | null;
      description: string | null;
      status: string;
      activity: string | null;
      tools: number;
    }
  | { type: "error"; message: string };

/** One `agent_subscribe` notification. */
export type AgentEvent =
  | { type: "task"; task: AgentTask }
  | { type: "removed"; id: string }
  | { type: "truncated"; task: string; length: number }
  | { type: "entry"; task: string; subagent: string | null; index: number; entry: AgentEntry }
  | { type: "append"; task: string; subagent: string | null; index: number; from: number; text: string }
  | { type: "toolOutput"; task: string; subagent: string | null; index: number; from: number; text: string }
  | { type: "attention"; task: string; eventId: string; reason: string }
  | { type: "providers" }
  | { type: string };

// ---------------------------------------------------------------------------
// Search everywhere / Go to Class / Go to Symbol / Replace in Files
// ---------------------------------------------------------------------------

export interface Position {
  line: number;
  character: number;
}

export interface Range {
  start: Position;
  end: Position;
}

export type SymbolFilter = "all" | "types";

export type SymbolKind =
  | "file"
  | "module"
  | "namespace"
  | "package"
  | "class"
  | "interface"
  | "struct"
  | "enum"
  | "enumMember"
  | "trait"
  | "function"
  | "method"
  | "constructor"
  | "field"
  | "property"
  | "variable"
  | "constant"
  | "typeParameter"
  | "typeAlias"
  | "macro"
  | "event"
  | "operator"
  | "key"
  | "widget"
  | "unknown";

export interface SymbolMatch {
  name: string;
  kind: SymbolKind;
  container: string | null;
  path: string;
  relPath: string;
  range: Range;
  score: number;
  indices: number[];
}

export interface ReplaceTarget {
  path: string;
  only?: Position[] | null;
  skip?: Position[] | null;
}

export interface ReplaceSummary {
  files: number;
  replacements: number;
  failed: number;
  unsaved: number;
  cancelled: boolean;
  elapsedMs: number;
}

export type ReplaceEvent =
  | { type: "file"; path: string; replacements: number; done: number; total: number }
  | { type: "failed"; path: string; message: string; done: number; total: number }
  | { type: "done"; summary: ReplaceSummary };

export type SearchScope = { kind: "project" } | { kind: "directory"; path: string } | { kind: "files"; paths: string[] };

export interface SearchQuery {
  pattern: string;
  isRegex: boolean;
  caseSensitive: boolean;
  wholeWord: boolean;
  include: string[];
  exclude: string[];
  scope: SearchScope;
  maxMatches: number;
}
