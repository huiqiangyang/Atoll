import { Text, View, effect, signal } from "nsh";
import { M, T } from "./theme";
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
                <Text style={{ color: T.faint, fontSize: 10, fontFamily: T.mono }}>{percent(current())}</Text>
              </If>
            </View>
            <View style={{ height: 2, borderRadius: 1, backgroundColor: T.border, overflow: "hidden" }}>
              <View
                style={{
                  width:
                    current().status === "done"
                      ? "100%"
                      : current().fraction != null
                        ? `${Math.round((current().fraction ?? 0) * 100)}%`
                        : "30%",
                  marginLeft:
                    current().status === "running" && current().fraction == null
                      ? `${(indeterminateTick() * 7) % 70}%`
                      : 0,
                  height: 2,
                  backgroundColor: color(current()),
                }}
              />
            </View>
            <If when={current().status === "running" && current().detail}>
              <Text style={{ color: T.faint, fontSize: 9, fontFamily: T.ui, numberOfLines: 1 }}>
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
              style={{ width: 20, height: 20 }}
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

