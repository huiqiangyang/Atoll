import { test, expect } from "nsh/test";
import { agentTasks, agentTimeGroups } from "./agent";
import type { AgentTask } from "./types";

const day = (month: number, date: number, hour = 12) => new Date(2026, month - 1, date, hour).getTime();

function task(id: string, title: string, updatedMs: number | null, createdMs: number | null = updatedMs, status: AgentTask["status"] = "ready"): AgentTask {
  return {
    id,
    title,
    provider: "claude",
    model: "sonnet",
    status,
    isolation: "local",
    cwd: "/work",
    branch: null,
    base: null,
    error: null,
    createdMs,
    updatedMs,
    config: [],
    usage: null,
  } as AgentTask;
}

test("agent sessions group by local calendar day, not fixed 24-hour offsets", () => {
  const now = day(12, 26);
  const tasks = [
    task("today", "Today", day(12, 26, 8)),
    task("future", "Future", day(12, 27, 8)),
    task("yesterday", "Yesterday", day(12, 25, 23)),
    task("two", "Two days", day(12, 24, 0)),
    task("seven", "Seven days", day(12, 19, 23)),
    task("eight", "Eight days", day(12, 18, 23)),
    task("thirty", "Thirty days", day(11, 26, 0)),
    task("older", "Older", day(11, 25, 23)),
    task("fallback", "Fallback created time", 0, day(12, 26, 9)),
    task("missing", "Missing time", null, null),
    task("archived", "Archived", day(12, 26, 9), day(12, 26, 9), "archived"),
  ];
  agentTasks.set(Object.fromEntries(tasks.map((t) => [t.id, t])));

  const groups = agentTimeGroups(now);
  expect(groups.map((g) => g.key)).toEqual(["today", "yesterday", "week", "month", "older", "archived"]);
  expect(groups.map((g) => [g.key, g.tasks.map((t) => t.title)])).toEqual([
    ["today", ["Future", "Fallback created time", "Today"]],
    ["yesterday", ["Yesterday"]],
    ["week", ["Two days", "Seven days"]],
    ["month", ["Eight days", "Thirty days"]],
    ["older", ["Older", "Missing time"]],
    ["archived", ["Archived"]],
  ]);
});
