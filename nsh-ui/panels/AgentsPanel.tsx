// The Agents tool window: the session list, and nothing else. A session opens
// as a tab in the editor island (`openAgentSession`), so the conversation has
// the editor's width and this stays a scannable list of what needs the user.
import { Scroll, Text, View, signal } from "nsh";
import { Dialog, Input, Menu, MenuSeparator } from "nsh/base";
import { MenuItem } from "../ui-menu-item";
import { Button } from "../ui-button";
import { Icon, TooltipHint } from "../ui";
import { M, T, disabled, focusRing } from "../theme";
import type { AgentTask } from "../types";
import {
  agentAge,
  agentError,
  agentGroupLabel,
  agentLoaded,
  agentModel,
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
  height: 26,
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
            width: 20,
            height: 20,
            marginRight: 2,
            borderRadius: M.controlRadius,
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
          }}
          hoverStyle={{ backgroundColor: T.stripeHover }}
          focusVisibleStyle={focusRing}
          accessibilityLabel={`Options for ${task().title}`}
        >
          <Icon name="more" size={12} />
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
  // The group already says what most rows need; only a state that differs from
  // it (an interrupted session among the ready ones) is spelled out.
  const detail = () => (isAgentInterrupted(task()) ? "Interrupted" : task().status === "limited" ? "Usage limit" : "");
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
        height: M.row,
        flexDirection: "row",
        alignItems: "center",
        borderRadius: M.rowRadius,
        backgroundColor: selected() ? T.selected : "transparent",
      }}
    >
      <Button
        onPress={props.onOpen}
        style={{
          flex: 1,
          minWidth: 0,
          height: M.row,
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingLeft: 6,
          paddingRight: 2,
          borderRadius: M.rowRadius,
          cursor: "pointer",
        }}
        hoverStyle={{ backgroundColor: selected() ? T.selectedStrong : T.hover }}
        focusVisibleStyle={focusRing}
        accessibilityLabel={`${task().title}, ${agentGroupLabel(task())}`}
        accessibilityHint="Opens the conversation in the editor"
      >
        <View style={{ width: 10, alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: agentStatusColor(task()) }} />
        </View>
        <Text
          style={{
            flex: 1,
            minWidth: 0,
            color: unread() || selected() ? T.fgStrong : T.fg,
            fontSize: M.ui,
            fontWeight: unread() ? "600" : "400",
            fontFamily: T.ui,
            numberOfLines: 1,
          }}
          tooltip={<TooltipHint text={tooltip()} />}
        >
          {task().title}
        </Text>
        <If when={!!detail()}>
          <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>{detail()}</Text>
        </If>
        <Text
          style={{
            minWidth: 26,
            color: T.faint,
            fontSize: M.tiny,
            fontFamily: T.ui,
            numberOfLines: 1,
            textAlign: "right",
          }}
        >
          {agentAge(task().updatedMs ?? task().createdMs)}
        </Text>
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
        height: 22,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        marginTop: 4,
        paddingLeft: 6,
        paddingRight: 6,
        borderRadius: M.rowRadius,
        cursor: "pointer",
      }}
      hoverStyle={{ backgroundColor: T.hover }}
      focusVisibleStyle={focusRing}
      accessibilityLabel={`${props.label()}, ${props.count()} session${props.count() === 1 ? "" : "s"}`}
      accessibilityHint={collapsed() ? "Shows the group" : "Hides the group"}
    >
      <View style={{ width: 10, alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        <Icon name={collapsed() ? "chevron-right" : "chevron-down"} size={10} />
      </View>
      <Text
        style={{
          flex: 1,
          minWidth: 0,
          color: T.subtle,
          fontSize: M.tiny,
          fontWeight: "700",
          fontFamily: T.ui,
          numberOfLines: 1,
        }}
      >
        {`${props.label().toUpperCase()} (${props.count()})`}
      </Text>
    </Button>
  );
}

export function AgentsPanel(props: { onOpen?: (task: AgentTask) => void; onNewTask?: () => void } = {}) {
  const groups = () => filterAgentTimeGroups(query());
  const anySessions = () => Object.keys(agentTasks()).length > 0;
  return (
    <View style={{ flex: 1, minHeight: 0, flexDirection: "column" }}>
      <If when={anySessions()}>
        <View style={{ paddingHorizontal: 6, paddingBottom: 4 }}>
          <Input
            value={query()}
            onChange={({ value }) => query.set(value)}
            accessibilityLabel="Search sessions"
            placeholder="Search sessions"
            autoComplete="off"
            style={{
              height: 24,
              paddingHorizontal: 8,
              borderRadius: M.controlRadius,
              borderWidth: 1,
              borderColor: T.borderStrong,
              backgroundColor: T.island,
              color: T.fg,
              fontSize: M.small,
              fontFamily: T.ui,
              placeholderColor: T.faint,
            }}
            focusStyle={{ borderColor: T.accent }}
          />
        </View>
      </If>
      <Scroll
        style={{ flex: 1, minHeight: 0 }}
        contentStyle={{ paddingHorizontal: 6, paddingBottom: 8, paddingTop: anySessions() ? 0 : 6 }}
      >
        <If when={!!agentError()}>
          <Text style={{ padding: 8, color: T.danger, fontSize: M.small, lineHeight: 18, fontFamily: T.ui }}>
            {agentError()}
          </Text>
        </If>
        <If when={!agentError()}>
          <If when={!agentLoaded()}>
            <Text style={{ padding: 8, color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Loading sessions…</Text>
          </If>
          <If when={agentLoaded() && groups().length === 0}>
            <View style={{ paddingTop: 24, paddingHorizontal: 8, alignItems: "center", gap: 10 }}>
              <If when={query().trim()}>
                <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>No matching sessions</Text>
              </If>
              <If when={!query().trim()}>
                <Icon name="tw-agents" size={28} opacity={0.55} />
                <Text
                  style={{
                    color: T.muted,
                    fontSize: M.small,
                    lineHeight: 18,
                    fontFamily: T.ui,
                    textAlign: "center",
                  }}
                >
                  No agent sessions yet. Ask an agent to make a change, and its session shows up here.
                </Text>
                <Button
                  onPress={() => (props.onNewTask ? props.onNewTask() : openAgentHomeTab())}
                  style={{
                    height: 26,
                    paddingHorizontal: 12,
                    borderRadius: M.controlRadius,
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
        <Input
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
        <Text style={{ color: T.muted, fontSize: M.small, lineHeight: 18, fontFamily: T.ui }}>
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
