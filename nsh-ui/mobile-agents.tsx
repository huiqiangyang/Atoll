// Mobile Agents: larger session cards grouped by what they need.
import { Scroll, Text, View, signal } from "nsh";
import { Dialog, Input, Menu } from "nsh/base";
import { Button } from "./ui-button";
import { Icon, IconButton } from "./ui";
import { M, T, focusRing, fs } from "./theme";
import { MOBILE, MobileEmpty, MobileSectionHeader, mobileInputStyle } from "./mobile-ui";
import {
  agentAge,
  agentGroupLabel,
  agentCollapsedGroups,
  toggleAgentGroup,
  agentModel,
  agentProviderName,
  agentStatusColor,
  agentUnread,
  archiveAgentTask,
  deleteAgentTask,
  isAgentBusy,
  renameAgentTask,
  unarchiveAgentTask,
} from "./agent";
import { activeAgentTask } from "./workbench";
import { mobileAgentGroups, mobileSessionDetail } from "./mobile-model";
import type { AgentTask } from "./types";
import { MenuItem } from "./ui-menu-item";

const query = signal("");

const renameTarget = signal<AgentTask | null>(null);
const renameDraft = signal("");
const deleteTarget = signal<AgentTask | null>(null);

const menuStyle = {
  height: 36,
  flexDirection: "row" as const,
  alignItems: "center" as const,
  gap: 8,
  paddingHorizontal: 10,
  borderRadius: M.controlRadius,
  cursor: "pointer" as const,
};

function SessionCard(props: { task: () => AgentTask; onOpen: () => void }) {
  const task = () => props.task();
  const selected = () => activeAgentTask() === task().id;
  const unread = () => !!agentUnread()[task().id];
  const archived = () => task().status === "archived";
  const detail = () => mobileSessionDetail(task());
  return (
    <View
      style={{
        minHeight: 64,
        marginHorizontal: 10,
        marginBottom: 6,
        flexDirection: "row",
        alignItems: "center",
        borderRadius: 12,
        borderWidth: 1,
        borderColor: selected() ? T.selectedStrong : T.border,
        backgroundColor: selected() ? T.selected : T.elev,
        overflow: "hidden",
      }}
    >
      <Button
        onPress={props.onOpen}
        style={{
          flex: 1,
          minWidth: 0,
          minHeight: 64,
          paddingHorizontal: 10,
          paddingVertical: 8,
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          cursor: "pointer",
        }}
        hoverStyle={{ backgroundColor: selected() ? T.selectedStrong : T.hover }}
        focusVisibleStyle={focusRing}
        accessibilityLabel={`${task().title}, ${agentGroupLabel(task())}`}
      >
        <View style={{ width: 16, flexShrink: 0, alignItems: "center", justifyContent: "center" }}>
          <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: agentStatusColor(task()) }} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text
              style={{
                flex: 1,
                minWidth: 0,
                color: unread() || selected() ? T.fgStrong : T.fg,
                fontSize: MOBILE.row,
                fontWeight: unread() || selected() ? "600" : "500",
                fontFamily: T.ui,
                numberOfLines: 1,
              }}
            >
              {task().title}
            </Text>
            <If when={unread() && !selected()}>
              <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: T.accent }} />
            </If>
            <Text style={{ flexShrink: 0, color: T.faint, fontSize: MOBILE.meta, fontFamily: T.ui }}>
              {agentAge(task().updatedMs ?? task().createdMs)}
            </Text>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <Text style={{ flexShrink: 1, minWidth: 0, color: T.muted, fontSize: MOBILE.meta, fontFamily: T.ui, numberOfLines: 1 }}>
              {agentProviderName(task().provider)}
            </Text>
            <If when={!!agentModel(task())}>
              <Text style={{ flexShrink: 0, color: T.faint, fontSize: MOBILE.meta, fontFamily: T.ui }}>·</Text>
              <Text style={{ flexShrink: 1, minWidth: 0, color: T.faint, fontSize: MOBILE.meta, fontFamily: T.ui, numberOfLines: 1 }}>
                {agentModel(task())}
              </Text>
            </If>
            <Text style={{ flexShrink: 0, color: T.faint, fontSize: MOBILE.meta, fontFamily: T.ui }}>·</Text>
            <Text
              style={{
                color:
                  task().status === "needsInput"
                    ? T.warning
                    : task().status === "failed" || task().status === "limited"
                      ? T.danger
                      : T.faint,
                fontSize: MOBILE.meta,
                fontFamily: T.ui,
              }}
            >
              {detail()}
            </Text>
          </View>
        </View>
      </Button>
      <Menu
        offset={4}
        placement="bottom"
        align="end"
        popupStyle={{ minWidth: 190, padding: 4, borderRadius: M.islandRadius, borderWidth: 1, borderColor: T.borderStrong, backgroundColor: T.popup, boxShadow: T.shadowMenu }}
        trigger={
          <IconButton
            icon="more"
            label={`Actions for ${task().title}`}
            size={16}
            style={{ width: 36, height: 44 }}
            onPress={() => undefined}
          />
        }
      >
        <MenuItem onSelect={props.onOpen} style={menuStyle} hoverStyle={{ backgroundColor: T.hover }} focusStyle={{ backgroundColor: T.hover }}>
          <Icon name="tw-agents" size={14} />
          <Text style={{ color: T.fg, fontSize: MOBILE.body, fontFamily: T.ui }}>Open</Text>
        </MenuItem>
        <MenuItem
          onSelect={() => {
            renameDraft.set(task().title);
            renameTarget.set(task());
          }}
          style={menuStyle}
          hoverStyle={{ backgroundColor: T.hover }}
          focusStyle={{ backgroundColor: T.hover }}
        >
          <Icon name="file-text" size={14} />
          <Text style={{ color: T.fg, fontSize: MOBILE.body, fontFamily: T.ui }}>Rename…</Text>
        </MenuItem>
        <MenuItem
          onSelect={() => void (archived() ? unarchiveAgentTask(task().id) : archiveAgentTask(task().id))}
          disabled={isAgentBusy(task())}
          style={menuStyle}
          hoverStyle={{ backgroundColor: T.hover }}
          focusStyle={{ backgroundColor: T.hover }}
        >
          <Icon name="stash" size={14} />
          <Text style={{ color: T.fg, fontSize: MOBILE.body, fontFamily: T.ui }}>{archived() ? "Unarchive" : "Archive"}</Text>
        </MenuItem>
        <MenuItem
          onSelect={() => deleteTarget.set(task())}
          disabled={isAgentBusy(task())}
          style={menuStyle}
          hoverStyle={{ backgroundColor: T.hover }}
          focusStyle={{ backgroundColor: T.hover }}
        >
          <Icon name="delete" size={14} />
          <Text style={{ color: T.danger, fontSize: MOBILE.body, fontFamily: T.ui }}>Delete…</Text>
        </MenuItem>
      </Menu>
    </View>
  );
}

