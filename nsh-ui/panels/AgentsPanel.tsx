// The Agents tool window: the session list, and nothing else. A session opens
// as a tab in the editor island (`openAgentSession`), so the conversation has
// the editor's width and this stays a scannable list of what needs the user.
import { Scroll, Text, View, signal } from "nsh";
import { Dialog, Input, Menu, MenuSeparator } from "nsh/base";
import { MenuItem } from "../ui-menu-item";
import { Button } from "../ui-button";
import { Icon, IconButton, TooltipHint } from "../ui";
import { M, T, disabled, focusRing, fs } from "../theme";
import type { AgentTask } from "../types";
import {
  agentAge,
  agentError,
  agentGroupLabel,
  agentLoaded,
  agentModel,
  agentProviderName,
  agentStatusColor,
  agentTasks,
  filterAgentTimeGroups,
  agentCollapsedGroups,
  toggleAgentGroup,
  agentUnread,
  archiveAgentTask,
  deleteAgentTask,
  isAgentBusy,
  isAgentInterrupted,
  openAgentSession,
  renameAgentTask,
  unarchiveAgentTask,
} from "../agent";
import { activeAgentTask, openAgentHomeTab } from "../workbench";
import { shortcutLabel } from "../keymap-preset";

const query = signal("");
const renameTarget = signal<AgentTask | null>(null);
const renameDraft = signal("");
const deleteTarget = signal<AgentTask | null>(null);

const rowStyle = {
  height: 26,
  flexDirection: "row",
  alignItems: "center",
  gap: 6,
  paddingHorizontal: 6,
  borderRadius: M.rowRadius,
  cursor: "pointer",
} as const;

const menuItemStyle = {
  height: 30,
  flexDirection: "row",
  alignItems: "center",
  gap: 6,
  paddingHorizontal: 8,
  borderRadius: M.controlRadius,
  cursor: "pointer",
} as const;

function menuPopupStyle() {
  return {
  minWidth: 180,
  padding: 4,
  borderRadius: M.islandRadius,
  borderWidth: 1,
  get borderColor() {
    return T.borderStrong;
  },
  get backgroundColor() {
    return T.popup;
  },
  boxShadow: T.shadowMenu,
  };
}

function SessionMenu(props: { task: () => AgentTask; onOpen: () => void }) {
  const task = () => props.task();
  const archived = () => task().status === "archived";
  return (
    <Menu
      offset={4}
      placement="bottom"
      align="end"
      popupStyle={{ ...menuPopupStyle() }}
      trigger={
        <Button
          onPress={() => undefined}
          style={{
            width: 24,
            height: 24,
            marginRight: 4,
            borderRadius: 6,
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
          }}
          hoverStyle={{ backgroundColor: T.hover }}
          focusVisibleStyle={focusRing}
          accessibilityLabel={`Options for ${task().title}`}
        >
          <Icon name="more" size={13} opacity={0.75} />
        </Button>
      }
    >
      <MenuItem
        onSelect={props.onOpen}
        style={menuItemStyle}
        hoverStyle={{ backgroundColor: T.hover }}
        focusStyle={{ backgroundColor: T.hover }}
      >
        <Text style={{ flex: 1, color: T.fg, fontSize: M.small, fontFamily: T.ui }}>Open</Text>
      </MenuItem>
      <MenuItem
        onSelect={() => {
          renameDraft.set(task().title);
          renameTarget.set(task());
        }}
        style={menuItemStyle}
        hoverStyle={{ backgroundColor: T.hover }}
        focusStyle={{ backgroundColor: T.hover }}
      >
        <Text style={{ flex: 1, color: T.fg, fontSize: M.small, fontFamily: T.ui }}>Rename…</Text>
      </MenuItem>
      <MenuSeparator style={{ height: 1, marginVertical: 3, backgroundColor: T.border }} />
      <If when={archived()}>
        <MenuItem
          onSelect={() => void unarchiveAgentTask(task().id)}
          style={menuItemStyle}
          hoverStyle={{ backgroundColor: T.hover }}
          focusStyle={{ backgroundColor: T.hover }}
        >
          <Text style={{ flex: 1, color: T.fg, fontSize: M.small, fontFamily: T.ui }}>Unarchive</Text>
        </MenuItem>
      </If>
      <If when={!archived()}>
        <MenuItem
          onSelect={() => void archiveAgentTask(task().id)}
          disabled={isAgentBusy(task())}
          style={menuItemStyle}
          hoverStyle={{ backgroundColor: T.hover }}
          focusStyle={{ backgroundColor: T.hover }}
          disabledStyle={disabled}
        >
          <Text style={{ flex: 1, color: T.fg, fontSize: M.small, fontFamily: T.ui }}>Archive</Text>
        </MenuItem>
      </If>
      <MenuItem
        destructive
        onSelect={() => deleteTarget.set(task())}
        disabled={isAgentBusy(task())}
        style={menuItemStyle}
        hoverStyle={{ backgroundColor: T.hover }}
        focusStyle={{ backgroundColor: T.hover }}
        disabledStyle={disabled}
      >
        <Text style={{ flex: 1, color: T.danger, fontSize: M.small, fontFamily: T.ui }}>Delete…</Text>
      </MenuItem>
    </Menu>
  );
}

