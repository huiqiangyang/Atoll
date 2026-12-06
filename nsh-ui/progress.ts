// Foreground work the status bar reports, like IDEA's progress area: server
// calls, installs, Git operations and refactorings. A finished task stays
// briefly in the status bar as a result ("Pushed", "Formatted 3 lines"), then
// leaves it for the Task Center's persistent history.
import { signal } from "nsh";

export type ProgressStatus = "running" | "done" | "failed";

export type ProgressTask = {
  id: number;
  title: string;
  detail: string;
  fraction: number | null;
  status: ProgressStatus;
  cancellable: boolean;
  /** Streamed install/task lines, kept for the Task Center's log view. */
  log: string[];
  startedAt: number;
  endedAt: number | null;
};

export type ProgressHandle = {
  readonly id: number;
  set(fraction: number | null, detail?: string): void;
  detail(text: string): void;
  log(text: string): void;
  finish(message?: string): void;
  fail(message: string): void;
  cancel(): void;
  remove(): void;
};

export type ProgressOptions = {
  detail?: string;
  fraction?: number | null;
  cancel?: () => void;
};

/** The status bar's visible tasks: running work plus results during their short fade. */
export const progressTasks = signal<ProgressTask[]>([]);
/** Recent tasks, newest last: running, finished and failed work stays here until cleared. */
export const taskHistory = signal<ProgressTask[]>([]);
const MAX_HISTORY = 100;
const MAX_LOG_LINES = 200;
let nextId = 1;
const dismissTimers = new Map<number, number>();
const cancels = new Map<number, () => void>();

function appendLog(log: string[], text: string): string[] {
  if (!text) return log;
  return [...log, ...text.split(/\r?\n/)].slice(-MAX_LOG_LINES);
}

function trimHistory(tasks: ProgressTask[]): ProgressTask[] {
  if (tasks.length <= MAX_HISTORY) return tasks;
  const running = tasks.filter((task) => task.status === "running");
  const settled = tasks.filter((task) => task.status !== "running");
  const keep = Math.max(0, MAX_HISTORY - running.length);
  return [...settled.slice(-keep), ...running].sort((a, b) => a.id - b.id);
}

function patch(id: number, update: (task: ProgressTask) => ProgressTask): void {
  if (taskHistory().some((task) => task.id === id)) {
    taskHistory.set(trimHistory(taskHistory().map((task) => (task.id === id ? update(task) : task))));
  }
  if (progressTasks().some((task) => task.id === id)) {
    progressTasks.set(progressTasks().map((task) => (task.id === id ? update(task) : task)));
  }
}

function clearDismissTimer(id: number): void {
  const timer = dismissTimers.get(id);
  if (timer !== undefined) {
    clearTimeout(timer);
    dismissTimers.delete(id);
  }
}

/** Takes a task out of the status bar, keeping its history entry. */
function removeActive(id: number): void {
  clearDismissTimer(id);
  progressTasks.set(progressTasks().filter((task) => task.id !== id));
}

/** Takes a task out of both the status bar and the history. */
function removeEverywhere(id: number): void {
  cancels.delete(id);
  clearDismissTimer(id);
  progressTasks.set(progressTasks().filter((task) => task.id !== id));
  taskHistory.set(taskHistory().filter((task) => task.id !== id));
}

function dismissLater(id: number, delay: number): void {
  clearDismissTimer(id);
  dismissTimers.set(
    id,
    setTimeout(() => {
      dismissTimers.delete(id);
      removeActive(id);
    }, delay),
  );
}

/** Drops finished and failed tasks; running work stays visible and keeps running. */
export function clearTaskHistory(): void {
  const running = new Set(taskHistory().filter((task) => task.status === "running").map((task) => task.id));
  for (const task of taskHistory()) {
    if (task.status !== "running") {
      clearDismissTimer(task.id);
      cancels.delete(task.id);
    }
  }
  progressTasks.set(progressTasks().filter((task) => running.has(task.id) || task.status === "running"));
  taskHistory.set(taskHistory().filter((task) => task.status === "running"));
}

export function startProgress(title: string, options: ProgressOptions = {}): ProgressHandle {
  const id = nextId++;
  const task: ProgressTask = {
    id,
    title,
    detail: options.detail ?? "",
    fraction: options.fraction ?? null,
    status: "running",
    cancellable: !!options.cancel,
    log: [],
    startedAt: Date.now(),
    endedAt: null,
  };
  progressTasks.set([...progressTasks(), task]);
  taskHistory.set(trimHistory([...taskHistory(), task]));
  if (options.cancel) cancels.set(id, options.cancel);
  let settled = false;
  return {
    id,
    set(fraction, detail) {
      if (settled) return;
      patch(id, (current) => ({ ...current, fraction, detail: detail ?? current.detail }));
    },
    detail(text) {
      if (settled) return;
      patch(id, (current) => ({ ...current, detail: text }));
    },
    log(text) {
      if (settled) return;
      patch(id, (current) => ({ ...current, log: appendLog(current.log, text) }));
    },
    finish(message) {
      if (settled) return;
      settled = true;
      patch(id, (current) => ({
        ...current,
        status: "done",
        fraction: 1,
        detail: message ?? current.detail,
        cancellable: false,
        endedAt: Date.now(),
        log: message ? appendLog(current.log, message) : current.log,
      }));
      dismissLater(id, 900);
    },
    fail(message) {
      if (settled) return;
      settled = true;
      patch(id, (current) => ({
        ...current,
        status: "failed",
        fraction: null,
        detail: message,
        cancellable: false,
        endedAt: Date.now(),
        log: appendLog(current.log, message),
      }));
      dismissLater(id, 4000);
    },
    cancel() {
      if (settled) return;
      const cancel = cancels.get(id);
      if (!cancel) {
        this.fail("Cancelled");
        return;
      }
      patch(id, (current) => ({ ...current, detail: "Cancelling…", cancellable: false }));
      cancels.delete(id);
      cancel();
    },
    remove() {
      removeEverywhere(id);
    },
  };
}

export function cancelProgress(id: number): void {
  const task = taskHistory().find((candidate) => candidate.id === id);
  if (!task) return;
  const cancel = cancels.get(id);
  if (!cancel) {
    removeEverywhere(id);
    return;
  }
  patch(id, (current) => ({ ...current, detail: "Cancelling…", cancellable: false }));
  cancels.delete(id);
  cancel();
}

/** Run `task` with a progress entry; finish or fail it automatically. */
export async function withProgress<T>(
  title: string,
  task: (progress: ProgressHandle) => Promise<T>,
  options: ProgressOptions = {},
): Promise<T> {
  const progress = startProgress(title, options);
  try {
    const result = await task(progress);
    progress.finish();
    return result;
  } catch (error) {
    progress.fail(error instanceof Error ? error.message : String(error));
    throw error;
  }
}
