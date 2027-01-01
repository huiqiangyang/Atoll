// The empty editor's start screen: agent work first, file navigation second.
// Opening a session, or starting a new task, goes through the same tabs as the
// Agents tool window; this page is only an entry point.
import { Text, View } from "nsh";
import { Button } from "./ui-button";
import { M, T, focusRing, fs } from "./theme";
import { Icon } from "./ui";
import {
  agentError,
  agentGroupLabel,
  agentLoaded,
  agentModel,
  agentProviderName,
  agentStatusColor,
  agentTaskTime,
  agentTasks,
  isAgentBusy,
  openAgentSession,
} from "./agent";
import { openAgentHomeTab, openPalette, projectName } from "./workbench";
import { actionById, actionShortcutLabel } from "./actions";
import type { AgentTask } from "./types";

function recentTasks(): AgentTask[] {
  return Object.values(agentTasks())
    .filter((task) => task.status !== "archived")
    .sort((a, b) => (agentTaskTime(b) ?? 0) - (agentTaskTime(a) ?? 0))
    .slice(0, 5);
}

function when(ms: number | null): string {
  if (!ms) return "";
  const seconds = Math.max(0, Math.round((Date.now() - ms) / 1000));
  if (seconds < 60) return "now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  return `${Math.floor(seconds / 86400)}d`;
}

function ShortcutTag(props: { label: string }) {
  return (
    <If when={!!props.label}>
      <Text
        style={{
          color: T.subtle,
          fontSize: fs(10),
          fontFamily: T.mono,
          numberOfLines: 1,
        }}
      >
        {props.label}
      </Text>
    </If>
  );
}

function RecentRow(props: { task: AgentTask; divider?: boolean }) {
  const task = () => props.task;
  const meta = () => {
    const parts = [agentProviderName(task().provider)];
    const model = agentModel(task());
    if (model) parts.push(model);
    parts.push(agentGroupLabel(task()));
    if (task().branch) parts.push(task().branch!);
    return parts.join(" · ");
  };
  return (
    <Button
      onPress={() => openAgentSession(task().id)}
      style={{
        minHeight: 48,
        flexDirection: "row",
        alignItems: "center",
        gap: 11,
        paddingHorizontal: 13,
        paddingVertical: 8,
        borderTopWidth: props.divider ? 1 : 0,
        borderTopColor: T.border,
        cursor: "pointer",
      }}
      hoverStyle={{ backgroundColor: T.hover }}
      focusVisibleStyle={focusRing}
      accessibilityLabel={`Open agent session ${task().title}`}
    >
      <View
        style={{
          width: 7,
          height: 7,
          borderRadius: 4,
          flexShrink: 0,
          backgroundColor: agentStatusColor(task()),
          opacity: isAgentBusy(task()) ? 1 : 0.85,
        }}
      />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={{ color: T.fgStrong, fontSize: M.ui, fontWeight: "500", fontFamily: T.ui, numberOfLines: 1 }}>
          {task().title || "Agent session"}
        </Text>
        <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
          {meta()}
        </Text>
      </View>
      <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.mono, flexShrink: 0 }}>
        {when(agentTaskTime(task()))}
      </Text>
    </Button>
  );
}

