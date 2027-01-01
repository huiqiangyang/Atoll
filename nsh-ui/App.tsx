import { Image, Scroll, Text, View, effect, mount, safeArea, signal, untracked, windowSize } from "nsh";
import { Command, ContextMenu, Dialog, Input, Menu, Toast, ToastStack, type CommandEntry, type CommandGroup, type ToastEntry } from "nsh/base";
import { Button } from "./ui-button";
import { MenuItem } from "./ui-menu-item";
import { Head } from "nsh/web";
import { titleBar } from "nsh/desktop";
import { fileIcon } from "./file-icons";
import { iconAsset } from "./icons";
import { rpc } from "./rpc";
import { M, S, T, disabled, focusRing, fs, isDark, loadThemeMode } from "./theme";
import {
  activeTab,
  boot,
  branch,
  busy,
  cancelPaletteRequest,
  choosePalette,
  connColor,
  connLabel,
  connection,
  createEntry,
  cursor,
  discardAndClosePending,
  dismissNotice,
  newEntryError,
  newEntryKind,
  newEntryName,
  newEntryOpen,
  newEntryTemplate,
  newEntryTemplateBody,
  languageLabel,
  advanceNotices,
  cancelNewestNotice,
  noticeValue,
  onPaletteQuery,
  openAgentHomeTab,
  openPalette,
  openProject,
  paletteItems,
  paletteLoading,
  paletteMode,
  paletteOpen,
  paletteQuery,
  paletteSummary,
  pathInput,
  pendingClose,
  project,
  projectOpenError,
  recentProjects,
  relativePath,
  runNoticeAction,
  saveAndClosePending,
  setCustomEditorResolver,
  tabs,
  selectedDir,
  scheduleTreeRefresh,
  showNotice,
  toastEntries,
  welcome,
} from "./workbench";
import {
  toolMeta,
  cancelDockDrag,
  dockingDrag,
  endDockDrag,
  leftBottomTools,
  leftTopTools,
  loadToolLayout,
  moveDockDrag,
  slotVisible,
  showTool,
  toggleTool,
  toolActive,
  stripeTools,
  toolsFor,
  type ToolId,
} from "./tools";
import { DockZones } from "./dock-zones";
import { Choice, Icon, IconButton, ProjectAvatar, TooltipHint, projectHue, projectLabel } from "./ui";
import { ConnectionBanner } from "./connection-banner";
import {
  connectionLatencyMs,
  connectionSummary,
  installReconnectController,
  notifySocketClosed,
  notifySocketSuperseded,
  reconnectNow,
  reconnectPhase,
  startInitialConnect,
} from "./reconnect";
import { BottomPanel, LeftPanel, RightPanel } from "./panels";
import { EditorIsland } from "./editor";
import { initLsp } from "./lsp";
import { bottomSize, endResize, loadLayout, moveResize, resizing } from "./layout";
import { ResizeHandle } from "./resize-handle";
import { initFileEvents } from "./file-ops";
import { SettingsSurface } from "./settings-dialog";
import { BranchWidget } from "./branch-widget";
import { ReplaceDialog } from "./replace-dialog";
import { MobileShell } from "./mobile-shell";
import { MOBILE, mobileDockShadow, mobileToneWash } from "./mobile-ui";
import { installCommands } from "./commands";
import { loadKeymapPreset, shortcutLabel } from "./keymap-preset";
import { ProjectFolderPicker, openFolderPicker } from "./project-picker";
import { PluginPromptDialog } from "./plugin-prompt";
import { openBranchManager, openMergeBranchDialog, openNewBranchDialog } from "./panels/GitPanel";
import { BlameDialog } from "./blame-dialog";
import { LocationChooserDialog } from "./location-chooser";
import { LspCodeActionMenu, LspRefactorDialogs } from "./lsp-refactor";
import { LanguageServerPrompt } from "./language-server-prompt";
import { ProgressIndicator } from "./progress-indicator";
import { PluginStatusBar } from "./plugin-status-bar";
import { TaskCenter, TaskCenterButton } from "./task-center";
import { ensureLspToolsLoaded } from "./lsp-tools";
import { customEditorFor, initPluginEvents, pluginMenus, pluginSnapshot, refreshPlugins, runPluginCommand } from "./plugins";
import { PluginDialogs, PluginOverlays } from "./plugin-surfaces";
import { CrashBoundary } from "./crash-boundary";
import { StashDropDialog } from "./stash-drop-dialog";
import { refreshPluginIcons } from "./plugin-icons";
import { PluginConsentDialog } from "./plugin-consent";
import { loadWorkbenchSettings, openSettings } from "./settings";
import { checkForUpdatesQuietly } from "./updates";
import { agentAttentionCount, connectAgents, resetAgentSubscription } from "./agent";

export function frameStyle() {
  const name = project()?.name ?? "";
  if (!name) return { flex: 1, minWidth: 0, minHeight: 0, position: "relative", backgroundColor: T.frame } as const;
  const hue = projectHue(name);
  return {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
    position: "relative",
    backgroundColor: T.frame,
    backgroundImage: `radial-gradient(circle at 0% 0%, hsla(${hue}, 62%, 55%, 0.16) 0%, transparent 60%)`,
  } as const;
}

export function TitleBar() {
  return (
    <View
      desktop={{ windowDrag: true }}
      style={{
        height: titleBar().height || M.titlebar,
        flexShrink: 0,
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingLeft: titleBar().left + 10,
        paddingRight: titleBar().right + 8,
      }}
    >
      <Button
        onPress={() => welcome.set(true)}
        style={{
          height: M.toolbarWidget,
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingHorizontal: 8,
          borderRadius: M.widgetRadius,
          cursor: "pointer",
        }}
        hoverStyle={{ backgroundColor: T.hover }}
        focusVisibleStyle={focusRing}
        accessibilityLabel={`Project ${projectLabel()}`}
      >
        <ProjectAvatar name={projectLabel()} size={20} />
        <Text
          style={{
            color: T.fgStrong,
            fontSize: M.ui,
            fontFamily: T.ui,
            numberOfLines: 1,
          }}
        >
          {projectLabel()}
        </Text>
        <Icon name="chevron-down" size={12} />
      </Button>
      <If when={project()?.isGit}>
        <BranchWidget
          onNewBranch={openNewBranchDialog}
          onMergeBranch={openMergeBranchDialog}
          onManageBranches={openBranchManager}
        />
      </If>
      <View style={{ flex: 1, minWidth: 24, alignSelf: "stretch" }} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginLeft: 12 }}>
        <IconButton
          icon="tw-find"
          label="Search Everywhere"
          size={17}
          onPress={() => openPalette("everywhere")}
        />
        <ToolsMenu />
        <IconButton
          icon="settings"
          label="Settings"
          size={18}
          onPress={() => void openSettings()}
        />
      </View>
    </View>
  );
}