function SessionRow(props: { task: () => AgentTask; onOpen: () => void }) {
  const task = () => props.task();
  const selected = () => activeAgentTask() === task().id;
  const unread = () => !!agentUnread()[task().id];
  const detail = () => (isAgentInterrupted(task()) ? "Interrupted" : task().status === "limited" ? "Usage limit" : "");
  const detailColor = () => (isAgentInterrupted(task()) ? T.warning : T.danger);
  const meta = () => {
    const model = agentModel(task());
    const provider = agentProviderName(task().provider);
    return model ? `${provider} · ${model}` : provider;
  };
  const tooltip = () => {
    const parts = [task().title];
    const model = agentModel(task());
    if (model) parts.push(model);
    if (task().branch) parts.push(task().branch ?? "");
    return parts.join(" · ");
  };
  return (
    <View
      style={{
        minHeight: 46,
        flexDirection: "row",
        alignItems: "center",
        borderRadius: 7,
        backgroundColor: selected() ? T.selected : "transparent",
      }}
    >
      <Button
        onPress={props.onOpen}
        style={{
          flex: 1,
          minWidth: 0,
          minHeight: 46,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingLeft: 8,
          paddingRight: 2,
          paddingVertical: 5,
          borderRadius: 7,
          cursor: "pointer",
        }}
        hoverStyle={{ backgroundColor: selected() ? T.selectedStrong : T.hover }}
        focusVisibleStyle={focusRing}
        accessibilityLabel={`${task().title}, ${agentGroupLabel(task())}`}
        accessibilityHint="Opens the conversation in the editor"
      >
        <View style={{ width: 14, alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: agentStatusColor(task()) }} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text
              style={{
                flex: 1,
                minWidth: 0,
                color: unread() || selected() ? T.fgStrong : T.fg,
                fontSize: M.ui,
                fontWeight: unread() || selected() ? "600" : "400",
                fontFamily: T.ui,
                numberOfLines: 1,
              }}
              tooltip={<TooltipHint text={tooltip()} />}
            >
              {task().title}
            </Text>
            <If when={unread() && !selected()}>
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: T.accent, flexShrink: 0 }} />
            </If>
            <Text style={{ flexShrink: 0, color: T.faint, fontSize: fs(10), fontFamily: T.ui, numberOfLines: 1 }}>
              {agentAge(task().updatedMs ?? task().createdMs)}
            </Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <Text
              style={{
                flexShrink: 1,
                minWidth: 0,
                color: T.faint,
                fontSize: fs(10),
                fontFamily: T.ui,
                numberOfLines: 1,
              }}
            >
              {meta()}
            </Text>
            <If when={!!detail()}>
              <View
                style={{
                  height: 15,
                  paddingHorizontal: 5,
                  borderRadius: 4,
                  backgroundColor: T.elev,
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <Text style={{ color: detailColor(), fontSize: fs(9), fontWeight: "700", fontFamily: T.ui }}>{detail()}</Text>
              </View>
            </If>
          </View>
        </View>
      </Button>
      <SessionMenu task={task} onOpen={props.onOpen} />
    </View>
  );
}

