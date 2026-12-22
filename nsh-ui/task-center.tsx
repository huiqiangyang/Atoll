// Task Center: the persistent counterpart to the status bar's progress area.
// Running, finished and failed work stays here with its detail and log; the
// short status-bar fade never removes the history entry.
import { Overlay, Scroll, Text, View, signal, windowSize } from "nsh";
import { Progress } from "nsh/base";
import { Button } from "./ui-button";
import { Icon, IconButton } from "./ui";
import { M, T, disabled, focusRing, fs } from "./theme";
import {
  cancelProgress,
  clearTaskHistory,
  taskHistory,
  type ProgressTask,
} from "./progress";

export const taskCenterOpen = signal(false);
const expandedTask = signal<number | null>(null);

export function openTaskCenter(): void {
  taskCenterOpen.set(true);
}

export function closeTaskCenter(): void {
  taskCenterOpen.set(false);
  expandedTask.set(null);
}

export function toggleTaskCenter(): void {
  if (taskCenterOpen()) closeTaskCenter();
  else openTaskCenter();
}

function runningCount(): number {
  return taskHistory().filter((task) => task.status === "running").length;
}

function statusColor(task: ProgressTask): string {
  if (task.status === "failed") return T.danger;
  if (task.status === "done") return T.success;
  return T.accent;
}

function statusText(task: ProgressTask): string {
  if (task.status === "failed") return "Failed";
  if (task.status === "done") return "Done";
  if (task.fraction != null) return `${Math.round(task.fraction * 100)}%`;
  return "Running";
}

function taskDetail(task: ProgressTask): string {
  if (!task.detail) return "";
  if (task.detail === task.title && task.status === "running") return "";
  return task.detail;
}

function TaskRow(props: { task: ProgressTask }) {
  const task = () => props.task;
  const expanded = () => expandedTask() === task().id;
  const detail = () => taskDetail(task());
  return (
    <View
      testID={`task-row-${task().id}`}
      style={{ paddingVertical: 8, paddingHorizontal: 12, gap: 5, borderBottomWidth: 1, borderBottomColor: T.border }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
        <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: statusColor(task()), flexShrink: 0 }} />
        <Text style={{ flex: 1, minWidth: 0, color: T.fg, fontSize: M.small, fontFamily: T.ui, numberOfLines: 1 }}>
          {task().title}
        </Text>
        <Text style={{ color: statusColor(task()), fontSize: M.tiny, fontFamily: T.mono, flexShrink: 0 }}>
          {statusText(task())}
        </Text>
        <If when={task().status === "running" && task().cancellable}>
          <Button
            onPress={() => cancelProgress(task().id)}
            style={{ height: 22, paddingHorizontal: 7, borderRadius: M.controlRadius, cursor: "pointer" }}
            hoverStyle={{ backgroundColor: T.hover }}
            focusVisibleStyle={focusRing}
            accessibilityLabel={`Cancel ${task().title}`}
          >
            <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.ui }}>Cancel</Text>
          </Button>
        </If>
      </View>
      <If when={!!detail()}>
        <Text style={{ color: T.muted, fontSize: M.tiny, lineHeight: fs(15), fontFamily: T.ui, numberOfLines: 2 }}>
          {detail()}
        </Text>
      </If>
      <If when={task().status === "running"}>
        <Progress
          value={Math.round((task().fraction ?? 0) * 100)}
          indeterminate={task().fraction == null}
          accessibilityLabel={task().title}
          trackStyle={{ height: 2, borderRadius: 1, backgroundColor: T.border, overflow: "hidden" }}
          indicatorStyle={{
            height: 2,
            borderRadius: 1,
            backgroundColor: statusColor(task()),
            ...(task().fraction == null ? { width: "30%" } : {}),
          }}
        />
      </If>
      <If when={task().log.length > 0}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Text style={{ flex: 1, color: T.faint, fontSize: fs(10), fontFamily: T.ui, numberOfLines: 1 }}>
            {task().log.length} log line{task().log.length === 1 ? "" : "s"}
          </Text>
          <Button
            onPress={() => expandedTask.set(expanded() ? null : task().id)}
            style={{ height: 22, paddingHorizontal: 6, borderRadius: 3, cursor: "pointer" }}
            hoverStyle={{ backgroundColor: T.hover }}
            focusVisibleStyle={focusRing}
            accessibilityLabel={expanded() ? "Hide task log" : "Show task log"}
          >
            <Text style={{ color: T.link, fontSize: M.tiny, fontFamily: T.ui }}>
              {expanded() ? "Hide log" : "Log"}
            </Text>
          </Button>
        </View>
      </If>
      <If when={expanded() && task().log.length > 0}>
        <View
          testID={`task-log-${task().id}`}
          style={{
            maxHeight: 150,
            padding: 6,
            borderRadius: 4,
            borderWidth: 1,
            borderColor: T.border,
            backgroundColor: T.island,
            overflow: "hidden",
          }}
        >
          <Scroll style={{ maxHeight: 138 }} scrollbar={true}>
            <Text style={{ color: T.faint, fontSize: fs(10), lineHeight: fs(14), fontFamily: T.mono }}>
              {task().log.join("\n")}
            </Text>
          </Scroll>
        </View>
      </If>
    </View>
  );
}