function ToolsMenu() {
  const items = () => {
    const tab = activeTab();
    return pluginMenus("tools", {
      editorFocus: tab?.kind === "doc" || tab?.kind === "pluginCustom",
      language: tab?.language ?? null,
      project: !!project(),
    });
  };
  return (
    <If when={items().length > 0}>
      <Menu
        offset={5}
        placement="bottom"
        align="end"
        popupStyle={{
          minWidth: 220,
          padding: 4,
          borderRadius: M.islandRadius,
          borderWidth: 1,
          borderColor: T.borderStrong,
          backgroundColor: T.popup,
          boxShadow: T.shadowMenu,
        }}
        trigger={
          <Button
            style={{
              height: M.toolbarWidget,
              paddingHorizontal: 7,
              borderRadius: M.widgetRadius,
              cursor: "pointer",
            }}
            hoverStyle={{ backgroundColor: T.hover }}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Tools"
          >
            <Text style={{ color: T.subtle, fontSize: M.tiny, fontFamily: T.ui }}>Tools</Text>
          </Button>
        }
      >
        <Each of={items()} key={(item) => `${item.pluginId}:${item.command}`}>
          {(item) => (
            <MenuItem
              onSelect={() => void runPluginCommand(item().pluginId, item().command, item().arg)}
              style={{
                height: 27,
                paddingHorizontal: 9,
                borderRadius: M.controlRadius,
                cursor: "pointer",
              }}
              hoverStyle={{ backgroundColor: T.hover }}
              focusStyle={{ backgroundColor: T.hover }}
              accessibilityLabel={item().label}
            >
              <Text style={{ color: T.fg, fontSize: M.small, fontFamily: T.ui, numberOfLines: 1 }}>
                {item().label}
              </Text>
            </MenuItem>
          )}
        </Each>
      </Menu>
    </If>
  );
}

function StripeTool(props: { tool: ToolId }) {
  const attention = () => (props.tool === "agents" ? agentAttentionCount() : 0);
  return (
    <View style={{ position: "relative" }}>
      <IconButton
        icon={toolMeta(props.tool).icon}
        label={toolMeta(props.tool).label}
        active={toolActive(props.tool)}
        onPress={() => toggleTool(props.tool)}
      />
      <If when={attention() > 0}>
        <View
          style={{
            position: "absolute",
            top: 4,
            right: 4,
            width: 7,
            height: 7,
            borderRadius: 4,
            backgroundColor: T.warning,
          }}
          accessibilityLabel={`${attention()} agent sessions need you`}
        />
      </If>
    </View>
  );
}

export function LeftStripe() {
  return (
    <View
      style={{
        width: M.stripe,
        flexShrink: 0,
        flexDirection: "column",
        alignItems: "center",
        gap: 10,
        paddingTop: 5,
        paddingBottom: 6,
        paddingLeft: 4,
        paddingRight: 6,
      }}
    >
      <Each of={leftTopTools()} key={(tool: ToolId) => tool}>
        {(tool) => <StripeTool tool={tool()} />}
      </Each>
      <View style={{ flex: 1 }} />
      <Each of={leftBottomTools()} key={(tool: ToolId) => tool}>
        {(tool) => <StripeTool tool={tool()} />}
      </Each>
    </View>
  );
}

export function RightStripe() {
  return (
    <View
      style={{
        width: M.stripe,
        flexShrink: 0,
        flexDirection: "column",
        alignItems: "center",
        gap: 10,
        paddingTop: 5,
        paddingBottom: 6,
        paddingLeft: 6,
        paddingRight: 4,
      }}
    >
      <Each of={stripeTools("right")} key={(tool: ToolId) => tool}>
        {(tool) => <StripeTool tool={tool()} />}
      </Each>
    </View>
  );
}

export function StatusBar() {
  const tab = () => activeTab();
  const statusItemStyle = {
    height: fs(22),
    paddingHorizontal: 6,
    borderRadius: M.controlRadius,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 5,
    cursor: "pointer" as const,
  };
  return (
    <View
      style={{
        height: M.statusbar,
        flexShrink: 0,
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingHorizontal: 10,
        backgroundColor: "transparent",
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, height: fs(22), paddingHorizontal: 4 }}>
        <Text style={{ color: T.subtle, fontSize: M.small, fontFamily: T.ui, numberOfLines: 1 }}>
          {projectLabel()}
        </Text>
        <If when={project()?.isGit}>
          <Button
            onPress={() => showTool("git")}
            style={statusItemStyle}
            hoverStyle={{ backgroundColor: T.hover }}
            focusVisibleStyle={focusRing}
            accessibilityLabel={`Git branch ${branch()?.head ?? "Git"}, open Git`}
          >
            <Icon name="branch" size={12} opacity={0.65} />
            <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.mono, numberOfLines: 1 }}>
              {branch()?.head ?? "Git"}
            </Text>
            <If when={(branch()?.ahead ?? 0) > 0}>
              <Text style={{ color: T.subtle, fontSize: M.tiny, fontFamily: T.mono }}>↑{branch()?.ahead}</Text>
            </If>
            <If when={(branch()?.behind ?? 0) > 0}>
              <Text style={{ color: T.warning, fontSize: M.tiny, fontFamily: T.mono }}>↓{branch()?.behind}</Text>
            </If>
          </Button>
        </If>
      </View>
      <View style={{ flex: 1 }} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <PluginStatusBar />
        <TaskCenterButton />
        <ProgressIndicator />
        <If when={tab()?.kind === "doc"}>
          <Button
            onPress={() => openPalette("line")}
            style={statusItemStyle}
            hoverStyle={{ backgroundColor: T.hover }}
            focusVisibleStyle={focusRing}
            accessibilityLabel={`Line ${cursor().line}, Column ${cursor().column}. Go to line`}
          >
            <Text style={{ color: T.subtle, fontSize: M.small, fontFamily: T.mono }}>
              {`Ln ${cursor().line}, Col ${cursor().column}`}
            </Text>
          </Button>
          <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>{languageLabel(tab()?.language)}</Text>
          <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.mono }}>{(tab()?.encoding ?? "UTF-8").toUpperCase()}</Text>
          <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.mono }}>{(tab()?.lineEnding ?? "LF").toUpperCase()}</Text>
        </If>
        <If when={!tab()}>
          <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.mono }}>UTF-8</Text>
          <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.mono }}>LF</Text>
        </If>
        <If when={connection() !== "ready" || reconnectPhase() !== "connected"}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
            <Button
              onPress={() => {
                if (connectionSummary().canRetry) void reconnectNow({ force: true });
                else void openSettings("server");
              }}
              tooltip={
                <TooltipHint
                  placement="top"
                  text={
                    connectionSummary().canRetry
                      ? `${connectionSummary().detail} — Click to reconnect`
                      : connectionSummary().detail
                  }
                />
              }
              style={statusItemStyle}
              hoverStyle={{ backgroundColor: T.hover }}
              focusVisibleStyle={focusRing}
              accessibilityLabel={connectionSummary().detail}
            >
              <View style={[S.dot, { backgroundColor: connColor() }]} />
              <Text style={{ color: T.fg, fontSize: M.small, fontFamily: T.ui }}>{connLabel()}</Text>
            </Button>
            <If when={connectionSummary().canRetry}>
              <IconButton
                icon="refresh"
                label="Reconnect now"
                size={12}
                style={{ width: 20, height: 20 }}
                onPress={() => void reconnectNow({ force: true })}
              />
            </If>
          </View>
        </If>
      </View>
    </View>
  );
}

