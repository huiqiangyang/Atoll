// IDEA-style branch widget in the title bar. Its popup puts actions in
// groups above a searchable local-branch list, instead of piling branch
// operations below the branch list inside the Git tool window.
import { Scroll, Text, View, effect, signal } from "nsh";
import { Input, Popover } from "nsh/base";
import { Button } from "./ui-button";
import { M, T, disabled as disabledStyle, focusRing, fs } from "./theme";
import { Icon } from "./ui";
import {
  branchBusy,
  checkoutBranch,
  fetchRepository,
  isBusy,
  localBranches,
  loadBranches,
  pullRepository,
  push,
  pushing,
  type BranchRow,
} from "./git";
import { branch, project } from "./workbench";
import { BranchActionDialog, BranchDialogs, BranchManager } from "./panels/GitPanel";

const open = signal(false);
const query = signal("");

type BranchAction = {
  label: string;
  icon: string;
  run: () => void;
  disabled?: boolean;
  group: "sync" | "branch";
};

function ActionRow(props: { action: BranchAction; close: () => void }) {
  return (
    <Button
      onPress={() => {
        props.close();
        void props.action.run();
      }}
      disabled={props.action.disabled}
      accessibilityLabel={props.action.label}
      style={{
        height: 26,
        flexDirection: "row",
        alignItems: "center",
        gap: 7,
        paddingHorizontal: 7,
        borderRadius: M.rowRadius,
        cursor: "pointer",
      }}
      hoverStyle={{ backgroundColor: T.hover }}
      focusVisibleStyle={focusRing}
      disabledStyle={disabledStyle}
    >
      <Icon name={props.action.icon} size={13} opacity={props.action.disabled ? 0.45 : 1} />
      <Text style={{ flex: 1, minWidth: 0, color: T.fg, fontSize: M.small, fontFamily: T.ui, numberOfLines: 1 }}>
        {props.action.label}
      </Text>
    </Button>
  );
}

function GroupLabel(props: { label: string; count?: number }) {
  return (
    <View style={{ height: fs(24), flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 8, paddingTop: 5 }}>
      <Text style={{ color: T.muted, fontSize: M.tiny, fontWeight: "500", fontFamily: T.ui, numberOfLines: 1 }}>
        {props.label}
      </Text>
      <If when={props.count !== undefined}>
        <Text style={{ color: T.faint, fontSize: fs(10), fontFamily: T.mono, numberOfLines: 1 }}>
          {props.count}
        </Text>
      </If>
    </View>
  );
}

