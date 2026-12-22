// A phone-first shell. Desktop keeps its three-island workbench; below 760 px
// the same state modules drive one screen at a time: Files, Git, Agents, with
// file/diff/commit/conversation screens pushed over them.
import { Text, View, effect, platform, safeArea } from "nsh";
import { Menu } from "nsh/base";
import { BackHandler, Haptics } from "nsh/mobile";
import { Button } from "./ui-button";
import { Icon, IconButton } from "./ui";
import { M, T, focusRing, fs } from "./theme";
import { EditorView } from "./editor";
import { GitHistoryPanel } from "./panels/GitHistoryPanel";
import { AgentConversation, AgentHome } from "./agent-view";
import { MOBILE, MobileTopBar } from "./mobile-ui";
import { MobileFiles } from "./mobile-files";
import { MobileGitChanges } from "./mobile-git";
import { MobileAgents } from "./mobile-agents";
import { MobileSettings } from "./mobile-settings";
import { MenuItem } from "./ui-menu-item";
import { DiffView } from "./diff-view";
import { CommitWorkspace } from "./commit-workspace";
import { CommitOptionsDialog, DiscardDialog } from "./panels/CommitPanel";
import { MergeDialog } from "./merge-view";
import { activeTab, cursor, languageLabel, refreshVcs, relativePath } from "./workbench";
import { agentAttentionCount } from "./agent";
import { openBlame, showFileHistory } from "./git";
import { closeDiffState, diffView } from "./diff-state";
import { diffMode } from "./diff";
import { closeCommitView, commitViewOpen } from "./commit-view-state";
import {
  MOBILE_TABS,
  mobileActiveFileChange,
  mobileActiveTask,
  mobileActiveTaskId,
  mobileChangeCount,
  mobileBranchLabel,
  mobileGitPane,
  mobileSessionCount,
  mobileTab,
  mobileView,
  newMobileAgentTask,
  openMobileFile,
  openMobilePath,
  openMobileSession,
  showMobileGitHistory,
  showMobileRoot,
  syncMobileRoute,
} from "./mobile-model";

function TabBar() {
  const tabs = MOBILE_TABS;
  const inset = () => safeArea();
  return (
    <View
      style={{
        flexShrink: 0,
        flexDirection: "row",
        borderTopWidth: 1,
        borderTopColor: T.border,
        backgroundColor: T.elev,
        paddingBottom: inset().bottom,
      }}
    >
      <Each of={tabs} key={(tab) => tab.id}>
        {(tab) => {
          const active = () => mobileTab() === tab().id;
          const badge = () => (tab().id === "git" ? mobileChangeCount() : tab().id === "agents" ? agentAttentionCount() : 0);
          return (
            <Button
              onPress={() => {
                Haptics.selection();
                showMobileRoot(tab().id);
              }}
              style={{
                flex: 1,
                height: 52,
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 3,
                position: "relative",
                cursor: "pointer",
              }}
              hoverStyle={{ backgroundColor: T.hover }}
              focusVisibleStyle={focusRing}
              accessibilityLabel={tab().label}
            >
              <View
                testID="mobile-tab-indicator"
                style={{
                  position: "absolute",
                  top: 0,
                  left: "50%",
                  marginLeft: -15,
                  width: 30,
                  height: 2,
                  borderRadius: 1,
                  backgroundColor: T.accent,
                  opacity: active() ? 1 : 0,
                }}
              />
              <View style={{ position: "relative" }}>
                <Icon name={tab().icon} size={21} opacity={active() ? 1 : 0.65} />
                <If when={badge() > 0}>
                  <View
                    style={{
                      position: "absolute",
                      top: -4,
                      right: -8,
                      minWidth: 15,
                      height: 15,
                      paddingHorizontal: 3,
                      borderRadius: 8,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: T.accent,
                    }}
                  >
                    <Text style={{ color: T.onAccent, fontSize: fs(9), fontWeight: "700", fontFamily: T.ui, numberOfLines: 1 }}>
                      {badge() > 99 ? "99+" : String(badge())}
                    </Text>
                  </View>
                </If>
              </View>
              <Text
                style={{
                  color: active() ? T.fgStrong : T.faint,
                  fontSize: MOBILE.tab,
                  fontWeight: active() ? "600" : "400",
                  fontFamily: T.ui,
                }}
              >
                {tab().label}
              </Text>
            </Button>
          );
        }}
      </Each>
    </View>
  );
}