export function ToastHost() {
  const mobile = () => windowSize().width < 760;
  const expanded = signal(false);
  effect(() => {
    const timer = setInterval(() => advanceNotices(expanded()), 50);
    return () => clearInterval(timer);
  });
  const tone = (kind: ReturnType<typeof noticeValue>["kind"]) =>
    kind === "error" ? "danger" : kind === "success" ? "success" : "accent";
  return (
    <If when={toastEntries().length > 0}>
      <View
        testID="notice-bar"
        style={
          mobile()
            ? {
                position: "absolute",
                zIndex: 60,
                left: MOBILE.page - 4,
                right: MOBILE.page - 4,
                bottom: safeArea().bottom + MOBILE.tabBar + 28,
                alignItems: "center",
              }
            : { position: "absolute", zIndex: 60, right: 14, bottom: M.statusbar + 10, width: 380, maxWidth: 460 }
        }
      >
        <ToastStack
          placement={mobile() ? "bottomCenter" : "bottomRight"}
          style={{ width: mobile() ? "100%" : 380 }}
          onExpandedChange={({ expanded: value }) => expanded.set(value)}
          onCancel={cancelNewestNotice}
        >
          <Each of={toastEntries()} key={(entry: ToastEntry) => entry.id}>
            {(entry) => {
              const value = () => noticeValue(entry());
              const wash = () => mobileToneWash(tone(value().kind));
              return (
                <Toast
                  transitionStatus={entry().status}
                  accessibilityLabel={value().text}
                  swipeDirection={mobile() ? "down" : "right"}
                  onDismissRequest={() => dismissNotice(entry().id)}
                  style={
                    mobile()
                      ? {
                          paddingHorizontal: 12,
                          paddingVertical: 10,
                          borderRadius: MOBILE.radius,
                          borderWidth: 1,
                          borderColor: wash().border,
                          backgroundColor: T.popup,
                          boxShadow: mobileDockShadow(),
                        }
                      : {
                          paddingHorizontal: 12,
                          paddingVertical: 9,
                          borderRadius: 8,
                          borderWidth: 1,
                          borderColor: value().kind === "error" ? T.dangerBorder : T.borderStrong,
                          backgroundColor: T.popup,
                          boxShadow: T.shadowTooltip,
                        }
                  }
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 9 }}>
                    <View
                      style={{
                        width: 26,
                        height: 26,
                        borderRadius: 8,
                        borderWidth: 1,
                        borderColor: wash().border,
                        backgroundColor: wash().bg,
                        alignItems: "center",
                        justifyContent: "center",
                        flexShrink: 0,
                      }}
                    >
                      <Text
                        style={{
                          color: wash().fg,
                          fontSize: fs(12),
                          fontWeight: "700",
                          fontFamily: T.ui,
                        }}
                      >
                        {value().kind === "success" ? "✓" : value().kind === "error" ? "!" : "i"}
                      </Text>
                    </View>
                    <Text
                      style={{
                        flex: 1,
                        minWidth: 0,
                        color: T.fgStrong,
                        fontSize: mobile() ? MOBILE.body : M.small,
                        fontWeight: "500",
                        fontFamily: T.ui,
                        numberOfLines: 2,
                      }}
                    >
                      {value().text}
                    </Text>
                    <If when={!!value().actionLabel}>
                      <Button
                        onPress={() => runNoticeAction(entry().id)}
                        style={{
                          height: 28,
                          paddingHorizontal: 10,
                          borderRadius: 8,
                          backgroundColor: wash().bg,
                          borderWidth: 1,
                          borderColor: wash().border,
                          cursor: "pointer",
                        }}
                        hoverStyle={{ backgroundColor: T.hover }}
                        focusVisibleStyle={focusRing}
                        accessibilityLabel={value().actionLabel ?? ""}
                      >
                        <Text style={{ color: wash().fg, fontSize: M.tiny, fontWeight: "600", fontFamily: T.ui }}>
                          {value().actionLabel ?? ""}
                        </Text>
                      </Button>
                    </If>
                    <IconButton
                      icon="close"
                      label="Dismiss"
                      size={11}
                      style={{ width: 24, height: 24 }}
                      onPress={() => dismissNotice(entry().id)}
                    />
                  </View>
                </Toast>
              );
            }}
          </Each>
        </ToastStack>
      </View>
    </If>
  );
}

