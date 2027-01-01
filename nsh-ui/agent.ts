// Agent sessions (Claude Code, pi, Codex, Google Antigravity… over ACP, run by
// `ide-agent`).
//
// The Agents tool window only lists sessions; a session opens as a tab in the
// editor island (`openAgentSession`), so the conversation has the full width and
// the tool window stays a scannable list. The list, the conversation and the
// composer all read the signals here, which `agent_subscribe` keeps current.
import { signal } from "nsh";
import { T } from "./theme";
import { errorText, rpc } from "./rpc";
import { recordTokenOutput } from "./token-speed";
import {
  activeIndex,
  closeTabAt,
  openAgentTab,
  project,
  renameAgentTab,
  showNotice,
  tabs,
} from "./workbench";
import type { AgentEntry, AgentEvent, AgentImage, AgentImageChunk, AgentProvider, AgentQueued, AgentTask } from "./types";

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

export const agentTasks = signal<Record<string, AgentTask>>({});
export const agentProviders = signal<AgentProvider[]>([]);
export const agentLoaded = signal(false);
export const agentError = signal("");
/** Conversations by session id; `agentEntryState` says whether each is complete. */
export const agentEntries = signal<Record<string, AgentEntry[]>>({});
export const agentEntryState = signal<Record<string, "loading" | "ready" | "failed">>({});
/** What the user typed in each session's composer, kept while the tab is closed. */
export const agentDrafts = signal<Record<string, string>>({});
/** Absolute host paths the composer will attach to the next message. */
export const agentAttachments = signal<Record<string, string[]>>({});
/** A message is on its way to the host. */
export const agentSending = signal<Record<string, boolean>>({});
/** Sessions whose latest reply or question the user has not looked at. */
export const agentUnread = signal<Record<string, boolean>>({});
/** The New Task page's choices. */
export const agentHomeProvider = signal("");
export const agentHomeIsolation = signal<"local" | "worktree">("local");
export const agentHomeText = signal("");
export const agentHomeStarting = signal(false);
/** The registry install in flight: its id and the installer's latest line. */
export const agentInstalling = signal<{ id: string; text: string } | null>(null);

/** The ACP adapter for the pi coding agent (`pi-acp` in the ACP registry): the
 *  agent this workbench is built with, offered before it is installed. */
export const PI_AGENT_ID = "pi-acp";

let channelId = 0;
let subscribedRoot: string | null = null;
/** The project whose sessions are currently loaded on screen (survives transient reconnects). */
let loadedRoot: string | null = null;
let requestSeq = 1;
const nextRequest = () => requestSeq++;

// ---------------------------------------------------------------------------
// Subscription
// ---------------------------------------------------------------------------

export function disconnectAgents(): void {
  if (channelId) rpc.closeChannel(channelId);
  channelId = 0;
  subscribedRoot = null;
  loadedRoot = null;
  agentLoaded.set(false);
  agentTasks.set({});
  agentEntries.set({});
  agentEntryState.set({});
  agentUnread.set({});
  agentAttachments.set({});
  // Session tabs belong to the project whose host listed them.
  for (let index = tabs().length - 1; index >= 0; index--) {
    const kind = tabs()[index]?.kind;
    if (kind === "agent" || kind === "agentHome") void closeTabAt(index);
  }
}

/** Drops the event subscription without clearing the sessions or open tabs on screen.
 *  The next connectAgents() reattaches it to the reconnected socket. */
export function resetAgentSubscription(): void {
  if (channelId) rpc.closeChannel(channelId);
  channelId = 0;
  subscribedRoot = null;
}