function GitSegments() {
  return (
    <View
      style={{
        height: 40,
        flexShrink: 0,
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingHorizontal: 8,
        borderBottomWidth: 1,
        borderBottomColor: T.border,
        backgroundColor: T.island,
      }}
    >
      <Each of={[{ id: "changes" as const, label: "Changes" }, { id: "history" as const, label: "History" }]} key={(item) => item.id}>
        {(item) => {
          const active = () => mobileGitPane() === item().id;
          return (
            <Button
              onPress={() => mobileGitPane.set(item().id)}
              style={[
                {
                  flex: 1,
                  height: 32,
                  borderRadius: M.controlRadius,
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                },
                active() && { backgroundColor: T.selected },
              ]}
              hoverStyle={{ backgroundColor: active() ? T.selected : T.hover }}
              focusVisibleStyle={focusRing}
              accessibilityLabel={item().label}
            >
              <Text style={{ color: active() ? T.fgStrong : T.muted, fontSize: M.small, fontWeight: active() ? "600" : "400", fontFamily: T.ui }}>
                {item().label}
              </Text>
            </Button>
          );
        }}
      </Each>
    </View>
  );
}

function FilesRoot() {
  return (
    <MobileFiles
      onOpen={(entry) => {
        Haptics.selection();
        void openMobileFile(entry);
      }}
      onOpenPath={(path) => {
        Haptics.selection();
        void openMobilePath(path);
      }}
    />
  );
}

function FileScreen() {
  const tab = () => activeTab();
  const change = () => mobileActiveFileChange();
  const menuStyle = {
    height: 36,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 8,
    paddingHorizontal: 10,
    borderRadius: M.controlRadius,
    cursor: "pointer" as const,
  };
  return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: T.island }}>
      <MobileTopBar
        title={tab()?.name ?? "File"}
        subtitle={tab()?.path ? relativePath(tab()!.path) : undefined}
        onBack={() => showMobileRoot("files")}
      >
        <Menu
          offset={4}
          placement="bottom"
          align="end"
          popupStyle={{ minWidth: 190, padding: 4, borderRadius: M.islandRadius, borderWidth: 1, borderColor: T.borderStrong, backgroundColor: T.popup, boxShadow: T.shadowMenu }}
          trigger={
            <IconButton icon="more" label="File actions" size={18} style={{ width: MOBILE.iconButton, height: MOBILE.iconButton }} onPress={() => undefined} />
          }
        >
          <MenuItem
            onSelect={() => {
              if (!tab()?.path) return;
              showFileHistory(tab()!.path);
              showMobileGitHistory();
            }}
            style={menuStyle}
            hoverStyle={{ backgroundColor: T.hover }}
            focusStyle={{ backgroundColor: T.hover }}
          >
            <Icon name="history" size={14} />
            <Text style={{ color: T.fg, fontSize: M.small, fontFamily: T.ui }}>Show History</Text>
          </MenuItem>
          <MenuItem
            onSelect={() => {
              if (tab()?.path) void openBlame(tab()!.path);
            }}
            style={menuStyle}
            hoverStyle={{ backgroundColor: T.hover }}
            focusStyle={{ backgroundColor: T.hover }}
          >
            <Icon name="tw-vcs" size={14} />
            <Text style={{ color: T.fg, fontSize: M.small, fontFamily: T.ui }}>Annotate with Git Blame</Text>
          </MenuItem>
        </Menu>
      </MobileTopBar>
      <If when={tab()?.kind === "doc"}>
        <EditorView tab={() => tab()!} autoFocus={false} />
      </If>
      <View
        style={{
          height: 24 + safeArea().bottom,
          flexShrink: 0,
          paddingBottom: safeArea().bottom,
          paddingHorizontal: 12,
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          borderTopWidth: 1,
          borderTopColor: T.border,
          backgroundColor: T.elev,
        }}
      >
        <Text style={{ color: T.subtle, fontSize: MOBILE.meta, fontFamily: T.mono }}>
          {`Ln ${cursor().line}, Col ${cursor().column}`}
        </Text>
        <If when={!!change()}>
          <Text style={{ color: change()!.color, fontSize: MOBILE.meta, fontWeight: "700", fontFamily: T.mono }}>
            {change()!.letter}
          </Text>
        </If>
        <View style={{ flex: 1 }} />
        <Text style={{ color: T.faint, fontSize: MOBILE.meta, fontFamily: T.mono }}>{languageLabel(tab()?.language) || "Plain Text"}</Text>
        <Text style={{ color: T.faint, fontSize: MOBILE.meta, fontFamily: T.mono }}>{(tab()?.encoding ?? "UTF-8").toUpperCase()}</Text>
        <Text style={{ color: T.faint, fontSize: MOBILE.meta, fontFamily: T.mono }}>{(tab()?.lineEnding ?? "LF").toUpperCase()}</Text>
      </View>
    </View>
  );
}