export function OpenProjectDialog() {
  effect(() => {
    if (!welcome()) return;
    projectOpenError.set("");
    // Prefill while the field is empty, but do not re-read it reactively:
    // clearing the field to type another path must leave it empty.
    const recent = recentProjects();
    untracked(() => {
      if (!pathInput() && recent.length > 0) pathInput.set(recent[0].path);
    });
  });
  const openAt = async (path: string) => {
    await openProject(path);
    if (!projectOpenError() && project() && tabs().length === 0) {
      openAgentHomeTab();
      welcome.set(false);
    }
  };
  const open = () => openAt(pathInput());
  return (
    <Dialog
      open={welcome()}
      animation="fade"
      accessibilityLabel="Welcome to Atoll"
      onOpenChange={(event) => {
        if (!event.open) welcome.set(false);
      }}
      backdropStyle={{ backgroundColor: T.scrim }}
      style={{
        width: 560,
        maxWidth: "92%",
        margin: "auto",
        borderRadius: M.islandRadius,
        borderWidth: 1,
        borderColor: T.borderStrong,
        backgroundColor: T.popup,
        overflow: "hidden",
        boxShadow: T.shadowDialog,
      }}
    >
      <View style={{ padding: 20, gap: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Image src={iconAsset("atoll-mark")} style={{ width: 30, height: 30 }} />
          <View style={{ gap: 1 }}>
            <Text style={{ color: T.fgStrong, fontSize: fs(15), fontWeight: "600", fontFamily: T.ui }}>
              Welcome to Atoll
            </Text>
            <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>
              Open a project to start working with an agent
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
          <Input autoCorrect={false}
            value={pathInput()}
            onChange={({ value }) => pathInput.set(value)}
            onSubmit={() => void open()}
            placeholder="Path to a project folder"
            autoFocus
            autoComplete="off"
            autoCapitalize="none"
            style={{
              height: 30,
              flex: 1,
              minWidth: 0,
              paddingHorizontal: 9,
              borderRadius: M.controlRadius,
              borderWidth: 1,
              borderColor: T.borderStrong,
              backgroundColor: T.island,
              color: T.fg,
              fontSize: M.ui,
              fontFamily: T.ui,
              placeholderColor: T.faint,
            }}
            focusStyle={{ borderColor: T.accent }}
            accessibilityLabel="Project folder"
          />
          <Button
            onPress={openFolderPicker}
            style={{
              height: 30,
              paddingHorizontal: 10,
              borderRadius: M.controlRadius,
              borderWidth: 1,
              borderColor: T.borderStrong,
              backgroundColor: T.elev,
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              cursor: "pointer",
            }}
            hoverStyle={{ backgroundColor: T.hover }}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Browse project folders"
          >
            <Icon name="folder" size={13} />
            <Text style={{ color: T.fg, fontSize: M.small, fontFamily: T.ui }}>Browse…</Text>
          </Button>
        </View>
        <If when={!!projectOpenError()}>
          <View
            style={{
              paddingVertical: 7,
              paddingHorizontal: 9,
              borderRadius: M.controlRadius,
              borderWidth: 1,
              borderColor: T.dangerBorder,
              backgroundColor: T.dangerSurface,
            }}
          >
            <Text style={{ color: T.danger, fontSize: M.small, fontFamily: T.ui }}>{projectOpenError()}</Text>
          </View>
        </If>
        <If when={recentProjects().length > 0}>
          <View style={{ gap: 6 }}>
            <Text style={{ color: T.muted, fontSize: M.small, fontWeight: "500", fontFamily: T.ui }}>
              Recent projects
            </Text>
            <View
              style={{
                maxHeight: 188,
                borderWidth: 1,
                borderColor: T.border,
                borderRadius: M.controlRadius,
                backgroundColor: T.island,
                overflow: "hidden",
              }}
            >
              <Scroll style={{ maxHeight: 188 }} scrollbar={true}>
                <Each of={recentProjects()} key={(item) => item.path}>
                  {(item) => (
                    <Button
                      onPress={() => {
                        pathInput.set(item().path);
                        void openAt(item().path);
                      }}
                      accessibilityLabel={`Open recent project ${item().displayName}`}
                      style={{
                        minHeight: 40,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 9,
                        paddingHorizontal: 10,
                        cursor: "pointer",
                      }}
                      hoverStyle={{ backgroundColor: T.hover }}
                      focusVisibleStyle={focusRing}
                    >
                      <Icon name="folder" size={15} opacity={0.8} />
                      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                          <Text
                            style={{ color: T.fg, fontSize: M.small, fontWeight: "600", fontFamily: T.ui, numberOfLines: 1 }}
                          >
                            {item().displayName}
                          </Text>
                          <If when={item().isGit}>
                            <Icon name="branch" size={11} opacity={0.6} />
                          </If>
                        </View>
                        <Text
                          style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 1 }}
                        >
                          {item().path}
                        </Text>
                      </View>
                    </Button>
                  )}
                </Each>
              </Scroll>
            </View>
          </View>
        </If>
        <If when={connection() !== "ready"}>
          <View
            style={{
              padding: 10,
              borderRadius: M.controlRadius,
              borderWidth: 1,
              borderColor: T.dangerBorder,
              backgroundColor: T.dangerSurface,
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
            }}
          >
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Text style={{ color: T.danger, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>
                {connectionSummary().detail}
              </Text>
              <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.ui }}>
                Check that `atoll-server --web` is running or update the address in Settings › Server.
              </Text>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 0 }}>
              <IconButton
                icon="refresh"
                label="Reconnect now"
                size={15}
                disabled={reconnectPhase() === "connecting" || reconnectPhase() === "reconnecting"}
                style={{ width: 26, height: 26 }}
                onPress={() => void reconnectNow({ force: true })}
              />
              <IconButton
                icon="settings"
                label="Server settings"
                size={15}
                style={{ width: 26, height: 26 }}
                onPress={() => {
                  welcome.set(false);
                  void openSettings("server");
                }}
              />
            </View>
          </View>
        </If>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 }}>
          <Text style={{ flex: 1, minWidth: 0, color: T.faint, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
            {busy() || (rpc.serverVersion ? `server ${rpc.serverVersion}` : "")}
          </Text>
          <Button
            onPress={() => welcome.set(false)}
            style={[S.button, { height: 28 }]}
            hoverStyle={S.buttonHover}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Cancel"
          >
            <Text style={S.ghostLabel}>Cancel</Text>
          </Button>
          <Button
            onPress={() => void open()}
            disabled={!!busy() || !pathInput().trim()}
            style={{
              height: 28,
              paddingHorizontal: 14,
              borderRadius: M.controlRadius,
              backgroundColor: T.accent,
              cursor: "pointer",
            }}
            hoverStyle={{ filter: "brightness(1.08)" }}
            disabledStyle={disabled}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Open Project"
          >
            <Text style={{ color: T.onAccent, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>
              {busy() ? "Opening…" : "Open Project"}
            </Text>
          </Button>
        </View>
      </View>
    </Dialog>
  );
}

function PaletteKey(props: { label: string }) {
  return (
    <Text
      style={{
        height: 20,
        paddingHorizontal: 6,
        borderRadius: 4,
        borderWidth: 1,
        borderColor: T.border,
        backgroundColor: T.elev,
        color: T.subtle,
        fontSize: fs(10),
        lineHeight: fs(18),
        fontFamily: T.mono,
        numberOfLines: 1,
      }}
    >
      {props.label}
    </Text>
  );
}

function paletteCommandIcon(actionId: string): string {
  if (actionId === "file.settings") return "settings";
  if (actionId === "file.plugins") return "plugin";
  if (actionId === "file.openProject") return "folder";
  if (actionId === "file.newFile") return "add";
  if (actionId === "file.closeTab") return "close";
  if (actionId === "file.languageServers") return "server";
  if (actionId.startsWith("file.")) return "file-text";
  if (actionId === "git.history") return "history";
  if (actionId === "git.push") return "push";
  if (actionId.startsWith("git.")) return "tw-vcs";
  if (actionId.startsWith("agents.")) return "tw-agents";
  if (actionId === "view.terminal") return "tw-terminal";
  if (actionId === "view.problems") return "tw-problems";
  if (actionId === "view.project") return "tw-project";
  if (actionId === "view.git") return "tw-vcs";
  if (actionId === "view.pluginViews") return "plugin";
  if (actionId.includes("Down")) return "split-down";
  if (actionId.includes("split") || actionId.includes("Split")) return "split-right";
  if (actionId === "nav.classes" || actionId === "nav.symbols") return "tw-structure";
  if (actionId === "nav.recent") return "history";
  if (actionId.startsWith("nav.")) return "tw-find";
  if (actionId === "edit.codeActions") return "intention-bulb";
  if (actionId.startsWith("edit.")) return "code";
  if (actionId.startsWith("connection.")) return "refresh";
  if (actionId.startsWith("updates.")) return "refresh";
  return "code";
}

function paletteItemIcon(entry: CommandEntry): string {
  if (entry.id.startsWith("command:")) return paletteCommandIcon(entry.id.slice("command:".length));
  if (entry.id.startsWith("symbol:")) return "tw-structure";
  if (entry.id.startsWith("line:")) return "editor";
  return fileIcon(entry.label);
}

function HighlightedLabel(props: { text: string; muted?: boolean }) {
  const query = () => paletteQuery().trim();
  const parts = () => {
    const needle = query();
    if (!needle) return null;
    const index = props.text.toLowerCase().indexOf(needle.toLowerCase());
    if (index < 0) return null;
    return { before: props.text.slice(0, index), match: props.text.slice(index, index + needle.length), after: props.text.slice(index + needle.length) };
  };
  return (
    <Text
      style={{
        flexShrink: props.muted ? 1 : 0,
        minWidth: 0,
        color: props.muted ? T.faint : T.fgStrong,
        fontSize: props.muted ? M.tiny : fs(13),
        fontFamily: T.ui,
        numberOfLines: 1,
      }}
    >
      <If when={parts()} else={props.text}>
        {(hit) => (
          <>
            {hit().before}
            <Text style={{ color: T.fgStrong, backgroundColor: T.selected, fontFamily: T.ui }}>{hit().match}</Text>
            {hit().after}
          </>
        )}
      </If>
    </Text>
  );
}

function PaletteItemRow(props: { entry: CommandEntry }) {
  const pluginItems = () => {
    const tab = activeTab();
    return pluginMenus("searchResults.context", {
      editorFocus: tab?.kind === "doc" || tab?.kind === "pluginCustom",
      language: tab?.language ?? null,
      project: !!project(),
    });
  };
  const isFileEntry = () =>
    !props.entry.id.startsWith("command:") &&
    !props.entry.id.startsWith("symbol:") &&
    !props.entry.id.startsWith("line:");
  const splitLabel = () => {
    const label = props.entry.label;
    if (!isFileEntry()) return { primary: label, secondary: "" };
    const slash = label.lastIndexOf("/");
    if (slash <= 0) return { primary: label, secondary: "" };
    return { primary: label.slice(slash + 1), secondary: label.slice(0, slash) };
  };
  const row = (
    <View style={{ height: 38, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 10 }}>
      <View
        style={{
          width: 22,
          height: 22,
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        }}
      >
        <Icon name={paletteItemIcon(props.entry)} size={15} opacity={0.85} />
      </View>
      <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "baseline", gap: 8 }}>
        <HighlightedLabel text={splitLabel().primary} />
        <If when={!!splitLabel().secondary}>
          <HighlightedLabel text={splitLabel().secondary} muted />
        </If>
      </View>
      <If when={props.entry.shortcutLabel}>
        <PaletteKey label={props.entry.shortcutLabel ?? ""} />
      </If>
    </View>
  );
  return (
    <If when={pluginItems().length > 0} else={row}>
      <ContextMenu
        trigger={row}
        popupStyle={{
          minWidth: 190,
          padding: 4,
          borderRadius: M.islandRadius,
          borderWidth: 1,
          borderColor: T.borderStrong,
          backgroundColor: T.popup,
          boxShadow: T.shadowMenu,
        }}
      >
        <Each of={pluginItems()} key={(item) => `${item.pluginId}:${item.command}`}>
          {(item) => (
            <MenuItem
              onSelect={() => void runPluginCommand(item().pluginId, item().command, item().arg)}
              style={{ height: 26, paddingHorizontal: 8, borderRadius: M.controlRadius, cursor: "pointer" }}
              hoverStyle={{ backgroundColor: T.hover }}
              focusStyle={{ backgroundColor: T.hover }}
              accessibilityLabel={item().label}
            >
              <Text style={{ color: T.fg, fontSize: M.small, fontFamily: T.ui, numberOfLines: 1 }}>
                {item().label}
              </Text>
            </MenuItem>
          )}
        </Each>
      </ContextMenu>
    </If>
  );
}