function MobileGroupHeader(props: { group: () => { key: string; label: string; tasks: AgentTask[] } }) {
  const collapsed = () => !!agentCollapsedGroups()[props.group().key];
  return (
    <Button
      onPress={() => toggleAgentGroup(props.group().key)}
      style={{ height: MOBILE.sectionBar, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 6, cursor: "pointer" }}
      hoverStyle={{ backgroundColor: T.hover }}
      focusVisibleStyle={focusRing}
      accessibilityLabel={`${props.group().label}, ${props.group().tasks.length} session${props.group().tasks.length === 1 ? "" : "s"}`}
      accessibilityHint={collapsed() ? "Shows the group" : "Hides the group"}
    >
      <Icon name={collapsed() ? "chevron-right" : "chevron-down"} size={12} opacity={0.7} />
      <Text style={{ flex: 1, color: T.subtle, fontSize: MOBILE.section, fontWeight: "700", fontFamily: T.ui }}>
        {props.group().label.toUpperCase()}
      </Text>
      <View
        style={{
          minWidth: 20,
          height: 18,
          paddingHorizontal: 6,
          borderRadius: 9,
          backgroundColor: T.elev,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text style={{ color: T.faint, fontSize: MOBILE.micro, fontFamily: T.mono }}>{props.group().tasks.length}</Text>
      </View>
    </Button>
  );
}

export function MobileAgents(props: { onOpen: (task: AgentTask) => void; onNewTask: () => void }) {
  const groups = () => mobileAgentGroups(query());
  return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: T.island }}>
      <View style={{ paddingHorizontal: 8, paddingVertical: 6 }}>
        <Input autoCorrect={false}
          value={query()}
          onChange={({ value }) => query.set(value)}
          placeholder="Search sessions"
          autoComplete="off"
          style={{ ...mobileInputStyle() }}
          focusStyle={{ borderColor: T.accent }}
          accessibilityLabel="Search sessions"
        />
      </View>
      <Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ paddingBottom: 10 }} scrollbar={false}>
        <If when={groups().length > 0} else={<MobileEmpty icon="tw-agents" title={query().trim() ? "No matching sessions" : "No agent sessions"} body={query().trim() ? "Try another title or provider." : "Start a task and its session will appear here."}>
          <Button
            onPress={props.onNewTask}
            style={{ height: 40, paddingHorizontal: 16, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: T.accent, cursor: "pointer" }}
            hoverStyle={{ filter: "brightness(1.08)" }}
            focusVisibleStyle={focusRing}
            accessibilityLabel="New Agent Task"
          >
            <Text style={{ color: T.onAccent, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>New Agent Task</Text>
          </Button>
        </MobileEmpty>}>
          <Each of={groups()} key={(group) => group.key}>
            {(group) => (
              <View>
                <MobileGroupHeader group={group} />
                <If when={!agentCollapsedGroups()[group().key] || !!query().trim()}>
                  <Each of={group().tasks} key={(task: AgentTask) => task.id}>
                    {(task) => <SessionCard task={task} onOpen={() => props.onOpen(task())} />}
                  </Each>
                </If>
              </View>
            )}
          </Each>
        </If>
      </Scroll>
      <MobileAgentDialogs />
    </View>
  );
}

