// A phone-first shell ("Tactile Islands"). Desktop keeps its three-island
// workbench; below 760 px the same state modules drive one screen at a time
// anchored by a floating island tab dock.
import { Text, View, effect, keyboardFrame, platform, safeArea } from "nsh";
import { Menu } from "nsh/base";
import { BackHandler, Haptics } from "nsh/mobile";
import { Button } from "./ui-button";
import { Icon, IconButton } from "./ui";
import { M, T, focusRing, fs } from "./theme";
import { EditorView } from "./editor";
import { GitHistoryPanel } from "./panels/GitHistoryPanel";
import { AgentConversation, AgentHeaderMetrics, AgentHome, agentHeaderSubtitle } from "./agent-view";
import {
  MOBILE,
  MobileRootHeader,
  MobileSegment,
  MobileTopBar,
  mobileCardBorder,
  mobileDockShadow,
} from "./mobile-ui";
import { MobileFiles } from "./mobile-files";
import { MobileGitChanges } from "./mobile-git";
import { MobileAgents } from "./mobile-agents";
import { MobileSettings } from "./mobile-settings";
import { ConnectionBanner } from "./connection-banner";
import { TerminalPanel } from "./terminal-panel";
import { MenuItem } from "./ui-menu-item";
import { DiffView } from "./diff-view";
import { CommitWorkspace } from "./commit-workspace";
import { CommitOptionsDialog, DiscardDialog } from "./panels/CommitPanel";
import { MergeDialog } from "./merge-view";
import { activeTab, cursor, ensureTerminal, languageLabel, projectName, refreshVcs, relativePath, resetTerminal, terminalStarted, terminalTitle } from "./workbench";
import { agentAttentionCount } from "./agent";
import { loadBranches, loadHistory, openBlame, showFileHistory } from "./git";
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
        paddingHorizontal: MOBILE.page - 2,
        paddingTop: 6,
        paddingBottom: Math.max(10, inset().bottom),
        backgroundColor: T.island,
      }}
    >
      <View
        style={{
          height: MOBILE.tabBar,
          flexDirection: "row",
          alignItems: "center",
          paddingHorizontal: 5,
          gap: 3,
          borderRadius: 20,
          borderWidth: 1,
          borderColor: mobileCardBorder(),
          backgroundColor: T.popup,
          boxShadow: mobileDockShadow(),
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
                  height: 50,
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 2,
                  borderRadius: 15,
                  borderWidth: 1,
                  borderColor: active() ? T.selectedStrong : "transparent",
                  backgroundColor: active() ? T.selected : "transparent",
                  cursor: "pointer",
                }}
                hoverStyle={{ backgroundColor: active() ? T.selected : T.hover }}
                focusVisibleStyle={focusRing}
                accessibilityLabel={tab().label}
              >
                <View style={{ position: "relative", alignItems: "center", justifyContent: "center" }}>
                  <Icon name={tab().icon} size={19} opacity={active() ? 1 : 0.62} />
                  <If when={badge() > 0}>
                    <View
                      style={{
                        position: "absolute",
                        top: -5,
                        right: -12,
                        minWidth: 16,
                        height: 16,
                        paddingHorizontal: 4,
                        borderRadius: 8,
                        borderWidth: 1.5,
                        borderColor: active() ? T.selected : T.popup,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: tab().id === "agents" ? T.warning : T.accent,
                      }}
                    >
                      <Text
                        style={{
                          color: tab().id === "agents" ? "#1a1408" : T.onAccent,
                          fontSize: fs(9),
                          fontWeight: "700",
                          fontFamily: T.ui,
                          numberOfLines: 1,
                        }}
                      >
                        {badge() > 99 ? "99+" : String(badge())}
                      </Text>
                    </View>
                  </If>
                </View>
                <Text
                  style={{
                    color: active() ? T.fgStrong : T.subtle,
                    fontSize: MOBILE.tab,
                    fontWeight: active() ? "600" : "500",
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
    </View>
  );
}