export function SearchEverywhereDialog() {
  const mobile = () => windowSize().width < 760;
  const heading = () => {
    switch (paletteMode()) {
      case "text": return "Find in Files";
      case "recent": return "Recent Files";
      case "actions": return "Find Action";
      case "everywhere": return "Search Everywhere";
      case "classes": return "Go to Class";
      case "symbols": return "Go to Symbol";
      case "line": return "Go to Line";
      default: return "Go to File";
    }
  };
  const emptyTitle = () => {
    if (paletteQuery().trim()) return "No matches";
    switch (paletteMode()) {
      case "actions": return "Type to find an action";
      case "line": return "Type a line number";
      case "text": return "Type to search the project";
      case "files": return "Type a file name";
      case "recent": return "No recent files";
      case "classes": return "Type a class name";
      case "symbols": return "Type a symbol name";
      default: return "Type to search";
    }
  };
  const emptyHint = () => {
    if (paletteQuery().trim()) {
      return `Try a shorter query, or find an action with ${shortcutLabel("mod+shift+a")}.`;
    }
    switch (paletteMode()) {
      case "actions": return "Match an action by name or keyword.";
      case "text": return "Search text in project files.";
      case "files": return "Match a file by name or path.";
      case "recent": return "Files you open join this list.";
      case "classes": return "Search types in the project.";
      case "symbols": return "Search symbols in the project.";
      case "line": return "Enter a line number to jump there.";
      default: return "Search files, symbols and actions.";
    }
  };
  return (
    <Dialog
      open={paletteOpen()}
      animation="fade"
      accessibilityLabel="Search Everywhere"
      onOpenChange={(event) => {
        if (!event.open) {
          paletteOpen.set(false);
          cancelPaletteRequest();
        }
      }}
      backdropStyle={{ backgroundColor: T.scrim }}
      style={{
        width: mobile() ? "94%" : 720,
        maxWidth: "94%",
        height: mobile() ? Math.min(620, windowSize().height - 96) : 540,
        margin: "auto",
        borderRadius: 12,
        borderWidth: 1,
        borderColor: T.borderStrong,
        backgroundColor: T.island,
        overflow: "hidden",
        boxShadow: T.shadowDialog,
      }}
    >
      <View style={{ flex: 1, minHeight: 0, backgroundColor: T.island }}>
        <View
          style={{
            height: 42,
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            paddingHorizontal: 13,
            borderBottomWidth: 1,
            borderBottomColor: T.border,
            backgroundColor: T.elev,
          }}
        >
          <Icon name="tw-find" size={15} opacity={0.75} />
          <Text style={{ flex: 1, color: T.fgStrong, fontSize: fs(13), fontWeight: "600", fontFamily: T.ui }}>
            {heading()}
          </Text>
          <IconButton icon="close" label="Close search" size={13} style={{ width: 26, height: 26 }} onPress={() => { paletteOpen.set(false); cancelPaletteRequest(); }} />
        </View>
        <Command
          items={paletteItems()}
          query={paletteQuery()}
          onQueryChange={({ query }) => onPaletteQuery(query)}
          filterable={false}
          autoFocus
          loading={paletteLoading()}
          onSelect={({ id }) => void choosePalette(id)}
          onCancel={() => {
            paletteOpen.set(false);
            cancelPaletteRequest();
          }}
          placeholder={
            paletteMode() === "text"
              ? "Search the project…"
              : paletteMode() === "recent"
                ? "Filter recent files…"
                : paletteMode() === "actions"
                  ? "Type an action…"
                  : paletteMode() === "everywhere"
                    ? "Search files, symbols and actions…"
                    : paletteMode() === "classes"
                      ? "Class name…"
                      : paletteMode() === "symbols"
                        ? "Symbol name…"
                        : paletteMode() === "line"
                          ? "Line number…"
                          : "Search files by name…"
          }
          searchPrefix={<Icon name="tw-find" size={16} opacity={0.65} />}
          style={{ flex: 1, minHeight: 0, backgroundColor: T.island }}
          searchBarStyle={{
            height: 50,
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            paddingHorizontal: 14,
            borderBottomWidth: 1,
            borderBottomColor: T.border,
            backgroundColor: T.island,
          }}
          searchStyle={{
            flex: 1,
            minWidth: 0,
            height: 34,
            borderWidth: 0,
            backgroundColor: "transparent",
            color: T.fgStrong,
            fontSize: fs(15),
            fontFamily: T.ui,
            placeholderColor: T.faint,
          }}
          listStyle={{ flex: 1, minHeight: 0, backgroundColor: T.island, paddingVertical: 4 }}
          itemStyle={{ height: 38, padding: 0 }}
          itemClass={isDark() ? "rounded-md mx-1.5 hover:bg-[#2e2f30] focus:bg-[#2a4371]" : "rounded-md mx-1.5 hover:bg-[#ededed] focus:bg-[#d0dffe]"}
          groupStyle={{ height: fs(26), fontSize: M.tiny, fontFamily: T.ui, color: T.subtle, fontWeight: "500" }}
          renderItem={(entry: CommandEntry) => <PaletteItemRow entry={entry} />}
          renderGroup={(group: CommandGroup) => (
            <View style={{ height: fs(26), flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingTop: 4 }}>
              <Text style={{ color: T.muted, fontSize: M.tiny, fontWeight: "500", fontFamily: T.ui }}>
                {group.heading}
              </Text>
            </View>
          )}
          footer={
            <View style={{ height: 34, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, borderTopWidth: 1, borderTopColor: T.border, backgroundColor: T.elev }}>
              <Text style={{ flex: 1, minWidth: 0, color: T.subtle, fontSize: fs(10), fontFamily: T.ui, numberOfLines: 1 }}>
                {paletteSummary() || (paletteLoading() ? "Searching…" : "Type to search")}
              </Text>
              <PaletteKey label="↑↓" />
              <PaletteKey label="Enter" />
              <PaletteKey label="Esc" />
            </View>
          }
          empty={
            <View style={{ padding: 28, alignItems: "center", gap: 7 }}>
              <View style={{ width: 42, height: 42, borderRadius: 21, alignItems: "center", justifyContent: "center", backgroundColor: T.elev, borderWidth: 1, borderColor: T.border }}>
                <Icon name="tw-find" size={20} opacity={0.6} />
              </View>
              <Text style={{ color: T.fgStrong, fontSize: fs(13), fontWeight: "600", fontFamily: T.ui }}>{emptyTitle()}</Text>
              <Text style={{ color: T.faint, fontSize: fs(11), fontFamily: T.ui }}>{emptyHint()}</Text>
            </View>
          }
        />
      </View>
    </Dialog>
  );
}