/** Subscribes this window to the project's sessions and lists them. */
export async function connectAgents(): Promise<void> {
  const root = project()?.root ?? null;
  if (!root) {
    disconnectAgents();
    return;
  }
  if (subscribedRoot === root) return;
  const reattaching = loadedRoot === root;
  if (!reattaching) {
    disconnectAgents();
  } else if (channelId) {
    rpc.closeChannel(channelId);
    channelId = 0;
  }
  subscribedRoot = root;
  loadedRoot = root;
  const channel = rpc.channel((data) => {
    if (data && typeof data === "object") onAgentEvent(data as AgentEvent);
  });
  channelId = channel.id;
  try {
    const [tasks, providers] = await Promise.all([
      rpc.invoke<AgentTask[]>("agent_subscribe", { onEvent: channel.arg, subscriber: "main" }),
      rpc.invoke<AgentProvider[]>("agent_providers").catch(() => [] as AgentProvider[]),
    ]);
    if (subscribedRoot !== root) return;
    const unread: Record<string, boolean> = {};
    const byId: Record<string, AgentTask> = {};
    for (const task of tasks) {
      byId[task.id] = task;
      if (task.unread && task.status !== "archived") unread[task.id] = true;
    }
    agentTasks.set(byId);
    agentUnread.set(unread);
    agentProviders.set(providers);
    agentLoaded.set(true);
    agentError.set("");
    // Close any agent tabs whose session no longer exists on the server, and
    // reload open conversations to catch up on events missed while disconnected.
    for (let index = tabs().length - 1; index >= 0; index--) {
      const tab = tabs()[index];
      if (tab?.kind === "agent" && tab.task && !byId[tab.task]) {
        void closeTabAt(index);
      }
    }
    for (const tab of tabs()) {
      if (tab.kind === "agent" && tab.task && byId[tab.task]) void loadAgentEntries(tab.task);
    }
    if (!agentHomeProvider()) {
      const installed = providers.find((provider) => provider.installed);
      if (installed) agentHomeProvider.set(installed.id);
    }
  } catch (error) {
    // Let a later project/effect change retry the subscription.
    if (channelId) rpc.closeChannel(channelId);
    channelId = 0;
    subscribedRoot = null;
    agentLoaded.set(true);
    agentError.set(errorText(error));
  }
}

export async function refreshAgentProviders(): Promise<void> {
  try {
    const providers = await rpc.invoke<AgentProvider[]>("agent_providers");
    agentProviders.set(providers);
    if (!agentHomeProvider()) {
      const installed = providers.find((provider) => provider.installed);
      if (installed) agentHomeProvider.set(installed.id);
    }
  } catch {
    /* the list stays as it was */
  }
}

function onAgentEvent(event: AgentEvent): void {
  switch (event.type) {
    case "task":
      upsertTask((event as { task: AgentTask }).task);
      return;
    case "removed":
      removeTask((event as { id: string }).id);
      return;
    case "truncated":
      cutEntries((event as { task: string; length: number }).task, (event as { length: number }).length);
      return;
    case "entry":
      applyEntryEvent(event as Extract<AgentEvent, { type: "entry" }>);
      return;
    case "append":
    case "toolOutput":
      applyTextEvent(event as Extract<AgentEvent, { type: "append" | "toolOutput" }>);
      return;
    case "attention":
      agentUnread.update((unread) => ({ ...unread, [(event as { task: string }).task]: true }));
      return;
    case "providers":
      void refreshAgentProviders();
      return;
    default:
      return;
  }
}

function upsertTask(task: AgentTask): void {
  const known = agentTasks()[task.id];
  agentTasks.update((tasks) => ({ ...tasks, [task.id]: task }));
  if (known && known.title !== task.title) renameAgentTab(task.id, task.title);
  if (task.unread && task.status !== "archived") {
    agentUnread.update((unread) => (unread[task.id] ? unread : { ...unread, [task.id]: true }));
  }
  if (task.status === "archived") {
    agentUnread.update((unread) => {
      if (!unread[task.id]) return unread;
      const next = { ...unread };
      delete next[task.id];
      return next;
    });
  }
}

function removeTask(id: string): void {
  agentTasks.update((tasks) => {
    if (!(id in tasks)) return tasks;
    const next = { ...tasks };
    delete next[id];
    return next;
  });
  agentEntries.update((all) => {
    if (!(id in all)) return all;
    const next = { ...all };
    delete next[id];
    return next;
  });
  agentAttachments.update((all) => {
    if (!(id in all)) return all;
    const next = { ...all };
    delete next[id];
    return next;
  });
  // The session is gone from the project: its tab closes with it.
  const index = tabs().findIndex((tab) => tab.kind === "agent" && tab.task === id);
  if (index >= 0) void closeTabAt(index);
}

