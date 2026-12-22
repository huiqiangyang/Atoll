import { Text, View, effect, signal } from "nsh";
import { Progress } from "nsh/base";
import { M, T, fs } from "./theme";
import { IconButton } from "./ui";
import { cancelProgress, progressTasks, type ProgressTask } from "./progress";

function color(task: ProgressTask): string {
  if (task.status === "failed") return T.danger;
  if (task.status === "done") return T.success;
  return T.accent;
}

function percent(task: ProgressTask): string {
  if (task.status === "done") return "100%";
  return task.fraction != null ? `${Math.round(task.fraction * 100)}%` : "";
}

const indeterminateTick = signal(0);

export function ProgressIndicator() {
  effect(() => {
    const running = progressTasks().some((task) => task.status === "running" && task.fraction == null);
    if (!running) return;
    const timer = setInterval(() => indeterminateTick.set(indeterminateTick() + 1), 70);
    return () => clearInterval(timer);
  });
  const tasks = () => progressTasks();
  const task = () =>
    [...tasks()].reverse().find((candidate) => candidate.status === "running") ??
    tasks()[tasks().length - 1];
  return (
    <If when={task()}>
      {(current) => (
        <View
          testID="progress-indicator"
          style={{
            width: 235,
            height: 24,
            flexDirection: "row",
            alignItems: "center",
            gap: 7,
            paddingLeft: 6,
            paddingRight: 2,
            borderLeftWidth: 1,
            borderLeftColor: T.border,
          }}
        >
          <View style={{ width: 155, minWidth: 0, gap: 2 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
              <Text
                style={{
                  flex: 1,
                  minWidth: 0,
                  color: current().status === "failed" ? T.danger : T.fg,
                  fontSize: M.tiny,
                  fontFamily: T.ui,
                  numberOfLines: 1,
                }}
              >
                {current().status === "running" ? current().title : current().detail || current().title}
              </Text>
              <If when={percent(current())}>
                <Text style={{ color: T.faint, fontSize: fs(10), fontFamily: T.mono }}>{percent(current())}</Text>
              </If>
            </View>
            {(() => {
              const indeterminate = current().status === "running" && current().fraction == null;
              const value =
                current().status === "done"
                  ? 100
                  : current().fraction != null
                    ? Math.round((current().fraction ?? 0) * 100)
                    : current().status === "failed"
                      ? 30
                      : 0;
              return (
                <Progress
                  value={value}
                  indeterminate={indeterminate}
                  accessibilityLabel={current().title}
                  trackStyle={{ height: 2, borderRadius: 1, backgroundColor: T.border, overflow: "hidden" }}
                  indicatorStyle={
                    indeterminate
                      ? {
                          height: 2,
                          borderRadius: 1,
                          backgroundColor: color(current()),
                          width: "30%",
                          marginLeft: `${(indeterminateTick() * 7) % 70}%`,
                        }
                      : { height: 2, borderRadius: 1, backgroundColor: color(current()) }
                  }
                />
              );
            })()}
            <If when={current().status === "running" && current().detail}>
              <Text style={{ color: T.faint, fontSize: fs(9), fontFamily: T.ui, numberOfLines: 1 }}>
                {current().detail}
              </Text>
            </If>
          </View>
          <If when={tasks().length > 1}>
            <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>+{tasks().length - 1}</Text>
          </If>
          <If when={current().cancellable && current().status === "running"}>
            <IconButton
              icon="close"
              label="Cancel task"
              size={11}
              style={{ width: 22, height: 22 }}
              onPress={() => {
                const latest = [...progressTasks()].reverse().find((candidate) => candidate.status === "running");
                if (latest) cancelProgress(latest.id);
              }}
            />
          </If>
        </View>
      )}
    </If>
  );
}