type FileTemplateDecl = {
  id: string;
  name: string;
  extension: string;
  body: string;
  fileName?: string | null;
  variables?: Array<{ name: string; prompt: string }>;
};

export function NewEntryDialog() {
  const base = () => selectedDir() ?? project()?.root ?? "";
  const kind = () => newEntryKind();
  effect(() => {
    if (!newEntryOpen()) {
      newEntryTemplate.set("");
      newEntryTemplateBody.set(null);
      newEntryError.set("");
    }
  });
  const templates = (): Array<FileTemplateDecl & { pluginId: string }> =>
    (pluginSnapshot()?.ui ?? [])
      .filter((entry) => entry.point === "fileTemplates")
      .map((entry) => ({
        ...(entry.decl as FileTemplateDecl),
        pluginId: entry.pluginId ?? entry.plugin_id ?? "",
      }));
  const chooseTemplate = (template: FileTemplateDecl) => {
    newEntryKind.set("file");
    newEntryError.set("");
    newEntryTemplate.set(template.id);
    newEntryTemplateBody.set(template.body);
    if (!newEntryName().trim()) {
      newEntryName.set(template.fileName || `untitled.${template.extension || "txt"}`);
    }
  };
  return (
    <Dialog
      open={newEntryOpen()}
      animation="fade"
      accessibilityLabel="New File or Folder"
      onOpenChange={(event) => {
        if (!event.open) {
          newEntryOpen.set(false);
          newEntryTemplate.set("");
          newEntryTemplateBody.set(null);
          newEntryError.set("");
        }
      }}
      backdropStyle={{ backgroundColor: T.scrim }}
      style={{
        width: 440,
        maxWidth: "92%",
        margin: "auto",
        borderRadius: M.islandRadius,
        borderWidth: 1,
        borderColor: T.borderStrong,
        backgroundColor: T.popup,
        overflow: "hidden",
        boxShadow: T.shadowDialog,
      }}
    >
      <View style={{ padding: 20, gap: 10 }}>
        <Text style={{ color: T.fgStrong, fontSize: fs(15), fontWeight: "600", fontFamily: T.ui }}>
          New {kind() === "dir" ? "Folder" : "File"}
        </Text>
        <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui, numberOfLines: 1 }}>
          In {relativePath(base()) || base()}
        </Text>
        <View style={{ flexDirection: "row", gap: 6 }}>
          <Choice
            label="File"
            active={kind() === "file"}
            onPress={() => {
              newEntryKind.set("file");
              newEntryError.set("");
              newEntryTemplate.set("");
              newEntryTemplateBody.set(null);
            }}
          />
          <Choice
            label="Folder"
            active={kind() === "dir"}
            onPress={() => {
              newEntryKind.set("dir");
              newEntryError.set("");
              newEntryTemplate.set("");
              newEntryTemplateBody.set(null);
            }}
          />
        </View>
        <If when={kind() === "file" && templates().length > 0}>
          <View style={{ gap: 3 }}>
            <Text style={{ color: T.subtle, fontSize: M.tiny, fontWeight: "700", fontFamily: T.ui }}>
              TEMPLATES
            </Text>
            <Scroll style={{ maxHeight: 94 }}>
              <View style={{ gap: 1 }}>
                <Each of={templates()} key={(template) => `${template.pluginId}:${template.id}`}>
                  {(template) => (
                    <Button
                      onPress={() => chooseTemplate(template())}
                      style={{
                        minHeight: 26,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                        paddingHorizontal: 7,
                        borderRadius: M.controlRadius,
                        backgroundColor: newEntryTemplate() === template().id ? T.selected : "transparent",
                        cursor: "pointer",
                      }}
                      hoverStyle={{ backgroundColor: T.hover }}
                      focusVisibleStyle={focusRing}
                      accessibilityLabel={`New from template ${template().name}`}
                    >
                      <Icon name={fileIcon(`${template().fileName || `x.${template().extension}`}`)} size={13} />
                      <Text style={{ flex: 1, color: T.fg, fontSize: M.small, fontFamily: T.ui, numberOfLines: 1 }}>
                        {template().name}
                      </Text>
                      <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.mono }}>
                        {template().extension ? `.${template().extension}` : ""}
                      </Text>
                    </Button>
                  )}
                </Each>
              </View>
            </Scroll>
          </View>
        </If>
        <Input autoCorrect={false}
          value={newEntryName()}
          onChange={({ value }) => {
            newEntryName.set(value);
            newEntryError.set("");
          }}
          onSubmit={() => void createEntry()}
          accessibilityLabel={kind() === "dir" ? "Folder name" : "File name"}
          placeholder={kind() === "dir" ? "folder-name" : "file-name.ts"}
          autoFocus
          autoComplete="off"
          style={{
            height: 30,
            paddingHorizontal: 9,
            borderRadius: M.controlRadius,
            borderWidth: 1,
            borderColor: newEntryError() ? T.danger : T.borderStrong,
            backgroundColor: T.island,
            color: T.fg,
            fontSize: M.ui,
            fontFamily: T.ui,
            placeholderColor: T.faint,
          }}
          focusStyle={{ borderColor: newEntryError() ? T.danger : T.accent }}
        />
        <If when={!!newEntryError()}>
          <Text style={{ color: T.danger, fontSize: M.small, fontFamily: T.ui }}>{newEntryError()}</Text>
        </If>
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 2 }}>
          <Button
            onPress={() => newEntryOpen.set(false)}
            style={[S.button, { height: 28 }]}
            hoverStyle={S.buttonHover}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Cancel"
          >
            <Text style={S.ghostLabel}>Cancel</Text>
          </Button>
          <Button
            onPress={() => void createEntry()}
            disabled={!newEntryName().trim()}
            style={{
              height: 28,
              paddingHorizontal: 14,
              borderRadius: M.controlRadius,
              backgroundColor: T.accent,
              cursor: "pointer",
            }}
            hoverStyle={{ filter: "brightness(1.08)" }}
            disabledStyle={disabled}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Create"
          >
            <Text style={{ color: T.onAccent, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>
              Create
            </Text>
          </Button>
        </View>
      </View>
    </Dialog>
  );
}