// ---------------------------------------------------------------------------
// Conversations
// ---------------------------------------------------------------------------

/** Applies one entry event; the conversation is loaded first when needed. */
function applyEntryEvent(event: Extract<AgentEvent, { type: "entry" }>): void {
  if (event.subagent) return;
  const entries = agentEntries()[event.task];
  if (!entries) {
    if (agentEntryState()[event.task] !== "loading") void loadAgentEntries(event.task);
    return;
  }
  if (event.index > entries.length) {
    void loadAgentEntries(event.task);
    return;
  }
  const previous = entries[event.index];
  const entry = event.entry;
  if (entry.type === "agent" || entry.type === "thought") {
    const previousText =
      previous && (previous.type === "agent" || previous.type === "thought") && previous.type === entry.type
        ? previous.text
        : null;
    if (previousText === null) {
      // The entry is new here: all of its text is new output.
      if (entry.text) recordTokenOutput(event.task, entry.text);
    } else {
      // The entry already existed. Only text beyond what was shown counts; a
      // replacement that is not an extension was counted chunk by chunk before,
      // so counting the whole text again would double it.
      const added = entry.text.startsWith(previousText) ? entry.text.slice(previousText.length) : "";
      if (added) recordTokenOutput(event.task, added);
    }
  }
  const next = entries.slice();
  next[event.index] = entry;
  agentEntries.update((all) => ({ ...all, [event.task]: next }));
}

/** Text the agent streamed into an entry (`append`) or into a tool's output (`toolOutput`). */
function applyTextEvent(event: Extract<AgentEvent, { type: "append" | "toolOutput" }>): void {
  if (event.subagent) return;
  const entries = agentEntries()[event.task];
  if (!entries) return;
  const entry = entries[event.index];
  if (!entry) return;
  let next: AgentEntry | null = null;
  if (entry.type === "tool") {
    const output = grown(entry.output ?? "", event.from, event.text);
    if (output === null) {
      void loadAgentEntries(event.task);
      return;
    }
    if (output !== entry.output) next = { ...entry, output };
  } else if (entry.type === "agent" || entry.type === "thought") {
    const text = grown(entry.text, event.from, event.text);
    if (text === null) {
      void loadAgentEntries(event.task);
      return;
    }
    if (text !== entry.text) {
      recordTokenOutput(event.task, event.text);
      next = { ...entry, text };
    }
  }
  if (!next) return;
  const copy = entries.slice();
  copy[event.index] = next;
  agentEntries.update((all) => ({ ...all, [event.task]: copy }));
}

/** `shown` with `text`, which follows its first `from` units, added; `null` when
 *  the copy here cannot take it (a gap), so the conversation is loaded again. */
function grown(shown: string, from: number, text: string): string | null {
  if (shown.length < from) return null;
  return shown.length >= from + text.length ? shown : shown + text.slice(shown.length - from);
}

function cutEntries(task: string, length: number): void {
  const entries = agentEntries()[task];
  if (!entries) return;
  agentEntries.update((all) => ({ ...all, [task]: entries.slice(0, length) }));
}

export async function loadAgentEntries(task: string): Promise<void> {
  agentEntryState.update((state) => ({ ...state, [task]: "loading" }));
  try {
    const entries = await rpc.invoke<AgentEntry[]>("agent_entries", { task, subagent: null, includeImages: false });
    agentEntries.update((all) => ({ ...all, [task]: entries }));
    agentEntryState.update((state) => ({ ...state, [task]: "ready" }));
  } catch (error) {
    agentEntryState.update((state) => ({ ...state, [task]: "failed" }));
    showNotice(`Cannot load the conversation: ${errorText(error)}`);
  }
}

export const agentEntryImageState = signal<Record<string, "loading" | "failed">>({});
const entryImageRequests = new Set<string>();

function setEntryImageState(key: string, state: "loading" | "failed" | null): void {
  agentEntryImageState.update((all) => {
    if (state === null) {
      if (!(key in all)) return all;
      const next = { ...all };
      delete next[key];
      return next;
    }
    if (all[key] === state) return all;
    return { ...all, [key]: state };
  });
}