function RootScreen() {
  return (
    <View style={{ flex: 1, minHeight: 0, flexDirection: "column" }}>
      <If when={mobileTab() === "files"}>
        <FilesRoot />
      </If>
      <If when={mobileTab() === "git"}>
        <View style={{ flex: 1, minHeight: 0, backgroundColor: T.island }}>
          <MobileTopBar title="Git" subtitle={mobileBranchLabel()}>
            <IconButton
              icon="refresh"
              label="Refresh Git"
              size={18}
              style={{ width: MOBILE.iconButton, height: MOBILE.iconButton }}
              onPress={() => void refreshVcs()}
            />
          </MobileTopBar>
          <GitSegments />
          <View style={{ flex: 1, minHeight: 0 }}>
            <If when={mobileGitPane() === "changes"}>
              <MobileGitChanges />
            </If>
            <If when={mobileGitPane() === "history"}>
              <GitHistoryPanel mobile />
            </If>
          </View>
        </View>
      </If>
      <If when={mobileTab() === "agents"}>
        <View style={{ flex: 1, minHeight: 0, backgroundColor: T.island }}>
          <MobileTopBar title="Agents" subtitle={`${mobileSessionCount()} session${mobileSessionCount() === 1 ? "" : "s"}`}>
            <IconButton
              icon="add"
              label="New Agent Task"
              size={19}
              style={{ width: MOBILE.iconButton, height: MOBILE.iconButton }}
              onPress={newMobileAgentTask}
            />
          </MobileTopBar>
          <MobileAgents
            onOpen={(task) => {
              Haptics.selection();
              openMobileSession(task.id);
            }}
            onNewTask={newMobileAgentTask}
          />
        </View>
      </If>
      <If when={mobileTab() === "settings"}>
        <MobileSettings />
      </If>
      <TabBar />
    </View>
  );
}

export function MobileShell() {
  const tab = () => activeTab();
  const taskId = () => mobileActiveTaskId();
  const task = () => mobileActiveTask();
  // A document opened from Search/Recent or a task opened elsewhere should
  // land on its mobile screen without changing the Files/Git/Agents roots.
  effect(() => syncMobileRoute());
  effect(() => {
    if (diffView()) diffMode.set("inline");
  });
  // Android's system back (button or gesture) walks the phone stack instead of
  // leaving the app: diff, commit view, then the pushed file/agent screen.
  effect(() => {
    // Android owns the system back gesture; the web host has no BackHandler.
    if (platform.os !== "android") return;
    const pushed = () => !!diffView() || commitViewOpen() || mobileView() !== "root";
    if (!pushed()) return;
    BackHandler.on("press", () => {
      if (diffView()) {
        closeDiffState();
        return true;
      }
      if (commitViewOpen()) {
        closeCommitView();
        return true;
      }
      if (mobileView() === "file") {
        showMobileRoot("files");
        return true;
      }
      if (mobileView() === "agent") {
        showMobileRoot("agents");
        return true;
      }
      if (mobileView() === "agentHome") {
        showMobileRoot("agents");
        return true;
      }
      return false;
    });
  });
  const inset = () => safeArea();
  return (
    <View
      style={{
        flex: 1,
        minHeight: 0,
        backgroundColor: T.island,
        paddingTop: inset().top,
        paddingBottom: "env(keyboard-inset-height)",
      }}
    >
      <If when={!!diffView()}>
        <View style={{ flex: 1, minHeight: 0, paddingBottom: inset().bottom }}>
          <DiffView mobile />
        </View>
      </If>
      <If when={!diffView() && commitViewOpen()}>
        <View style={{ flex: 1, minHeight: 0, paddingBottom: inset().bottom }}>
          <CommitWorkspace mobile />
        </View>
      </If>
      <CommitOptionsDialog />
      <DiscardDialog />
      <MergeDialog />
      <If when={!diffView() && !commitViewOpen()}>
        <If when={mobileView() === "file" && tab()?.kind === "doc"}>
          <FileScreen />
        </If>
        <If when={mobileView() === "agent" && tab()?.kind === "agent"}>
          <View style={{ flex: 1, minHeight: 0, backgroundColor: T.island, paddingBottom: inset().bottom }}>
            <MobileTopBar
              title={task()?.title ?? "Agent"}
              onBack={() => showMobileRoot("agents")}
            />
            <AgentConversation task={taskId} />
          </View>
        </If>
        <If when={mobileView() === "agentHome" && tab()?.kind === "agentHome"}>
          <View style={{ flex: 1, minHeight: 0, backgroundColor: T.island, paddingBottom: inset().bottom }}>
            <MobileTopBar
              title="New Agent Task"
              onBack={() => showMobileRoot("agents")}
            />
            <AgentHome hideHeader mobile />
          </View>
        </If>
        <If when={mobileView() === "root"}>
          <RootScreen />
        </If>
      </If>
    </View>
  );
}