export function UnsavedChangesDialog() {
  return (
    <Dialog
      open={pendingClose() !== null}
      animation="fade"
      accessibilityLabel="Unsaved changes"
      onOpenChange={(event) => {
        if (!event.open) pendingClose.set(null);
      }}
      backdropStyle={{ backgroundColor: T.scrim }}
      style={{
        width: 460,
        maxWidth: "92%",
        margin: "auto",
        borderRadius: M.islandRadius,
        borderWidth: 1,
        borderColor: T.borderStrong,
        backgroundColor: T.popup,
        overflow: "hidden",
        boxShadow: T.shadowDialog,
      }}
    >
      <View style={{ padding: 20, gap: 12 }}>
        <Text style={{ color: T.fgStrong, fontSize: fs(15), fontWeight: "600", fontFamily: T.ui }}>
          Unsaved Changes
        </Text>
        <Text style={{ color: T.muted, fontSize: M.ui, lineHeight: fs(19), fontFamily: T.ui }}>
          Save changes to {pendingClose()?.name ?? "this file"} before closing it?
        </Text>
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 4 }}>
          <Button
            onPress={() => pendingClose.set(null)}
            style={[S.button, { height: 28 }]}
            hoverStyle={S.buttonHover}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Cancel"
          >
            <Text style={S.ghostLabel}>Cancel</Text>
          </Button>
          <Button
            onPress={() => void discardAndClosePending()}
            style={[S.button, { height: 28 }]}
            hoverStyle={S.buttonHover}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Discard"
          >
            <Text style={[S.buttonLabel, { color: T.danger }]}>Discard</Text>
          </Button>
          <Button
            onPress={() => void saveAndClosePending()}
            style={{
              height: 28,
              paddingHorizontal: 14,
              borderRadius: M.controlRadius,
              backgroundColor: T.accent,
              cursor: "pointer",
            }}
            hoverStyle={{ filter: "brightness(1.08)" }}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Save"
          >
            <Text style={{ color: T.onAccent, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>Save</Text>
          </Button>
        </View>
      </View>
    </Dialog>
  );
}