function updateEntryImage(task: string, index: number, imageIndex: number, image: AgentImage): void {
  agentEntries.update((all) => {
    const current = all[task];
    const old = current?.[index];
    if (!current || !old || (old.type !== "tool" && old.type !== "user")) return all;
    const images = (old.images ?? []).slice();
    if (!images[imageIndex]) return all;
    images[imageIndex] = image;
    const next = current.slice();
    next[index] = { ...old, images };
    return { ...all, [task]: next };
  });
}

/** Loads the inline image bytes of a history entry that was opened without them. */
export function loadAgentEntryImages(task: string, index: number): void {
  const entry = agentEntries()[task]?.[index];
  if (!entry || (entry.type !== "tool" && entry.type !== "user")) return;
  const images = entry.images ?? [];
  if (!images.length || images.every((image) => !!image.data)) return;
  const key = `${task}:${index}`;
  if (entryImageRequests.has(key)) return;
  entryImageRequests.add(key);
  setEntryImageState(key, "loading");
  void (async () => {
    try {
      for (let imageIndex = 0; imageIndex < images.length; imageIndex++) {
        const current = agentEntries()[task]?.[index];
        if (!current || (current.type !== "tool" && current.type !== "user")) return;
        const image = current.images?.[imageIndex];
        if (!image || image.data) continue;
        const parts: string[] = [];
        let offset = 0;
        for (;;) {
          const chunk = await rpc.invoke<AgentImageChunk>("agent_entry_image", {
            task,
            subagent: null,
            index,
            image: imageIndex,
            offset,
          });
          parts.push(chunk.data);
          if (chunk.next === null) {
            updateEntryImage(task, index, imageIndex, {
              mimeType: chunk.mimeType,
              data: parts.join(""),
              name: chunk.name ?? image.name ?? null,
              inlineNumber: chunk.inlineNumber ?? image.inlineNumber ?? null,
            });
            break;
          }
          if (chunk.next <= offset) throw new Error("image stream did not advance");
          offset = chunk.next;
        }
      }
      setEntryImageState(key, null);
    } catch (error) {
      setEntryImageState(key, "failed");
      showNotice(`Cannot load image: ${errorText(error)}`);
    } finally {
      entryImageRequests.delete(key);
    }
  })();
}

export function retryAgentEntryImages(task: string, index: number): void {
  setEntryImageState(`${task}:${index}`, null);
  loadAgentEntryImages(task, index);
}

/** Opens a session's conversation in the editor island and marks it read. */
export function openAgentSession(task: string): void {
  openAgentTab(task, agentTasks()[task]?.title);
  if (!agentEntries()[task] && agentEntryState()[task] !== "loading") void loadAgentEntries(task);
  void markAgentRead(task);
}