function GitSegments() {
  return (
    <View
      style={{
        flexShrink: 0,
        paddingHorizontal: MOBILE.page,
        paddingTop: 6,
        paddingBottom: 8,
        backgroundColor: T.island,
      }}
    >
      <MobileSegment
        value={() => mobileGitPane()}
        onChange={(value) => mobileGitPane.set(value)}
        options={[
          { value: "changes", label: "Changes" },
          { value: "history", label: "History" },
        ]}
      />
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
    height: 40,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    paddingHorizontal: 12,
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
          popupStyle={{ minWidth: 200, padding: 4, borderRadius: M.islandRadius, borderWidth: 1, borderColor: T.borderStrong, backgroundColor: T.popup, boxShadow: T.shadowMenu }}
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
            <Text style={{ color: T.fg, fontSize: MOBILE.body, fontFamily: T.ui }}>Show History</Text>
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
            <Text style={{ color: T.fg, fontSize: MOBILE.body, fontFamily: T.ui }}>Annotate with Git Blame</Text>
          </MenuItem>
        </Menu>
      </MobileTopBar>
      <If when={tab()?.kind === "doc"}>
        <EditorView tab={() => tab()!} autoFocus={false} />
      </If>
      <View
        style={{
          height: MOBILE.footer + safeArea().bottom,
          flexShrink: 0,
          paddingBottom: safeArea().bottom,
          paddingHorizontal: MOBILE.page,
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          borderTopWidth: 1,
          borderTopColor: T.border,
          backgroundColor: T.elev,
        }}
      >
        <Text style={{ color: T.muted, fontSize: MOBILE.micro, fontFamily: T.mono }}>
          {`Ln ${cursor().line}, Col ${cursor().column}`}
        </Text>
        <If when={!!change()}>
          <Text style={{ color: change()!.color, fontSize: MOBILE.micro, fontWeight: "700", fontFamily: T.mono }}>
            {change()!.letter}
          </Text>
        </If>
        <View style={{ flex: 1 }} />
        <Text style={{ color: T.subtle, fontSize: MOBILE.micro, fontFamily: T.mono }}>{languageLabel(tab()?.language) || "Plain Text"}</Text>
        <Text style={{ color: T.subtle, fontSize: MOBILE.micro, fontFamily: T.mono }}>{(tab()?.encoding ?? "UTF-8").toUpperCase()}</Text>
        <Text style={{ color: T.subtle, fontSize: MOBILE.micro, fontFamily: T.mono }}>{(tab()?.lineEnding ?? "LF").toUpperCase()}</Text>
      </View>
    </View>
  );
}

function RootScreen() {
  const refreshGit = () => {
    void refreshVcs();
    if (mobileGitPane() === "history") {
      void loadBranches();
      void loadHistory();
    }
  };
  return (
    <View style={{ flex: 1, minHeight: 0, flexDirection: "column", backgroundColor: T.island }}>
      <If when={mobileTab() === "files"}>
        <FilesRoot />
      </If>
      <If when={mobileTab() === "git"}>
        <View style={{ flex: 1, minHeight: 0, backgroundColor: T.island }}>
          <MobileRootHeader
            title="Git"
            badge={mobileBranchLabel()}
          >
            <IconButton
              icon="refresh"
              label="Refresh Git"
              size={17}
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: mobileCardBorder(),
                backgroundColor: T.elev,
              }}
              onPress={refreshGit}
            />
          </MobileRootHeader>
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
          <MobileRootHeader
            title="Agents"
            badge={String(mobileSessionCount())}
          >
            <IconButton
              icon="add"
              label="New Agent Task"
              size={18}
              onAccent
              style={{
                width: 36,
                height: 36,
                borderRadius: 11,
                backgroundColor: T.accent,
              }}
              onPress={newMobileAgentTask}
            />
          </MobileRootHeader>
          <MobileAgents
            onOpen={(task) => {
              Haptics.selection();
              openMobileSession(task.id);
            }}
            onNewTask={newMobileAgentTask}
          />
        </View>
      </If>
      <If when={mobileTab() === "terminal"}>
        <View style={{ flex: 1, minHeight: 0, backgroundColor: T.island }}>
          <MobileRootHeader
            title="Terminal"
            subtitle={terminalTitle() || projectName()}
          >
            <IconButton
              icon="refresh"
              label="Restart terminal"
              size={17}
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                borderWidth: 1,
                borderColor: mobileCardBorder(),
                backgroundColor: T.elev,
              }}
              onPress={() => {
                resetTerminal();
                terminalStarted.set(true);
                void ensureTerminal();
              }}
            />
          </MobileRootHeader>
          <View style={{ flex: 1, minHeight: 0, paddingHorizontal: MOBILE.page - 6, paddingBottom: 4 }}>
            <TerminalPanel mobile />
          </View>
        </View>
      </If>
      <If when={mobileTab() === "settings"}>
        <MobileSettings />
      </If>
      <If when={keyboardFrame().height <= 0}>
        <TabBar />
      </If>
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
      <ConnectionBanner
        mobile
        onOpenServerSettings={() => {
          closeDiffState();
          closeCommitView();
          showMobileRoot("settings");
        }}
      />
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
              subtitle={agentHeaderSubtitle(task())}
              onBack={() => showMobileRoot("agents")}
            >
              <AgentHeaderMetrics task={task} compact />
            </MobileTopBar>
            <AgentConversation task={taskId} mobile />
          </View>
        </If>
        <If when={mobileView() === "agentHome" && tab()?.kind === "agentHome"}>
          <View style={{ flex: 1, minHeight: 0, backgroundColor: T.island, paddingBottom: inset().bottom }}>
            <MobileTopBar
              title="New Agent Task"
              subtitle={projectName()}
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