function BranchPopup(props: {
  close: () => void;
  onNewBranch: () => void;
  onMergeBranch: () => void;
  onManageBranches: () => void;
}) {
  const text = () => query().trim().toLowerCase();
  const matches = (label: string) => !text() || label.toLowerCase().includes(text());
  const actions = (): BranchAction[] => ([
    {
      group: "sync",
      label: "Update Project",
      icon: "pull",
      disabled: isBusy() || !branch()?.upstream,
      run: () => void pullRepository(),
    },
    {
      group: "sync",
      label: "Fetch",
      icon: "fetch",
      disabled: branchBusy(),
      run: () => void fetchRepository(),
    },
    {
      group: "sync",
      label: "Push",
      icon: "push",
      disabled: isBusy(),
      run: () => void push(),
    },
    {
      group: "branch",
      label: "New Branch…",
      icon: "add",
      disabled: branchBusy(),
      run: props.onNewBranch,
    },
    {
      group: "branch",
      label: "Merge Branch…",
      icon: "branch",
      disabled: branchBusy(),
      run: props.onMergeBranch,
    },
    {
      group: "branch",
      label: "Manage Branches…",
      icon: "settings",
      disabled: branchBusy(),
      run: props.onManageBranches,
    },
  ] as BranchAction[]).filter((action) => matches(action.label));
  const groups = () => [
    { key: "sync", label: "Sync", rows: actions().filter((action) => action.group === "sync") },
    { key: "branch", label: "Branch", rows: actions().filter((action) => action.group === "branch") },
  ].filter((group) => group.rows.length > 0);
  const rows = () =>
    localBranches()
      .filter((row) => matches(row.name))
      .sort((a, b) => Number(b.current) - Number(a.current) || a.name.localeCompare(b.name));
  const listHeight = () => Math.min(212, Math.max(44, rows().length * 26 + 8));
  return (
    <View style={{ width: 336, padding: 5, gap: 1 }}>
      <View
        style={{
          height: 30,
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingHorizontal: 6,
          borderBottomWidth: 1,
          borderBottomColor: T.border,
          marginBottom: 3,
        }}
      >
        <Icon name="tw-find" size={13} opacity={0.65} />
        <Input autoCorrect={false}
          value={query()}
          onChange={({ value }) => query.set(value)}
          accessibilityLabel="Search branches and actions"
          placeholder="Search branches and actions"
          autoFocus
          autoComplete="off"
          style={{
            flex: 1,
            minWidth: 0,
            height: 24,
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
      </View>
      <Each of={groups()} key={(group) => group.key}>
        {(group) => (
          <View>
            <If when={group().label}>
              <GroupLabel label={group().label} />
            </If>
            <Each of={group().rows} key={(action: BranchAction) => action.label}>
              {(action) => <ActionRow action={action()} close={props.close} />}
            </Each>
          </View>
        )}
      </Each>
      <View style={{ height: 1, backgroundColor: T.border, marginVertical: 4 }} />
      <GroupLabel label="Local branches" count={rows().length} />
      <Scroll style={{ height: listHeight(), minHeight: 0 }} scrollbar={true}>
        <If
          when={rows().length > 0}
          else={
            <Text style={{ paddingHorizontal: 7, paddingVertical: 7, color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>
              No matching branches
            </Text>
          }
        >
          <Each of={rows()} key={(row: BranchRow) => row.name}>
            {(row) => (
              <Button
                onPress={() => {
                  props.close();
                  if (!row().current) void checkoutBranch(row().name);
                }}
                accessibilityLabel={`${row().current ? "Current branch" : "Checkout"} ${row().name}`}
                style={{
                  height: 26,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 7,
                  paddingHorizontal: 7,
                  borderRadius: M.rowRadius,
                  backgroundColor: row().current ? T.selected : "transparent",
                  cursor: "pointer",
                }}
                hoverStyle={{ backgroundColor: row().current ? T.selectedStrong : T.hover }}
                focusVisibleStyle={focusRing}
              >
                <Icon name={row().current ? "check" : "branch"} size={13} opacity={row().current ? 1 : 0.7} onAccent={row().current} />
                <Text
                  style={{
                    flex: 1,
                    minWidth: 0,
                    color: row().current ? T.fgStrong : T.fg,
                    fontSize: M.small,
                    fontWeight: row().current ? "500" : "400",
                    fontFamily: T.mono,
                    numberOfLines: 1,
                  }}
                >
                  {row().name}
                </Text>
                <If when={row().current}>
                  <Text style={{ color: T.selectedMuted, fontSize: M.tiny, fontFamily: T.ui }}>current</Text>
                </If>
              </Button>
            )}
          </Each>
        </If>
      </Scroll>
    </View>
  );
}

export function BranchWidget(props: {
  onNewBranch: () => void;
  onMergeBranch: () => void;
  onManageBranches: () => void;
  wide?: boolean;
}) {
  effect(() => {
    if (project()?.isGit) void loadBranches();
  });
  const ahead = () => branch()?.ahead ?? 0;
  const behind = () => branch()?.behind ?? 0;
  const close = () => open.set(false);
  return (
    <>
    <Popover
      open={open()}
      onOpenChange={(event) => {
        if (event.open) {
          query.set("");
          void loadBranches();
        }
        open.set(event.open);
      }}
      placement="bottom"
      align="start"
      offset={5}
      popupStyle={{
        borderRadius: M.islandRadius,
        borderWidth: 1,
        borderColor: T.borderStrong,
        backgroundColor: T.popup,
        boxShadow: T.shadowMenu,
      }}
      trigger={
        <Button
          style={{
            width: props.wide ? "100%" : undefined,
            maxWidth: props.wide ? "100%" : 230,
            height: props.wide ? 40 : M.toolbarWidget,
            flexDirection: "row",
            alignItems: "center",
            gap: 5,
            paddingHorizontal: 8,
            borderRadius: M.widgetRadius,
            cursor: "pointer",
          }}
          hoverStyle={{ backgroundColor: T.hover }}
          focusVisibleStyle={focusRing}
          accessibilityLabel={`Git branch ${branch()?.head ?? ""}, open branches`}
        >
          <Icon name="branch" size={14} opacity={0.8} />
          <Text style={{ flex: 1, minWidth: 0, color: T.fgStrong, fontSize: M.ui, fontFamily: T.mono, numberOfLines: 1 }}>
            {branch()?.head ?? "detached"}
          </Text>
          <If when={behind() > 0}>
            <Text style={{ color: T.warning, fontSize: M.tiny, fontFamily: T.ui }}>{`↓${behind()}`}</Text>
          </If>
          <If when={ahead() > 0}>
            <Text style={{ color: T.link, fontSize: M.tiny, fontFamily: T.ui }}>{`↑${ahead()}`}</Text>
          </If>
          <Icon name="chevron-down" size={12} opacity={0.7} />
        </Button>
      }
    >
      <BranchPopup
        close={close}
        onNewBranch={() => {
          close();
          props.onNewBranch();
        }}
        onMergeBranch={() => {
          close();
          props.onMergeBranch();
        }}
        onManageBranches={() => {
          close();
          props.onManageBranches();
        }}
      />
    </Popover>
    <BranchDialogs />
    <BranchManager />
    <BranchActionDialog />
    </>
  );
}