let lastShiftAt = 0;

export function App() {
  // Double Shift must work even when a click leaves the editor on the body
  // (native inputs and the editor do not always keep a focusable child).
  effect(() => {
    const doc = (globalThis as unknown as { document?: { addEventListener: Function; removeEventListener: Function } })
      .document;
    if (!doc) return;
    const onKeyDown = (event: { key: string; repeat: boolean; target?: unknown }): void => {
      if (event.key !== "Shift" || event.repeat) {
        lastShiftAt = 0;
        return;
      }
      const now = Date.now();
      if (now - lastShiftAt >= 350) {
        lastShiftAt = now;
        return;
      }
      lastShiftAt = 0;
      if (!paletteOpen()) openPalette("everywhere");
    };
    doc.addEventListener("keydown", onKeyDown, true);
    return () => doc.removeEventListener("keydown", onKeyDown, true);
  });
  // The Agents tool window and its tabs follow the open project's sessions.
  effect(() => {
    void connectAgents();
  });
  effect(() => {
    project();
    void refreshPlugins();
  });
  effect(() => {
    pluginSnapshot();
    void refreshPluginIcons();
    setCustomEditorResolver((path) => {
      const editor = customEditorFor(path);
      return editor
        ? { pluginId: editor.pluginId, view: editor.id, title: editor.title, layout: editor.layout }
        : null;
    });
  });
  const mobile = () => windowSize().width < 760;
  const leftRoom = () => windowSize().width >= 760;
  const rightRoom = () => windowSize().width >= 860;
  const leftOpen = () => leftRoom() && slotVisible().left && toolsFor("left").length > 0;
  const rightOpen = () => rightRoom() && slotVisible().right && toolsFor("right").length > 0;
  const bottomOpen = () => slotVisible().bottom && toolsFor("bottom").length > 0;
  return (
    <View
      style={frameStyle()}
      onKeyDown={(event) => {
        if (event.key !== "Shift" || event.repeat) {
          lastShiftAt = 0;
          return;
        }
        const now = Date.now();
        if (now - lastShiftAt >= 350) {
          lastShiftAt = now;
          return;
        }
        lastShiftAt = 0;
        if (!paletteOpen()) openPalette("everywhere");
      }}
      onMouseMove={(event) => {
        if (dockingDrag()) moveDockDrag(event.pagePosition);
        else moveResize(event.pagePosition);
      }}
      onMouseUp={() => {
        if (dockingDrag()) endDockDrag();
        else endResize();
      }}
      onMouseLeave={() => {
        if (resizing()) endResize();
        if (dockingDrag()) cancelDockDrag();
      }}
    >
      <Head title="Atoll — nsh workbench" description="Atoll, built with nsh" lang="en" />
      <If when={mobile()}>
        <CrashBoundary label="Workbench">
          <MobileShell />
        </CrashBoundary>
      </If>
      <If when={!mobile()}>
        <TitleBar />
        <ConnectionBanner onOpenServerSettings={() => void openSettings("server")} />
        <View style={{ flex: 1, minHeight: 0, flexDirection: "row" }}>
          <LeftStripe />
          <If when={leftOpen()}>
            <LeftPanel />
            <ResizeHandle side="left" />
          </If>
          <View style={{ flex: 1, minWidth: 0, minHeight: 0, flexDirection: "column" }}>
            <CrashBoundary label="Editor">
              <EditorIsland />
            </CrashBoundary>
            <If when={bottomOpen()}>
              <ResizeHandle side="bottom" />
              <View style={{ height: bottomSize(), flexShrink: 0 }}>
                <BottomPanel />
              </View>
            </If>
          </View>
          <If when={rightOpen()}>
            <ResizeHandle side="right" />
            <RightPanel />
          </If>
          <RightStripe />
        </View>
        <StatusBar />
        <DockZones />
        <If when={resizing() || dockingDrag()?.active}>
          <View
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              width: "100%",
              height: "100%",
              zIndex: 50,
              cursor: resizing() ? (resizing() === "bottom" ? "row-resize" : "col-resize") : "grabbing",
            }}
          />
        </If>
      </If>
      <CrashBoundary label="Plugin overlays" compact>
        <PluginOverlays />
      </CrashBoundary>
      <ToastHost />
      <OpenProjectDialog />
      <ProjectFolderPicker />
      <UnsavedChangesDialog />
      <SearchEverywhereDialog />
      <ReplaceDialog />
      <StashDropDialog />
      <NewEntryDialog />
      <SettingsSurface />
      <TaskCenter />
      <BlameDialog />
      <LocationChooserDialog />
      <LspCodeActionMenu />
      <LspRefactorDialogs />
      <LanguageServerPrompt />
      <PluginConsentDialog />
      <PluginPromptDialog />
      <CrashBoundary label="Plugin dialogs" compact>
        <PluginDialogs />
      </CrashBoundary>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Boot & reconnection
// ---------------------------------------------------------------------------

rpc.onStatus = (status) => {
  connection.set(status);
};

rpc.onLatency = (ms) => {
  connectionLatencyMs.set(ms);
};

rpc.on("superseded", () => {
  notifySocketSuperseded();
});

rpc.on("ide", (payload) => {
  const event = payload as { type?: string };
  if (!event || typeof event.type !== "string") return;
  if (event.type === "fsChanged") scheduleTreeRefresh();
});

let updatesCheckedOnce = false;

async function connectWorkbench(options: { quiet: boolean }) {
  const outcome = await boot(options);
  if (outcome.ok) {
    // Reattach agent subscriptions after boot has adopted/reopened the project
    // so a restarted server has the project open before agent_subscribe runs.
    resetAgentSubscription();
    void connectAgents();
    void loadWorkbenchSettings();
    void ensureLspToolsLoaded();
    void refreshPlugins();
    if (!updatesCheckedOnce) {
      updatesCheckedOnce = true;
      checkForUpdatesQuietly();
    }
  }
  return outcome;
}

installReconnectController({
  connect: connectWorkbench,
  probe: (timeoutMs) => rpc.probe(timeoutMs),
  getTargetUrl: () => rpc.connectedUrl,
  getStatus: () => rpc.status,
  showNotice,
  dismissNotice,
  setSuspended: (suspended) => rpc.setSuspended(suspended),
});

rpc.onClose((info) => {
  notifySocketClosed(info);
});

installCommands();

initLsp();
initFileEvents();
initPluginEvents();
void loadThemeMode();
void loadKeymapPreset();
void loadLayout();
void loadToolLayout();
mount(App);
void startInitialConnect();
