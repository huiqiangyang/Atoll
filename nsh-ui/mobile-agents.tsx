// Mobile Agents: grouped tactile surfaces with clear attention rails & pills.
import { Scroll, Text, View, effect, signal } from "nsh";
import { Dialog, Input, Menu } from "nsh/base";
import { Button } from "./ui-button";
import { Icon, IconButton } from "./ui";
import { M, T, focusRing, fs } from "./theme";
import {
  MOBILE,
  MobileEmpty,
  MobileHairline,
  MobilePill,
  MobileSurface,
  mobileCardBorder,
  mobileInputStyle,
  mobileWellBg,
} from "./mobile-ui";
import {
  agentAge,
  agentTaskTime,
  agentGroupLabel,
  agentCollapsedGroups,
  refreshAgentToday,
  toggleAgentGroup,
  agentModel,
  agentProviderName,
  agentStatusColor,
  agentUnread,
  archiveAgentTask,
  deleteAgentTask,
  isAgentBusy,
  isAgentInterrupted,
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
  height: 40,
  flexDirection: "row" as const,
  alignItems: "center" as const,
  gap: 10,
  paddingHorizontal: 12,
  borderRadius: M.controlRadius,
  cursor: "pointer" as const,
};

function SessionRow(props: { task: () => AgentTask; first: () => boolean; onOpen: () => void }) {
  const task = () => props.task();
  const selected = () => activeAgentTask() === task().id;
  const unread = () => !!agentUnread()[task().id];
  const archived = () => task().status === "archived";
  const attention = () => task().status === "needsInput" || isAgentInterrupted(task());
  const failed = () => task().status === "failed" || task().status === "limited";
  const busy = () => isAgentBusy(task());
  const activeState = () => attention() || failed() || busy();
  const pillTone = () => (failed() ? "danger" : attention() ? "warning" : busy() ? "accent" : "neutral");
  const detail = () => mobileSessionDetail(task());
  return (
    <View style={{ position: "relative" }}>
      <If when={!props.first()}>
        <MobileHairline inset={14} />
      </If>
      <If when={activeState()}>
        <View
          style={{
            position: "absolute",
            left: 0,
            top: 10,
            bottom: 10,
            width: 3,
            zIndex: 2,
            borderTopRightRadius: 2,
            borderBottomRightRadius: 2,
            backgroundColor: agentStatusColor(task()),
          }}
        />
      </If>
      <View
        style={{
          minHeight: 66,
          flexDirection: "row",
          alignItems: "center",
          backgroundColor: selected() ? T.selected : "transparent",
        }}
      >
        <Button
          onPress={props.onOpen}
          style={{
            flex: 1,
            minWidth: 0,
            minHeight: 66,
            paddingLeft: 14,
            paddingRight: 4,
            paddingVertical: 11,
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            cursor: "pointer",
          }}
          hoverStyle={{ backgroundColor: selected() ? T.selectedStrong : T.hover }}
          focusVisibleStyle={focusRing}
          accessibilityLabel={`${task().title}, ${agentGroupLabel(task())}`}
        >
          <View style={{ flex: 1, minWidth: 0, gap: 5 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
              <If when={unread() && !selected()}>
                <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: T.accent, flexShrink: 0 }} />
              </If>
              <Text
                style={{
                  flex: 1,
                  minWidth: 0,
                  color: unread() || selected() || activeState() ? T.fgStrong : T.fg,
                  fontSize: MOBILE.row,
                  fontWeight: unread() || selected() || activeState() ? "600" : "500",
                  letterSpacing: -0.1,
                  fontFamily: T.ui,
                  numberOfLines: 1,
                }}
              >
                {task().title}
              </Text>
              <Text style={{ flexShrink: 0, color: T.subtle, fontSize: MOBILE.micro, fontFamily: T.mono }}>
                {agentAge(agentTaskTime(task()))}
              </Text>
            </View>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <If when={activeState()}>
                <MobilePill label={detail()} tone={pillTone()} />
              </If>
              <Text style={{ flexShrink: 0, color: T.muted, fontSize: MOBILE.micro, fontFamily: T.ui, numberOfLines: 1 }}>
                {agentProviderName(task().provider)}
              </Text>
              <If when={!!agentModel(task())}>
                <Text style={{ flexShrink: 0, color: T.faint, fontSize: MOBILE.micro, fontFamily: T.ui }}>·</Text>
                <Text style={{ flexShrink: 1, minWidth: 0, color: T.subtle, fontSize: MOBILE.micro, fontFamily: T.mono, numberOfLines: 1 }}>
                  {agentModel(task())}
                </Text>
              </If>
            </View>
          </View>
        </Button>
        <Menu
          offset={4}
          placement="bottom"
          align="end"
          popupStyle={{ minWidth: 196, padding: 4, borderRadius: M.islandRadius, borderWidth: 1, borderColor: T.borderStrong, backgroundColor: T.popup, boxShadow: T.shadowMenu }}
          trigger={
            <IconButton
              icon="more"
              label={`Actions for ${task().title}`}
              size={16}
              style={{ width: 38, height: 44 }}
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
            disabled={busy()}
            style={menuStyle}
            hoverStyle={{ backgroundColor: T.hover }}
            focusStyle={{ backgroundColor: T.hover }}
          >
            <Icon name="stash" size={14} />
            <Text style={{ color: T.fg, fontSize: MOBILE.body, fontFamily: T.ui }}>{archived() ? "Unarchive" : "Archive"}</Text>
          </MenuItem>
          <MenuItem
            onSelect={() => deleteTarget.set(task())}
            disabled={busy()}
            style={menuStyle}
            hoverStyle={{ backgroundColor: T.hover }}
            focusStyle={{ backgroundColor: T.hover }}
          >
            <Icon name="delete" size={14} />
            <Text style={{ color: T.danger, fontSize: MOBILE.body, fontFamily: T.ui }}>Delete…</Text>
          </MenuItem>
        </Menu>
      </View>
    </View>
  );
}

function MobileGroupHeader(props: { group: () => { key: string; label: string; tasks: AgentTask[] } }) {
  const collapsed = () => !!agentCollapsedGroups()[props.group().key];
  return (
    <Button
      onPress={() => toggleAgentGroup(props.group().key)}
      style={{
        height: MOBILE.sectionBar,
        marginTop: 10,
        paddingHorizontal: MOBILE.page + 2,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        cursor: "pointer",
      }}
      hoverStyle={{ backgroundColor: T.hover }}
      focusVisibleStyle={focusRing}
      accessibilityLabel={`${props.group().label}, ${props.group().tasks.length} session${props.group().tasks.length === 1 ? "" : "s"}`}
      accessibilityHint={collapsed() ? "Shows the group" : "Hides the group"}
    >
      <Icon name={collapsed() ? "chevron-right" : "chevron-down"} size={12} opacity={0.6} />
      <Text style={{ flex: 1, color: T.muted, fontSize: MOBILE.label, fontWeight: "600", letterSpacing: -0.1, fontFamily: T.ui }}>
        {props.group().label}
      </Text>
      <Text style={{ color: T.subtle, fontSize: MOBILE.micro, fontFamily: T.mono }}>{props.group().tasks.length}</Text>
    </Button>
  );
}

export function MobileAgents(props: { onOpen: (task: AgentTask) => void; onNewTask: () => void }) {
  effect(() => {
    refreshAgentToday();
    const timer = setInterval(() => refreshAgentToday(), 60_000);
    return () => clearInterval(timer);
  });
  const groups = () => mobileAgentGroups(query());
  return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: T.island }}>
      <View style={{ paddingHorizontal: MOBILE.page, paddingTop: 6, paddingBottom: 4 }}>
        <View
          style={{
            height: MOBILE.input,
            flexDirection: "row",
            alignItems: "center",
            gap: 9,
            paddingLeft: 13,
            paddingRight: 4,
            borderRadius: MOBILE.radius,
            borderWidth: 1,
            borderColor: mobileCardBorder(),
            backgroundColor: mobileWellBg(),
          }}
        >
          <Icon name="tw-find" size={15} opacity={0.65} />
          <Input
            autoCorrect={false}
            value={query()}
            onChange={({ value }) => query.set(value)}
            placeholder="Search sessions"
            autoComplete="off"
            style={{
              flex: 1,
              minWidth: 0,
              height: 36,
              paddingHorizontal: 0,
              borderWidth: 0,
              backgroundColor: "transparent",
              color: T.fg,
              fontSize: MOBILE.body,
              fontFamily: T.ui,
              placeholderColor: T.subtle,
            }}
            focusStyle={{ borderColor: "transparent" }}
            accessibilityLabel="Search sessions"
          />
          <If when={!!query()}>
            <IconButton
              icon="close"
              label="Clear search"
              size={13}
              style={{ width: 30, height: 30 }}
              onPress={() => query.set("")}
            />
          </If>
        </View>
      </View>
      <Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ paddingBottom: 14 }} scrollbar={false}>
        <If
          when={groups().length > 0}
          else={
            <MobileEmpty
              icon="tw-agents"
              title={query().trim() ? "No matching sessions" : "No agent sessions"}
              body={query().trim() ? "Try another title or provider." : "Start a task and its session will appear here."}
            >
              <Button
                onPress={props.onNewTask}
                style={{
                  height: 42,
                  marginTop: 6,
                  paddingHorizontal: 18,
                  borderRadius: MOBILE.radius,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: T.accent,
                  cursor: "pointer",
                }}
                hoverStyle={{ filter: "brightness(1.08)" }}
                focusVisibleStyle={focusRing}
                accessibilityLabel="New Agent Task"
              >
                <Text style={{ color: T.onAccent, fontSize: MOBILE.body, fontWeight: "600", fontFamily: T.ui }}>New Agent Task</Text>
              </Button>
            </MobileEmpty>
          }
        >
          <Each of={groups()} key={(group) => group.key}>
            {(group) => (
              <View>
                <MobileGroupHeader group={group} />
                <If when={!agentCollapsedGroups()[group().key] || !!query().trim()}>
                  <MobileSurface style={{ marginBottom: 4 }}>
                    <Each of={group().tasks} key={(task: AgentTask) => task.id}>
                      {(task) => (
                        <SessionRow
                          task={task}
                          first={() => group().tasks[0]?.id === task().id}
                          onOpen={() => props.onOpen(task())}
                        />
                      )}
                    </Each>
                  </MobileSurface>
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
        <View style={{ padding: 18, gap: 12 }}>
          <Text style={{ color: T.fgStrong, fontSize: MOBILE.title, fontWeight: "600", fontFamily: T.ui }}>Rename Agent Task</Text>
          <Input
            autoCorrect={false}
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
            <Button onPress={closeRename} style={{ height: 40, paddingHorizontal: 14, borderRadius: MOBILE.radius, cursor: "pointer" }} hoverStyle={{ backgroundColor: T.hover }} focusVisibleStyle={focusRing} accessibilityLabel="Cancel">
              <Text style={{ color: T.muted, fontSize: MOBILE.body, fontFamily: T.ui }}>Cancel</Text>
            </Button>
            <Button
              onPress={() => { if (rename()) void renameAgentTask(rename()!.id, renameDraft()); closeRename(); }}
              style={{ height: 40, paddingHorizontal: 16, borderRadius: MOBILE.radius, backgroundColor: T.accent, cursor: "pointer" }}
              hoverStyle={{ filter: "brightness(1.08)" }}
              focusVisibleStyle={focusRing}
              accessibilityLabel="Rename"
            >
              <Text style={{ color: T.onAccent, fontSize: MOBILE.body, fontWeight: "600", fontFamily: T.ui }}>Rename</Text>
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
        <View style={{ padding: 18, gap: 12 }}>
          <Text style={{ color: T.fgStrong, fontSize: MOBILE.title, fontWeight: "600", fontFamily: T.ui }}>Delete Agent Task</Text>
          <Text style={{ color: T.muted, fontSize: MOBILE.body, lineHeight: fs(19), fontFamily: T.ui }}>
            {remove()?.isolation === "worktree" ? "Delete this session and its worktree? The branch and files are kept." : "Delete this session? The files it changed are kept."}
          </Text>
          <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
            <Button onPress={closeDelete} style={{ height: 40, paddingHorizontal: 14, borderRadius: MOBILE.radius, cursor: "pointer" }} hoverStyle={{ backgroundColor: T.hover }} focusVisibleStyle={focusRing} accessibilityLabel="Cancel">
              <Text style={{ color: T.muted, fontSize: MOBILE.body, fontFamily: T.ui }}>Cancel</Text>
            </Button>
            <Button
              onPress={() => { if (remove()) void deleteAgentTask(remove()!.id, remove()!.isolation === "worktree"); closeDelete(); }}
              style={{ height: 40, paddingHorizontal: 16, borderRadius: MOBILE.radius, backgroundColor: T.danger, cursor: "pointer" }}
              hoverStyle={{ filter: "brightness(1.08)" }}
              focusVisibleStyle={focusRing}
              accessibilityLabel="Delete"
            >
              <Text style={{ color: T.onAccent, fontSize: MOBILE.body, fontWeight: "600", fontFamily: T.ui }}>Delete</Text>
            </Button>
          </View>
        </View>
      </Dialog>
    </View>
  );
}
