// The empty editor's start screen: agent work first, file navigation second.
// Opening a session, or starting a new task, goes through the same tabs as the
// Agents tool window; this page is only an entry point.
import { Text, View } from "nsh";
import { Button } from "./ui-button";
import { M, T, focusRing } from "./theme";
import { Icon } from "./ui";
import {
  agentError,
  agentGroupLabel,
  agentLoaded,
  agentProviderName,
  agentStatusColor,
  agentTasks,
  isAgentBusy,
} from "./agent";
import { openAgentHomeTab, openPalette, projectName } from "./workbench";
import { openAgentSession } from "./agent";
import { actionById, actionShortcutLabel } from "./actions";
import type { AgentTask } from "./types";

function recentTasks(): AgentTask[] {
  return Object.values(agentTasks())
    .filter((task) => task.status !== "archived")
    .sort((a, b) => (b.updatedMs ?? b.createdMs ?? 0) - (a.updatedMs ?? a.createdMs ?? 0))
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

function RecentRow(props: { task: AgentTask }) {
  const task = () => props.task;
  return (
    <Button
      onPress={() => openAgentSession(task().id)}
      style={{
        minHeight: 44,
        flexDirection: "row",
        alignItems: "center",
        gap: 9,
        paddingHorizontal: 10,
        paddingVertical: 6,
        borderRadius: M.controlRadius,
        borderWidth: 1,
        borderColor: T.border,
        backgroundColor: T.elev,
        cursor: "pointer",
      }}
      hoverStyle={{ backgroundColor: T.hover, borderColor: T.borderStrong }}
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
          opacity: isAgentBusy(task()) ? 1 : 0.7,
        }}
      />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={{ color: T.fgStrong, fontSize: M.ui, fontFamily: T.ui, numberOfLines: 1 }}>
          {task().title || "Agent session"}
        </Text>
        <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
          {agentProviderName(task().provider)} · {agentGroupLabel(task())}
          {task().branch ? ` · ${task().branch}` : ""}
        </Text>
      </View>
      <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.mono }}>{when(task().updatedMs ?? task().createdMs)}</Text>
      <Icon name="chevron-right" size={12} opacity={0.45} />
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
    <View style={{ flex: 1, minHeight: 0, flexDirection: "column", alignItems: "center", padding: 24 }}>
      <View style={{ flex: 0.8 }} />
      <View style={{ width: "100%", maxWidth: 690, gap: 18 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <View
            style={{
              width: 38,
              height: 38,
              borderRadius: 10,
              alignItems: "center",
              justifyContent: "center",
              borderWidth: 1,
              borderColor: T.borderStrong,
              backgroundColor: T.elev,
            }}
          >
            <Icon name="tw-agents" size={21} />
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
            <Text style={{ color: T.fgStrong, fontSize: 22, fontWeight: "600", fontFamily: T.ui }}>
              Start with an agent
            </Text>
            <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui, numberOfLines: 2 }}>
              Describe the change in {projectName()}; the agent works here and reports back as a session.
            </Text>
          </View>
        </View>

        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <Button
            onPress={openAgentHomeTab}
            style={{
              height: 31,
              flexDirection: "row",
              alignItems: "center",
              gap: 7,
              paddingHorizontal: 13,
              borderRadius: M.controlRadius,
              backgroundColor: T.accent,
              cursor: "pointer",
            }}
            hoverStyle={{ filter: "brightness(1.08)" }}
            focusVisibleStyle={focusRing}
            accessibilityLabel="New agent task"
          >
            <Icon name="add" size={15} />
            <Text style={{ color: T.onAccent, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>
              New Agent Task
            </Text>
          </Button>
          <Button
            onPress={() => openPalette("files")}
            style={{
              height: 31,
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingHorizontal: 11,
              borderRadius: M.controlRadius,
              borderWidth: 1,
              borderColor: T.borderStrong,
              cursor: "pointer",
            }}
            hoverStyle={{ backgroundColor: T.hover }}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Go to file"
          >
            <Icon name="file-text" size={14} />
            <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Go to File</Text>
          </Button>
          <Button
            onPress={() => openPalette("everywhere")}
            style={{
              height: 31,
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingHorizontal: 11,
              borderRadius: M.controlRadius,
              borderWidth: 1,
              borderColor: T.borderStrong,
              cursor: "pointer",
            }}
            hoverStyle={{ backgroundColor: T.hover }}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Search everywhere"
          >
            <Icon name="tw-find" size={14} />
            <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Search Everywhere</Text>
          </Button>
        </View>

        <View style={{ gap: 6 }}>
          <Text style={{ color: T.subtle, fontSize: M.tiny, fontWeight: "700", fontFamily: T.ui }}>
            RECENT AGENT SESSIONS
          </Text>
          <If when={agentError()}>
            <Text style={{ color: T.danger, fontSize: M.tiny, fontFamily: T.ui }}>{agentError()}</Text>
          </If>
          <If when={!agentLoaded()}>
            <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Loading sessions…</Text>
          </If>
          <If when={agentLoaded() && tasks().length === 0}>
            <View
              style={{
                padding: 12,
                borderRadius: M.controlRadius,
                borderWidth: 1,
                borderColor: T.border,
                gap: 3,
              }}
            >
              <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>No agent sessions yet.</Text>
              <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>
                Start a task; it joins this list and stays available as a tab.
              </Text>
            </View>
          </If>
          <View style={{ gap: 3 }}>
            <Each of={tasks()} key={(task) => task.id}>
              {(task) => <RecentRow task={task()} />}
            </Each>
          </View>
        </View>

        <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>
          {`Go to File ${shortcut("nav.goToFile")} · Recent Files ${shortcut("nav.recent")} · Search Everywhere ${shortcut("nav.searchEverywhere")}`}
        </Text>
      </View>
      <View style={{ flex: 1 }} />
    </View>
  );
}