export function TaskCenter() {
  const tasks = () => [...taskHistory()].reverse();
  const settled = () => taskHistory().filter((task) => task.status !== "running").length;
  const width = () => Math.min(460, Math.max(280, windowSize().width - 24));
  const height = () => Math.min(430, Math.max(240, windowSize().height - M.titlebar - M.statusbar - 24));
  return (
    <If when={taskCenterOpen()}>
      <Overlay
        style={{
          right: 12,
          bottom: M.statusbar + 8,
          width: width(),
          height: height(),
          borderRadius: M.islandRadius,
          borderWidth: 1,
          borderColor: T.borderStrong,
          backgroundColor: T.island,
          overflow: "hidden",
          boxShadow: T.shadowDialog,
        }}
        onCancel={closeTaskCenter}
      >
        <View testID="task-center" role="region" accessibilityLabel="Task Center" style={{ flex: 1, minHeight: 0 }}>
          <View
            style={{
              height: 40,
              flexShrink: 0,
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              paddingHorizontal: 12,
              borderBottomWidth: 1,
              borderBottomColor: T.border,
              backgroundColor: T.elev,
            }}
          >
            <Icon name="history" size={14} opacity={0.75} />
            <Text style={{ flex: 1, color: T.fgStrong, fontSize: M.ui, fontWeight: "600", fontFamily: T.ui }}>
              Task Center
            </Text>
            <If when={runningCount() > 0}>
              <Text style={{ color: T.accent, fontSize: M.tiny, fontFamily: T.ui }}>
                {runningCount()} running
              </Text>
            </If>
            <Button
              onPress={clearTaskHistory}
              disabled={settled() === 0}
              style={{ height: 22, paddingHorizontal: 7, borderRadius: M.controlRadius, cursor: "pointer" }}
              hoverStyle={{ backgroundColor: T.hover }}
              disabledStyle={disabled}
              focusVisibleStyle={focusRing}
              accessibilityLabel="Clear finished tasks"
            >
              <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.ui }}>Clear</Text>
            </Button>
            <IconButton icon="window-minimize" label="Minimize Task Center" size={12} style={{ width: 22, height: 22 }} onPress={closeTaskCenter} />
          </View>
          <Scroll style={{ flex: 1, minHeight: 0 }} scrollbar={true}>
            <If when={tasks().length === 0}>
              <View style={{ padding: 22, alignItems: "center", gap: 5 }}>
                <Icon name="history" size={22} opacity={0.45} />
                <Text style={{ color: T.fgStrong, fontSize: M.small, fontFamily: T.ui }}>No tasks yet</Text>
                <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui, textAlign: "center" }}>
                  Saves, Git operations, installs and other long-running work appear here.
                </Text>
              </View>
            </If>
            <Each of={tasks()} key={(task: ProgressTask) => task.id}>
              {(task) => <TaskRow task={task()} />}
            </Each>
          </Scroll>
        </View>
      </Overlay>
    </If>
  );
}

/** Status-bar entry: running count, and a way back into the history. */
export function TaskCenterButton() {
  return (
    <Button
      onPress={toggleTaskCenter}
      selected={taskCenterOpen()}
      style={{
        height: 22,
        minWidth: 24,
        paddingHorizontal: 5,
        borderRadius: M.controlRadius,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 3,
        cursor: "pointer",
      }}
      selectedStyle={{ backgroundColor: T.selected }}
      hoverStyle={{ backgroundColor: T.hover }}
      focusVisibleStyle={focusRing}
      accessibilityLabel={
        runningCount() > 0 ? `Task Center, ${runningCount()} running` : "Task Center"
      }
    >
      <Icon name="history" size={13} opacity={0.8} />
      <If when={runningCount() > 0}>
        <Text style={{ color: T.accent, fontSize: fs(10), fontFamily: T.mono }}>{runningCount()}</Text>
      </If>
    </Button>
  );
}