export function MobileAgentDialogs() {
  const rename = () => renameTarget();
  const remove = () => deleteTarget();
  const closeRename = () => renameTarget.set(null);
  const closeDelete = () => deleteTarget.set(null);
  return (
    <View>
      <Dialog
        open={rename() !== null}
        animation="fade"
        accessibilityLabel="Rename agent task"
        onOpenChange={(event) => { if (!event.open) closeRename(); }}
        backdropStyle={{ backgroundColor: T.scrim }}
        style={{ width: 360, maxWidth: "92%", margin: "auto", borderRadius: M.islandRadius, borderWidth: 1, borderColor: T.borderStrong, backgroundColor: T.popup, overflow: "hidden", boxShadow: T.shadowDialog }}
      >
        <View style={{ padding: 16, gap: 9 }}>
          <Text style={{ color: T.fgStrong, fontSize: MOBILE.title, fontWeight: "600", fontFamily: T.ui }}>Rename Agent Task</Text>
          <Input autoCorrect={false}
            value={renameDraft()}
            onChange={({ value }) => renameDraft.set(value)}
            onSubmit={() => {
              if (rename()) void renameAgentTask(rename()!.id, renameDraft());
              closeRename();
            }}
            accessibilityLabel="Agent task name"
            autoFocus
            autoComplete="off"
            style={{ ...mobileInputStyle() }}
            focusStyle={{ borderColor: T.accent }}
          />
          <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
            <Button onPress={closeRename} style={{ height: 40, paddingHorizontal: 12, borderRadius: M.controlRadius, cursor: "pointer" }} hoverStyle={{ backgroundColor: T.hover }} focusVisibleStyle={focusRing} accessibilityLabel="Cancel">
              <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Cancel</Text>
            </Button>
            <Button
              onPress={() => { if (rename()) void renameAgentTask(rename()!.id, renameDraft()); closeRename(); }}
              style={{ height: 40, paddingHorizontal: 14, borderRadius: M.controlRadius, backgroundColor: T.accent, cursor: "pointer" }}
              hoverStyle={{ filter: "brightness(1.08)" }}
              focusVisibleStyle={focusRing}
              accessibilityLabel="Rename"
            >
              <Text style={{ color: T.onAccent, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>Rename</Text>
            </Button>
          </View>
        </View>
      </Dialog>
      <Dialog
        open={remove() !== null}
        animation="fade"
        accessibilityLabel="Delete agent task"
        onOpenChange={(event) => { if (!event.open) closeDelete(); }}
        backdropStyle={{ backgroundColor: T.scrim }}
        style={{ width: 380, maxWidth: "92%", margin: "auto", borderRadius: M.islandRadius, borderWidth: 1, borderColor: T.borderStrong, backgroundColor: T.popup, overflow: "hidden", boxShadow: T.shadowDialog }}
      >
        <View style={{ padding: 16, gap: 9 }}>
          <Text style={{ color: T.fgStrong, fontSize: MOBILE.title, fontWeight: "600", fontFamily: T.ui }}>Delete Agent Task</Text>
          <Text style={{ color: T.muted, fontSize: MOBILE.body, lineHeight: fs(19), fontFamily: T.ui }}>
            {remove()?.isolation === "worktree" ? "Delete this session and its worktree? The branch and files are kept." : "Delete this session? The files it changed are kept."}
          </Text>
          <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
            <Button onPress={closeDelete} style={{ height: 40, paddingHorizontal: 12, borderRadius: M.controlRadius, cursor: "pointer" }} hoverStyle={{ backgroundColor: T.hover }} focusVisibleStyle={focusRing} accessibilityLabel="Cancel">
              <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Cancel</Text>
            </Button>
            <Button
              onPress={() => { if (remove()) void deleteAgentTask(remove()!.id, remove()!.isolation === "worktree"); closeDelete(); }}
              style={{ height: 40, paddingHorizontal: 14, borderRadius: M.controlRadius, backgroundColor: T.danger, cursor: "pointer" }}
              hoverStyle={{ filter: "brightness(1.08)" }}
              focusVisibleStyle={focusRing}
              accessibilityLabel="Delete"
            >
              <Text style={{ color: T.onAccent, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>Delete</Text>
            </Button>
          </View>
        </View>
      </Dialog>
    </View>
  );
}