export async function markAgentRead(task: string): Promise<void> {
  const wasUnread = !!agentUnread()[task] || !!agentTasks()[task]?.unread;
  agentUnread.update((unread) => {
    if (!unread[task]) return unread;
    const next = { ...unread };
    delete next[task];
    return next;
  });
  if (wasUnread) await rpc.invoke("agent_mark_read", { task }).catch(() => undefined);
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

export function setAgentDraft(task: string, text: string): void {
  agentDrafts.update((drafts) => ({ ...drafts, [task]: text }));
}

function uniquePaths(paths: string[]): string[] {
  return [...new Set(paths.map((path) => path.trim()).filter(Boolean))];
}

export function setAgentAttachments(task: string, paths: string[]): void {
  const clean = uniquePaths(paths);
  agentAttachments.update((all) => {
    const current = all[task] ?? [];
    if (clean.length === current.length && clean.every((path, index) => path === current[index])) return all;
    if (clean.length === 0) {
      if (!(task in all)) return all;
      const next = { ...all };
      delete next[task];
      return next;
    }
    return { ...all, [task]: clean };
  });
}

export function addAgentAttachments(task: string, paths: string[]): void {
  setAgentAttachments(task, [...(agentAttachments()[task] ?? []), ...paths]);
}

export function removeAgentAttachment(task: string, path: string): void {
  setAgentAttachments(task, (agentAttachments()[task] ?? []).filter((item) => item !== path));
}

/** Sends the composer's message as the next turn (or into the running one). */
export async function sendAgentPrompt(task: string, text: string, files: string[] = [], now = false): Promise<void> {
  const message = text.trim();
  const attachments = uniquePaths(files);
  if (!message && attachments.length === 0) return;
  setAgentDraft(task, "");
  // ACP agents can take a while before they publish the prompt they received.
  // Put the user's own entry in the conversation now, so the composer never
  // looks like it swallowed the message; the host's entry replaces it at the
  // same index when it arrives.
  const taskState = agentTasks()[task];
  // While a turn is running, a follow-up belongs in the queue until the host
  // starts it; do not show it twice as a conversation bubble and a queued row.
  const queued = !now && !!taskState && isAgentBusy(taskState);
  const pending: AgentEntry = {
    type: "user",
    text: message,
    attachments,
    sentMs: Date.now(),
    steered: now,
  };
  const queueEntry: AgentQueued | null = queued
    ? { id: `local-${Date.now()}`, prompt: { text: message, files: attachments, images: [] } }
    : null;
  const before = agentEntries()[task];
  if (queued && queueEntry) {
    agentTasks.update((tasks) => {
      const current = tasks[task];
      if (!current) return tasks;
      return { ...tasks, [task]: { ...current, queue: [...(current.queue ?? []), queueEntry] } };
    });
  } else if (before) {
    agentEntries.update((all) => ({ ...all, [task]: [...before, pending] }));
  }
  agentSending.update((sending) => ({ ...sending, [task]: true }));
  try {
    await rpc.invoke("agent_prompt", {
      task,
      prompt: { text: message, files: attachments, images: [] },
      now,
    });
    setAgentAttachments(task, []);
  } catch (error) {
    if (queueEntry) {
      agentTasks.update((tasks) => {
        const current = tasks[task];
        if (!current) return tasks;
        return { ...tasks, [task]: { ...current, queue: (current.queue ?? []).filter((item) => item.id !== queueEntry.id) } };
      });
    } else if (before) {
      agentEntries.update((all) => {
        const current = all[task];
        if (!current || current[current.length - 1] !== pending) return all;
        return { ...all, [task]: current.slice(0, -1) };
      });
    }
    setAgentDraft(task, message);
    setAgentAttachments(task, attachments);
    showNotice(`Cannot send the message: ${errorText(error)}`);
  } finally {
    agentSending.update((sending) => ({ ...sending, [task]: false }));
  }
}

export async function stopAgentTask(task: string): Promise<void> {
  await rpc.invoke("agent_cancel", { task, subagent: null }).catch((error: unknown) => {
    showNotice(`Cannot stop the agent: ${errorText(error)}`);
  });
}

/** Resumes an interrupted task's turn, or wakes a task waiting on a network retry now. */
export async function resumeAgentTask(task: string): Promise<void> {
  await rpc.invoke("agent_resume_task", { task }).catch((error: unknown) => {
    showNotice(`Cannot resume the task: ${errorText(error)}`);
  });
}

/** Clears a task's interrupted state without sending a continuation prompt. */
export async function dismissAgentInterrupted(task: string): Promise<void> {
  await rpc.invoke("agent_dismiss_interrupted", { task }).catch((error: unknown) => {
    showNotice(`Cannot dismiss the interruption: ${errorText(error)}`);
  });
}

/** Changes a session option (model, reasoning effort, mode…) for this task. */
export async function setAgentConfig(task: string, option: string, value: string): Promise<void> {
  await rpc.invoke("agent_set_config", { task, option, value }).catch((error: unknown) => {
    showNotice(`Cannot change the agent setting: ${errorText(error)}`);
  });
}

/** Removes one prompt from the running turn's queue. */
export async function unqueueAgentPrompt(task: string, queued: string): Promise<void> {
  await rpc.invoke("agent_unqueue", { task, queued }).catch((error: unknown) => {
    showNotice(`Cannot remove the queued prompt: ${errorText(error)}`);
  });
}

/** Withdraws a queued prompt back into the composer so it can be edited. */
export async function withdrawAgentPrompt(task: string, queued: string): Promise<void> {
  try {
    const item = await rpc.invoke<AgentQueued>("agent_unqueue", { task, queued });
    setAgentDraft(task, item?.prompt?.text ?? "");
    setAgentAttachments(task, (item?.prompt?.files ?? []) as string[]);
    agentTasks.update((tasks) => {
      const current = tasks[task];
      if (!current) return tasks;
      return { ...tasks, [task]: { ...current, queue: (current.queue ?? []).filter((entry) => entry.id !== queued) } };
    });
  } catch (error) {
    showNotice(`Cannot withdraw the queued prompt: ${errorText(error)}`);
  }
}

export async function answerAgentQuestion(task: string, question: string, answer: string): Promise<void> {
  await rpc.invoke("agent_answer_question", { task, question, answer }).catch((error: unknown) => {
    showNotice(`Cannot answer: ${errorText(error)}`);
  });
}

export async function respondAgentPermission(task: string, id: number, option: string | null): Promise<void> {
  await rpc.invoke("agent_respond", { task, permission: id, option }).catch((error: unknown) => {
    showNotice(`Cannot answer: ${errorText(error)}`);
  });
}

export async function archiveAgentTask(task: string): Promise<void> {
  await rpc.invoke("agent_archive", { task }).catch((error: unknown) => {
    showNotice(`Cannot archive: ${errorText(error)}`);
  });
}

export async function unarchiveAgentTask(task: string): Promise<void> {
  await rpc.invoke("agent_unarchive", { task }).catch((error: unknown) => {
    showNotice(`Cannot unarchive: ${errorText(error)}`);
  });
}

export async function deleteAgentTask(task: string, removeWorktree: boolean): Promise<void> {
  await rpc.invoke("agent_delete", { task, removeWorktree }).catch((error: unknown) => {
    showNotice(`Cannot delete: ${errorText(error)}`);
  });
}

export async function renameAgentTask(task: string, title: string): Promise<void> {
  const clean = title.trim();
  if (!clean) return;
  await rpc.invoke("agent_rename", { task, title: clean }).catch((error: unknown) => {
    showNotice(`Cannot rename: ${errorText(error)}`);
  });
}

/** Installs an agent from the ACP registry (npm, uv or a release binary), then
 *  makes it the New Task page's choice. */
export async function installAgent(id: string): Promise<void> {
  if (agentInstalling()) return;
  const channel = rpc.channel((data) => {
    const event = data as { type?: string; text?: string; message?: string };
    if (!event || typeof event !== "object") return;
    const text = event.type === "line" ? event.text : event.message;
    if (text) agentInstalling.set({ id, text });
  });
  agentInstalling.set({ id, text: "Starting the installer…" });
  try {
    await rpc.invoke("agent_registry_install", { id, request: nextRequest(), onEvent: channel.arg });
    await refreshAgentProviders();
    if (agentProviders().some((provider) => provider.id === id && provider.installed)) agentHomeProvider.set(id);
    showNotice("Agent installed");
  } catch (error) {
    showNotice(`Cannot install the agent: ${errorText(error)}`);
  } finally {
    rpc.closeChannel(channel.id);
    agentInstalling.set(null);
  }
}

/** Installs a missing built-in CLI agent with the command its provider lists. */
export async function installCliAgent(id: string, command: string): Promise<void> {
  if (agentInstalling()) return;
  const channel = rpc.channel((data) => {
    const event = data as { type?: string; text?: string; message?: string };
    if (!event || typeof event !== "object") return;
    const text = event.type === "line" ? event.text : event.message;
    if (text) agentInstalling.set({ id, text });
  });
  agentInstalling.set({ id, text: "Starting the installer…" });
  try {
    await rpc.invoke("agent_cli_install", {
      provider: id,
      approvedCommand: command,
      request: nextRequest(),
      onEvent: channel.arg,
    });
    await refreshAgentProviders();
    if (agentProviders().some((provider) => provider.id === id && provider.installed)) agentHomeProvider.set(id);
    showNotice("Agent installed");
  } catch (error) {
    showNotice(`Cannot install the agent: ${errorText(error)}`);
  } finally {
    rpc.closeChannel(channel.id);
    agentInstalling.set(null);
  }
}

/** Starts a task on the New Task page's agent and first message. */
export async function startAgentTask(): Promise<void> {
  const provider = agentHomeProvider();
  const text = agentHomeText().trim();
  if (!provider || !text || agentHomeStarting()) return;
  agentHomeStarting.set(true);
  try {
    const task = await rpc.invoke<AgentTask>("agent_create", {
      request: {
        projectRoot: null,
        prompt: { text, files: [], images: [] },
        provider,
        config: [],
        isolation: agentHomeIsolation(),
        base: null,
        mcpOverrides: {},
        skillOverrides: {},
        memoryOverrides: null,
      },
    });
    upsertTask(task);
    agentHomeText.set("");
    const index = tabs().findIndex((tab) => tab.kind === "agentHome");
    if (index >= 0) await closeTabAt(index);
    openAgentTab(task.id, task.title);
    void loadAgentEntries(task.id);
  } catch (error) {
    showNotice(`Cannot start the task: ${errorText(error)}`);
  } finally {
    agentHomeStarting.set(false);
  }
}

// ---------------------------------------------------------------------------
// Reading the list
// ---------------------------------------------------------------------------

export type AgentGroupStatus = "needsInput" | "failed" | "running" | "ready" | "archived";

const GROUPS: Array<{ status: AgentGroupStatus; label: string }> = [
  { status: "needsInput", label: "Needs Input" },
  { status: "failed", label: "Failed" },
  { status: "running", label: "Running" },
  { status: "ready", label: "Ready to Review" },
  { status: "archived", label: "Archived" },
];

export const isAgentBusy = (task: AgentTask): boolean =>
  task.status === "running" || task.status === "starting" || task.status === "needsInput";

/** The shared status dot colour for the list and the conversation header. */
export function agentStatusColor(task: AgentTask): string {
  if (isAgentInterrupted(task)) return T.warning;
  switch (task.status) {
    case "needsInput":
      return T.warning;
    case "failed":
    case "limited":
      return T.danger;
    case "running":
    case "starting":
      return T.accent;
    case "ready":
      return T.success;
    case "archived":
      return T.faint;
  }
}

export const isAgentInterrupted = (task: AgentTask): boolean => task.status === "ready" && !!task.interrupted;

/** What a session waits for, in the order the list shows it. */
export function agentGroup(task: AgentTask): AgentGroupStatus {
  if (task.status === "archived") return "archived";
  if (task.status === "needsInput") return "needsInput";
  if (task.status === "failed" || task.status === "limited") return "failed";
  if (task.status === "running" || task.status === "starting") return "running";
  return "ready";
}

export function agentGroupLabel(task: AgentTask): string {
  if (isAgentInterrupted(task)) return "Interrupted";
  switch (task.status) {
    case "starting":
      return "Starting";
    case "running":
      return "Running";
    case "needsInput":
      return "Needs input";
    case "ready":
      return "Ready";
    case "failed":
      return "Failed";
    case "limited":
      return "Usage limit";
    case "archived":
      return "Archived";
  }
}

function validTime(ms: number | null | undefined): number | null {
  return typeof ms === "number" && Number.isFinite(ms) && ms > 0 ? ms : null;
}

/** The session's last activity (falling back to creation for old/missing timestamps). */
export function agentTaskTime(task: AgentTask): number | null {
  return validTime(task.updatedMs) ?? validTime(task.createdMs);
}

const byUpdated = (a: AgentTask, b: AgentTask): number =>
  (agentTaskTime(b) ?? 0) - (agentTaskTime(a) ?? 0);

export type AgentGroup = { status: AgentGroupStatus; label: string; tasks: AgentTask[] };

/** The list's rows: every session by group, newest first inside a group. */
export function agentGroups(): AgentGroup[] {
  const all = Object.values(agentTasks());
  return GROUPS.map(({ status, label }) => ({
    status,
    label,
    tasks: all.filter((task) => agentGroup(task) === status).sort(byUpdated),
  })).filter((group) => group.tasks.length > 0);
}

/** The same groups narrowed by the shared session search box. */
export function filterAgentGroups(query: string): AgentGroup[] {
  const needle = query.trim().toLowerCase();
  const all = agentGroups();
  if (!needle) return all;
  return all
    .map((group) => ({
      ...group,
      tasks: group.tasks.filter(
        (task) =>
          task.title.toLowerCase().includes(needle) ||
          agentProviderName(task.provider).toLowerCase().includes(needle),
      ),
    }))
    .filter((group) => group.tasks.length > 0);
}

export type AgentTimeGroupKey = "today" | "yesterday" | "week" | "month" | "older" | "archived";
export type AgentTimeGroup = { key: AgentTimeGroupKey; label: string; tasks: AgentTask[] };

/** Collapse state is shared by the desktop and phone session lists. */
export const agentCollapsedGroups = signal<Record<string, boolean>>({ archived: true, older: true });
export function toggleAgentGroup(key: string): void {
  agentCollapsedGroups.update((state) => ({ ...state, [key]: !state[key] }));
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Local calendar day number: subtract dates (not milliseconds) so DST changes never move a session to another group. */
function localDayNumber(ms: number): number {
  const date = new Date(ms);
  return Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);
}

/** Local calendar day shown by the session list; refreshed while the list stays open past midnight. */
export const agentToday = signal(localDayNumber(Date.now()));
export function refreshAgentToday(now = Date.now()): void {
  agentToday.set(localDayNumber(now));
}

/** The session list grouped by when the session last changed, newest first. */
export function agentTimeGroups(now?: number): AgentTimeGroup[] {
  const current = now === undefined ? agentToday() : localDayNumber(now);
  const all = Object.values(agentTasks()).sort(byUpdated);
  const buckets: Record<Exclude<AgentTimeGroupKey, "archived">, AgentTask[]> = {
    today: [], yesterday: [], week: [], month: [], older: [],
  };
  for (const task of all) {
    if (task.status === "archived") continue;
    const at = agentTaskTime(task);
    if (at === null) {
      buckets.older.push(task);
      continue;
    }
    const days = current - localDayNumber(at);
    if (days <= 0) buckets.today.push(task);
    else if (days === 1) buckets.yesterday.push(task);
    else if (days <= 7) buckets.week.push(task);
    else if (days <= 30) buckets.month.push(task);
    else buckets.older.push(task);
  }
  const groups: AgentTimeGroup[] = [
    { key: "today", label: "Today", tasks: buckets.today },
    { key: "yesterday", label: "Yesterday", tasks: buckets.yesterday },
    { key: "week", label: "Previous 7 days", tasks: buckets.week },
    { key: "month", label: "Previous 30 days", tasks: buckets.month },
    { key: "older", label: "Older", tasks: buckets.older },
  ].filter((group) => group.tasks.length > 0) as AgentTimeGroup[];
  const archived = all.filter((task) => task.status === "archived");
  if (archived.length) groups.push({ key: "archived", label: "Archived", tasks: archived });
  return groups;
}

/** Time groups narrowed by the shared session search box. */
export function filterAgentTimeGroups(query: string): AgentTimeGroup[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return agentTimeGroups();
  return agentTimeGroups()
    .map((group) => ({
      ...group,
      tasks: group.tasks.filter(
        (task) =>
          task.title.toLowerCase().includes(needle) ||
          agentProviderName(task.provider).toLowerCase().includes(needle),
      ),
    }))
    .filter((group) => group.tasks.length > 0);
}

/** "now", "3m", "2h", "5d". */
export function agentAge(ms: number | null): string {
  if (!ms) return "";
  const seconds = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (seconds < 60) return "now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.round(hours / 24)}d`;
}

/** The model a session runs on, from its settings. */
export function agentModel(task: AgentTask): string | null {
  const option = task.config?.find((o) => o.category === "model");
  if (!option?.current) return task.model;
  return option.values.find((value) => value.value === option.current)?.name ?? option.current;
}

export function agentProviderName(id: string): string {
  return agentProviders().find((provider) => provider.id === id)?.name ?? id;
}

/** Sessions the Agents stripe should mark: waiting for the user, or unread. */
export function agentAttentionCount(): number {
  const unread = agentUnread();
  return Object.values(agentTasks()).filter(
    (task) =>
      task.status !== "archived" && (task.status === "needsInput" || isAgentInterrupted(task) || unread[task.id]),
  ).length;
}