function GroupHeader(props: { label: () => string; count: () => number; group: () => string }) {
  const collapsed = () => !!agentCollapsedGroups()[props.group()];
  return (
    <Button
      onPress={() => toggleAgentGroup(props.group())}
      style={{
        height: 28,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        marginTop: 6,
        paddingHorizontal: 8,
        borderRadius: 6,
        cursor: "pointer",
      }}
      hoverStyle={{ backgroundColor: T.hover }}
      focusVisibleStyle={focusRing}
      accessibilityLabel={`${props.label()}, ${props.count()} session${props.count() === 1 ? "" : "s"}`}
      accessibilityHint={collapsed() ? "Shows the group" : "Hides the group"}
    >
      <Icon name={collapsed() ? "chevron-right" : "chevron-down"} size={10} opacity={0.6} />
      <Text
        style={{
          flex: 1,
          minWidth: 0,
          color: T.subtle,
          fontSize: fs(10),
          fontWeight: "700",
          fontFamily: T.ui,
          numberOfLines: 1,
        }}
      >
        {props.label().toUpperCase()}
      </Text>
      <View
        style={{
          minWidth: 18,
          height: 16,
          paddingHorizontal: 5,
          borderRadius: 8,
          backgroundColor: T.elev,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text style={{ color: T.faint, fontSize: fs(10), fontFamily: T.mono }}>{props.count()}</Text>
      </View>
    </Button>
  );
}

export function AgentsPanel(props: { onOpen?: (task: AgentTask) => void; onNewTask?: () => void } = {}) {
  const groups = () => filterAgentTimeGroups(query());
  const anySessions = () => Object.keys(agentTasks()).length > 0;
  return (
    <View style={{ flex: 1, minHeight: 0, flexDirection: "column" }}>
      <If when={anySessions()}>
        <View style={{ paddingHorizontal: 8, paddingTop: 0, paddingBottom: 6 }}>
          <View
            style={{
              height: 30,
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              paddingHorizontal: 8,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: T.border,
              backgroundColor: T.elev,
            }}
          >
            <Icon name="tw-find" size={13} opacity={0.6} />
            <Input autoCorrect={false}
              value={query()}
              onChange={({ value }) => query.set(value)}
              accessibilityLabel="Search sessions"
              placeholder="Search sessions"
              autoComplete="off"
              style={{
                flex: 1,
                minWidth: 0,
                height: 26,
                paddingHorizontal: 0,
                borderWidth: 0,
                backgroundColor: "transparent",
                color: T.fg,
                fontSize: M.small,
                fontFamily: T.ui,
                placeholderColor: T.faint,
              }}
              focusStyle={{ borderColor: "transparent" }}
            />
            <If when={!!query()}>
              <IconButton
                icon="close"
                label="Clear search"
                size={11}
                style={{ width: 20, height: 20 }}
                onPress={() => query.set("")}
              />
            </If>
          </View>
        </View>
      </If>
      <Scroll
        style={{ flex: 1, minHeight: 0 }}
        contentStyle={{ paddingHorizontal: 6, paddingBottom: 10, paddingTop: anySessions() ? 0 : 8 }}
      >
        <If when={!!agentError()}>
          <View
            style={{
              margin: 6,
              padding: 10,
              gap: 3,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: T.dangerBorder,
              backgroundColor: T.dangerSurface,
            }}
          >
            <Text style={{ color: T.danger, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>
              Cannot load sessions
            </Text>
            <Text style={{ color: T.muted, fontSize: M.tiny, lineHeight: fs(16), fontFamily: T.ui }}>{agentError()}</Text>
          </View>
        </If>
        <If when={!agentError()}>
          <If when={!agentLoaded()}>
            <Text style={{ padding: 10, color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Loading sessions…</Text>
          </If>
          <If when={agentLoaded() && groups().length === 0}>
            <View style={{ paddingTop: 36, paddingHorizontal: 12, alignItems: "center", gap: 10 }}>
              <View
                style={{
                  width: 44,
                  height: 44,
                  borderRadius: 22,
                  backgroundColor: T.elev,
                  borderWidth: 1,
                  borderColor: T.border,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Icon name={query().trim() ? "tw-find" : "tw-agents"} size={20} opacity={0.65} />
              </View>
              <If when={query().trim()}>
                <Text style={{ color: T.fgStrong, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>
                  No matching sessions
                </Text>
                <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui, textAlign: "center" }}>
                  Try a different title or agent.
                </Text>
              </If>
              <If when={!query().trim()}>
                <Text style={{ color: T.fgStrong, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>
                  No agent sessions yet
                </Text>
                <Text
                  style={{
                    color: T.muted,
                    fontSize: M.tiny,
                    lineHeight: fs(17),
                    fontFamily: T.ui,
                    textAlign: "center",
                  }}
                >
                  Start a task with a coding agent and its session appears here.
                </Text>
                <Button
                  onPress={() => (props.onNewTask ? props.onNewTask() : openAgentHomeTab())}
                  style={{
                    height: 28,
                    paddingHorizontal: 12,
                    borderRadius: 6,
                    backgroundColor: T.accent,
                    cursor: "pointer",
                  }}
                  hoverStyle={{ filter: "brightness(1.08)" }}
                  focusVisibleStyle={focusRing}
                  accessibilityLabel="New Agent Task"
                >
                  <Text style={{ color: T.onAccent, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>
                    New Agent Task
                  </Text>
                </Button>
                <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>{shortcutLabel("mod+alt+a")}</Text>
              </If>
            </View>
          </If>
          <Each of={groups()} key={(group) => group.key}>
            {(group) => (
              <View>
                <GroupHeader
                  label={() => group().label}
                  count={() => group().tasks.length}
                  group={() => group().key}
                />
                <If when={!agentCollapsedGroups()[group().key] || !!query().trim()}>
                  <Each of={group().tasks} key={(task) => task.id}>
                    {(task) => (
                      <SessionRow
                        task={task}
                        onOpen={() => {
                          if (props.onOpen) props.onOpen(task());
                          else openAgentSession(task().id);
                        }}
                      />
                    )}
                  </Each>
                </If>
              </View>
            )}
          </Each>
        </If>
      </Scroll>
      <RenameDialog />
      <DeleteDialog />
    </View>
  );
}

function RenameDialog() {
  const target = () => renameTarget();
  const apply = () => {
    const task = target();
    if (task) void renameAgentTask(task.id, renameDraft());
    renameTarget.set(null);
  };
  return (
    <Dialog
      open={target() !== null}
      animation="fade"
      accessibilityLabel="Rename agent task"
      onOpenChange={(event) => {
        if (!event.open) renameTarget.set(null);
      }}
      backdropStyle={{ backgroundColor: T.scrim }}
      style={{
        width: 420,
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
      <View style={{ padding: 16, gap: 10 }}>
        <Text style={{ color: T.fgStrong, fontSize: M.ui, fontWeight: "600", fontFamily: T.ui }}>
          Rename Agent Task
        </Text>
        <Input autoCorrect={false}
          value={renameDraft()}
          onChange={({ value }) => renameDraft.set(value)}
          onSubmit={apply}
          accessibilityLabel="Agent task name"
          autoFocus
          autoComplete="off"
          style={{
            height: 28,
            paddingHorizontal: 8,
            borderRadius: M.controlRadius,
            borderWidth: 1,
            borderColor: T.borderStrong,
            backgroundColor: T.island,
            color: T.fg,
            fontSize: M.ui,
            fontFamily: T.ui,
          }}
          focusStyle={{ borderColor: T.accent }}
        />
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
          <Button
            onPress={() => renameTarget.set(null)}
            style={[menuItemStyle, { height: 28, paddingHorizontal: 12 }]}
            hoverStyle={{ backgroundColor: T.hover }}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Cancel"
          >
            <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Cancel</Text>
          </Button>
          <Button
            onPress={apply}
            style={{
              height: 28,
              paddingHorizontal: 14,
              borderRadius: M.controlRadius,
              backgroundColor: T.accent,
              cursor: "pointer",
            }}
            hoverStyle={{ filter: "brightness(1.08)" }}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Rename"
          >
            <Text style={{ color: T.onAccent, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>Rename</Text>
          </Button>
        </View>
      </View>
    </Dialog>
  );
}

function DeleteDialog() {
  const target = () => deleteTarget();
  return (
    <Dialog
      open={target() !== null}
      animation="fade"
      accessibilityLabel="Delete agent task"
      onOpenChange={(event) => {
        if (!event.open) deleteTarget.set(null);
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
      <View style={{ padding: 16, gap: 10 }}>
        <Text style={{ color: T.fgStrong, fontSize: M.ui, fontWeight: "600", fontFamily: T.ui }}>
          Delete Agent Task
        </Text>
        <Text style={{ color: T.muted, fontSize: M.small, lineHeight: fs(18), fontFamily: T.ui }}>
          {target()?.isolation === "worktree"
            ? `Delete “${target()?.title ?? ""}” and its worktree? The branch and the files it changed outside the worktree are kept.`
            : `Delete “${target()?.title ?? ""}”? The files it changed are kept.`}
        </Text>
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
          <Button
            onPress={() => deleteTarget.set(null)}
            style={[menuItemStyle, { height: 28, paddingHorizontal: 12 }]}
            hoverStyle={{ backgroundColor: T.hover }}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Cancel"
          >
            <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Cancel</Text>
          </Button>
          <Button
            onPress={() => {
              const task = target();
              if (task) void deleteAgentTask(task.id, task.isolation === "worktree");
              deleteTarget.set(null);
            }}
            style={{
              height: 28,
              paddingHorizontal: 14,
              borderRadius: M.controlRadius,
              backgroundColor: T.danger,
              cursor: "pointer",
            }}
            hoverStyle={{ filter: "brightness(1.08)" }}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Delete"
          >
            <Text style={{ color: T.onAccent, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>Delete</Text>
          </Button>
        </View>
      </View>
    </Dialog>
  );
}