export function AgentWelcome() {
  const tasks = () => recentTasks();
  const shortcut = (id: string): string => {
    const action = actionById(id);
    return action ? actionShortcutLabel(action) : "";
  };
  return (
    <View style={{ flex: 1, minHeight: 0, flexDirection: "column", alignItems: "center", padding: 28 }}>
      <View style={{ flex: 0.75 }} />
      <View style={{ width: "100%", maxWidth: 660, gap: 22 }}>
        <View style={{ gap: 6 }}>
          <Text style={{ color: T.fgStrong, fontSize: fs(24), fontWeight: "600", fontFamily: T.ui }}>
            Start with an agent
          </Text>
          <Text style={{ color: T.muted, fontSize: M.ui, lineHeight: fs(20), fontFamily: T.ui }}>
            Describe a change in {projectName()}; the agent edits here and keeps its progress in a tab.
          </Text>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <Button
            onPress={openAgentHomeTab}
            style={{
              height: 34,
              flexDirection: "row",
              alignItems: "center",
              gap: 7,
              paddingHorizontal: 14,
              borderRadius: M.widgetRadius,
              backgroundColor: T.accent,
              cursor: "pointer",
            }}
            hoverStyle={{ filter: "brightness(1.08)" }}
            focusVisibleStyle={focusRing}
            accessibilityLabel="New agent task"
          >
            <Icon name="add" size={14} onAccent />
            <Text style={{ color: T.onAccent, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>
              New Agent Task
            </Text>
          </Button>
          <Button
            onPress={() => openPalette("files")}
            style={{
              height: 34,
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              paddingHorizontal: 12,
              borderRadius: M.widgetRadius,
              borderWidth: 1,
              borderColor: T.borderStrong,
              backgroundColor: T.elev,
              cursor: "pointer",
            }}
            hoverStyle={{ backgroundColor: T.hover }}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Go to file"
          >
            <Icon name="file-text" size={14} opacity={0.8} />
            <Text style={{ color: T.fg, fontSize: M.small, fontFamily: T.ui }}>Go to File</Text>
            <ShortcutTag label={shortcut("nav.goToFile")} />
          </Button>
          <Button
            onPress={() => openPalette("everywhere")}
            style={{
              height: 34,
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              paddingHorizontal: 12,
              borderRadius: M.widgetRadius,
              borderWidth: 1,
              borderColor: T.borderStrong,
              backgroundColor: T.elev,
              cursor: "pointer",
            }}
            hoverStyle={{ backgroundColor: T.hover }}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Search everywhere"
          >
            <Icon name="tw-find" size={14} opacity={0.8} />
            <Text style={{ color: T.fg, fontSize: M.small, fontFamily: T.ui }}>Search Everywhere</Text>
            <ShortcutTag label={shortcut("nav.searchEverywhere")} />
          </Button>
        </View>

        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={{ color: T.muted, fontSize: M.small, fontWeight: "500", fontFamily: T.ui }}>
              Recent sessions
            </Text>
            <If when={!!shortcut("nav.recent")}>
              <Button
                onPress={() => openPalette("recent")}
                style={{
                  height: 22,
                  paddingHorizontal: 6,
                  borderRadius: M.controlRadius,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  cursor: "pointer",
                }}
                hoverStyle={{ backgroundColor: T.hover }}
                focusVisibleStyle={focusRing}
                accessibilityLabel="Open recent files"
              >
                <Text style={{ color: T.subtle, fontSize: M.tiny, fontFamily: T.ui }}>Recent files</Text>
                <ShortcutTag label={shortcut("nav.recent")} />
              </Button>
            </If>
          </View>
          <If when={agentError()}>
            <Text style={{ color: T.danger, fontSize: M.tiny, fontFamily: T.ui }}>{agentError()}</Text>
          </If>
          <If when={!agentLoaded()}>
            <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Loading sessions…</Text>
          </If>
          <If when={agentLoaded() && tasks().length === 0}>
            <View
              style={{
                padding: 14,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: T.border,
                backgroundColor: T.elev,
                gap: 4,
              }}
            >
              <Text style={{ color: T.fg, fontSize: M.small, fontWeight: "500", fontFamily: T.ui }}>
                No agent sessions yet
              </Text>
              <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.ui }}>
                Start a task above; it joins this list and stays open as a tab.
              </Text>
            </View>
          </If>
          <If when={tasks().length > 0}>
            <View
              style={{
                borderRadius: 10,
                borderWidth: 1,
                borderColor: T.border,
                backgroundColor: T.elev,
                overflow: "hidden",
              }}
            >
              <Each of={tasks().map((task, index) => ({ task, index }))} key={(item) => item.task.id}>
                {(item) => <RecentRow task={item().task} divider={item().index > 0} />}
              </Each>
            </View>
          </If>
        </View>
      </View>
      <View style={{ flex: 1 }} />
    </View>
  );
}
