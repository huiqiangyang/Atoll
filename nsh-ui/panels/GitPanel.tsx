import { Scroll, Text, View, effect, signal } from "nsh";
import { Dialog, Input } from "nsh/base";
import { Button } from "../ui-button";
import { M, T, disabled, focusRing, fs } from "../theme";
import type { FileStatus } from "../types";
import {
  acceptConflict,
  applyStash,
  branchBusy,
  checkoutBranch,
  changeRows,
  conflictedRows,
  createBranch,
  deleteBranch,
  isBusy,
  localBranches,
  loadBranches,
  loadStashes,
  markResolved,
  mergeBranch,
  rebaseOnto,
  renameBranch,
  refresh,
  requestDropStash,
  saveStash,
  stageAll,
  stagedRows,
  stashes,
  stashWorking,
  unstageAll,
  unstagedRows,
  type BranchRow,
  type Stash,
} from "../git";
import {
  ChangeRowItem,
  CommitFooter,
  CommitOptionsDialog,
  DiscardDialog,
} from "./CommitPanel";
import { MergeDialog, openMerge } from "../merge-view";
import { project } from "../workbench";
import { showTool } from "../tools";
import { Icon, IconButton } from "../ui";
type BranchDialogMode = "new" | "merge" | null;
const branchDialog = signal<BranchDialogMode>(null);
const branchDraft = signal("");
const branchManagerOpen = signal(false);
type BranchAction = { kind: "rename" | "delete" | "rebase"; name: string };
const branchAction = signal<BranchAction | null>(null);
const branchActionDraft = signal("");

/** Opening these from the title-bar branch widget also reveals the Git tool
 *  window, because the dialogs are rendered by the Git panel. */
export function openNewBranchDialog(): void {
  branchDraft.set("");
  branchDialog.set("new");
}

export function openMergeBranchDialog(): void {
  branchDraft.set("");
  branchDialog.set("merge");
}

export function openBranchManager(): void {
  branchManagerOpen.set(true);
}
function PanelButton(props: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  flex?: number;
}) {
  return (
    <Button
      onPress={props.onPress}
      disabled={props.disabled}
      accessibilityLabel={props.label}
      style={{
        height: 24,
        paddingHorizontal: 6,
        borderRadius: M.controlRadius,
        borderWidth: 1,
        borderColor: T.borderStrong,
        backgroundColor: T.elev,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        flex: props.flex,
        cursor: "pointer",
      }}
      hoverStyle={{ backgroundColor: T.hover }}
      focusVisibleStyle={focusRing}
      disabledStyle={disabled}
    >
      <Text style={{ color: T.fg, fontSize: M.tiny, fontWeight: "500", fontFamily: T.ui, numberOfLines: 1 }}>
        {props.label}
      </Text>
    </Button>
  );
}
function ChangeGroup(props: {
  title: string;
  rows: () => FileStatus[];
  staged: boolean;
  actionIcon: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <If when={props.rows().length > 0}>
      <View style={{ marginTop: 4 }}>
        <View style={{ height: 24, flexDirection: "row", alignItems: "center", gap: 6, paddingLeft: 6, paddingRight: 2 }}>
          <Text
            style={{
              color: T.muted,
              fontSize: M.tiny,
              fontWeight: "600",
              fontFamily: T.ui,
              numberOfLines: 1,
            }}
          >
            {props.title}
          </Text>
          <Text style={{ flex: 1, color: T.faint, fontSize: fs(10), fontFamily: T.mono, numberOfLines: 1 }}>
            {props.rows().length}
          </Text>
          <IconButton
            icon={props.actionIcon}
            label={props.actionLabel}
            size={12}
            disabled={isBusy()}
            style={{ width: 22, height: 22 }}
            onPress={props.onAction}
          />
        </View>
        <Each of={props.rows()} key={(status: FileStatus) => `${props.staged ? "s" : "u"}:${status.path}`}>
          {(status) => <ChangeRowItem status={status} staged={props.staged} />}
        </Each>
      </View>
    </If>
  );
}
function StashRow(props: { stash: () => Stash }) {
  const stash = () => props.stash();
  return (
    <View
      style={{
        padding: 5,
        gap: 3,
        borderBottomWidth: 1,
        borderBottomColor: T.border,
      }}
    >
      <Text style={{ color: T.fg, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 2 }}>
        {`#${stash().index} ${stash().message || "(no message)"}`}
      </Text>
      <View style={{ flexDirection: "row", gap: 4 }}>
        <PanelButton
          label="Apply"
          flex={1}
          disabled={isBusy()}
          onPress={() => void applyStash(stash(), false)}
        />
        <PanelButton
          label="Pop"
          flex={1}
          disabled={isBusy()}
          onPress={() => void applyStash(stash(), true)}
        />
        <PanelButton
          label="Drop"
          flex={1}
          disabled={isBusy()}
          onPress={() => requestDropStash(stash())}
        />
      </View>
    </View>
  );
}
function ConflictRow(props: { status: () => FileStatus }) {
  return (
    <View style={{ padding: 5, gap: 3, borderBottomWidth: 1, borderBottomColor: T.border }}>
      <Text style={{ color: T.fg, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
        {props.status().relPath}
      </Text>
      <View style={{ flexDirection: "row", gap: 4 }}>
        <PanelButton
          label="Merge…"
          flex={1}
          onPress={() => openMerge(props.status().path)}
        />
        <PanelButton
          label="Ours"
          flex={1}
          disabled={isBusy()}
          onPress={() => void acceptConflict(props.status().path, "ours")}
        />
        <PanelButton
          label="Theirs"
          flex={1}
          disabled={isBusy()}
          onPress={() => void acceptConflict(props.status().path, "theirs")}
        />
        <PanelButton
          label="Resolve"
          flex={1}
          disabled={isBusy()}
          onPress={() => void markResolved(props.status().path)}
        />
      </View>
    </View>
  );
}
export function BranchDialogs() {
  const mode = () => branchDialog();
  const close = () => {
    if (!branchBusy()) branchDialog.set(null);
  };
  const submitNew = async () => {
    if (await createBranch(branchDraft())) branchDialog.set(null);
  };
  const submitMerge = async () => {
    if (await mergeBranch(branchDraft())) branchDialog.set(null);
  };
  return (
    <View>
      <Dialog
        open={mode() === "new"}
        animation="fade"
        accessibilityLabel="New Branch"
        onOpenChange={(event) => {
          if (!event.open) close();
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
        <View style={{ padding: 20, gap: 10 }}>
          <Text style={{ color: T.fgStrong, fontSize: fs(15), fontWeight: "600", fontFamily: T.ui }}>
            New Branch
          </Text>
          <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>
            Create from the current HEAD and check it out.
          </Text>
          <Input autoCorrect={false}
            value={branchDraft()}
            onChange={({ value }) => branchDraft.set(value)}
            onSubmit={() => void submitNew()}
            accessibilityLabel="New branch name"
            placeholder="feature/my-change"
            autoFocus
            autoComplete="off"
            autoCapitalize="none"
            style={{
              height: 30,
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
          />
          <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 2 }}>
            <Button
              onPress={close}
              disabled={branchBusy()}
              style={{ height: 28, paddingHorizontal: 12, borderRadius: M.controlRadius, cursor: "pointer" }}
              hoverStyle={{ backgroundColor: T.hover }}
              disabledStyle={disabled}
              focusVisibleStyle={focusRing}
              accessibilityLabel="Cancel new branch"
            >
              <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Cancel</Text>
            </Button>
            <Button
              onPress={() => void submitNew()}
              disabled={!branchDraft().trim() || branchBusy()}
              style={{ height: 28, paddingHorizontal: 14, borderRadius: M.controlRadius, backgroundColor: T.accent, cursor: "pointer" }}
              hoverStyle={{ filter: "brightness(1.08)" }}
              disabledStyle={disabled}
              focusVisibleStyle={focusRing}
              accessibilityLabel="Create branch"
            >
              <Text style={{ color: T.onAccent, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>
                {branchBusy() ? "Creating…" : "Create"}
              </Text>
            </Button>
          </View>
        </View>
      </Dialog>
      <Dialog
        open={mode() === "merge"}
        animation="fade"
        accessibilityLabel="Merge Branch"
        onOpenChange={(event) => {
          if (!event.open) close();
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
        <View style={{ padding: 20, gap: 10 }}>
          <Text style={{ color: T.fgStrong, fontSize: fs(15), fontWeight: "600", fontFamily: T.ui }}>
            Merge Branch
          </Text>
          <Text style={{ color: T.muted, fontSize: M.small, lineHeight: fs(18), fontFamily: T.ui }}>
            Merge another local branch into the current branch.
          </Text>
          <Input autoCorrect={false}
            value={branchDraft()}
            onChange={({ value }) => branchDraft.set(value)}
            onSubmit={() => void submitMerge()}
            accessibilityLabel="Branch to merge"
            placeholder="branch-name"
            autoFocus
            autoComplete="off"
            autoCapitalize="none"
            style={{
              height: 30,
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
          />
          <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 2 }}>
            <Button
              onPress={close}
              disabled={branchBusy()}
              style={{ height: 28, paddingHorizontal: 12, borderRadius: M.controlRadius, cursor: "pointer" }}
              hoverStyle={{ backgroundColor: T.hover }}
              disabledStyle={disabled}
              focusVisibleStyle={focusRing}
              accessibilityLabel="Cancel merge"
            >
              <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Cancel</Text>
            </Button>
            <Button
              onPress={() => void submitMerge()}
              disabled={!branchDraft().trim() || branchBusy()}
              style={{ height: 28, paddingHorizontal: 14, borderRadius: M.controlRadius, backgroundColor: T.accent, cursor: "pointer" }}
              hoverStyle={{ filter: "brightness(1.08)" }}
              disabledStyle={disabled}
              focusVisibleStyle={focusRing}
              accessibilityLabel="Merge branch"
            >
              <Text style={{ color: T.onAccent, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>
                {branchBusy() ? "Merging…" : "Merge"}
              </Text>
            </Button>
          </View>
        </View>
      </Dialog>
    </View>
  );
}
function MiniAction(props: { label: string; onPress: () => void; disabled?: boolean; danger?: boolean }) {
  return (
    <Button
      onPress={props.onPress}
      disabled={props.disabled}
      accessibilityLabel={props.label}
      style={{
        height: 20,
        paddingHorizontal: 5,
        borderRadius: 3,
        borderWidth: 1,
        borderColor: T.borderStrong,
        backgroundColor: T.elev,
        cursor: "pointer",
      }}
      hoverStyle={{ backgroundColor: T.hover }}
      disabledStyle={disabled}
      focusVisibleStyle={focusRing}
    >
      <Text style={{ color: props.danger ? T.danger : T.fg, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
        {props.label}
      </Text>
    </Button>
  );
}
export function BranchManager() {
  const close = () => {
    if (!branchBusy()) branchManagerOpen.set(false);
  };
  return (
    <Dialog
      open={branchManagerOpen()}
      animation="fade"
      accessibilityLabel="Manage Branches"
      onOpenChange={(event) => {
        if (!event.open) close();
      }}
      backdropStyle={{ backgroundColor: T.scrim }}
      style={{
        width: 640,
        maxWidth: "94%",
        height: 460,
        maxHeight: "86%",
        margin: "auto",
        borderRadius: M.islandRadius,
        borderWidth: 1,
        borderColor: T.borderStrong,
        backgroundColor: T.popup,
        overflow: "hidden",
        boxShadow: T.shadowDialog,
      }}
    >
      <View style={{ flex: 1, minHeight: 0, flexDirection: "column" }}>
        <View style={{ height: 44, flexDirection: "row", alignItems: "center", paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: T.border }}>
          <Text style={{ flex: 1, color: T.fgStrong, fontSize: fs(15), fontWeight: "600", fontFamily: T.ui }}>
            Branches
          </Text>
          <Button
            onPress={close}
            style={{ width: 24, height: 24, borderRadius: 4, alignItems: "center", justifyContent: "center", cursor: "pointer" }}
            hoverStyle={{ backgroundColor: T.hover }}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Close branch manager"
          >
            <Icon name="close" size={14} />
          </Button>
        </View>
        <Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ padding: 8 }} scrollbar={true}>
          <Each of={localBranches()} key={(item: BranchRow) => item.name}>
            {(item) => (
              <View
                style={{
                  minHeight: 38,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                  paddingHorizontal: 6,
                  borderBottomWidth: 1,
                  borderBottomColor: T.border,
                }}
              >
                <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                  <Text style={{ color: item().current ? T.fgStrong : T.fg, fontSize: M.small, fontFamily: T.mono, numberOfLines: 1 }}>
                    {item().name}
                  </Text>
                  <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
                    {item().upstream ?? "no upstream"}
                  </Text>
                </View>
                <If when={item().current}>
                  <Text style={{ color: T.accent, fontSize: M.tiny, fontFamily: T.ui }}>current</Text>
                </If>
                <MiniAction
                  label="Checkout"
                  disabled={item().current || branchBusy()}
                  onPress={() => void checkoutBranch(item().name)}
                />
                <MiniAction
                  label="Rename"
                  disabled={branchBusy()}
                  onPress={() => {
                    branchActionDraft.set(item().name);
                    branchAction.set({ kind: "rename", name: item().name });
                  }}
                />
                <MiniAction
                  label="Delete"
                  danger
                  disabled={item().current || branchBusy()}
                  onPress={() => branchAction.set({ kind: "delete", name: item().name })}
                />
                <MiniAction
                  label="Rebase onto"
                  disabled={item().current || branchBusy()}
                  onPress={() => branchAction.set({ kind: "rebase", name: item().name })}
                />
              </View>
            )}
          </Each>
        </Scroll>
      </View>
    </Dialog>
  );
}
export function BranchActionDialog() {
  const action = () => branchAction();
  const close = () => {
    if (!branchBusy()) branchAction.set(null);
  };
  const submit = async () => {
    const current = action();
    if (!current) return;
    let ok = false;
    if (current.kind === "rename") ok = await renameBranch(current.name, branchActionDraft());
    else if (current.kind === "delete") ok = await deleteBranch(current.name);
    else ok = await rebaseOnto(current.name);
    if (ok) branchAction.set(null);
  };
  const title = () => {
    const current = action();
    if (!current) return "";
    if (current.kind === "rename") return "Rename Branch";
    if (current.kind === "delete") return "Delete Branch";
    return "Rebase Branch";
  };
  const description = () => {
    const current = action();
    if (!current) return "";
    if (current.kind === "delete") return `Delete branch ${current.name}? This cannot be undone.`;
    if (current.kind === "rebase") return `Rebase the current branch onto ${current.name}?`;
    return `Rename ${current.name}.`;
  };
  const primaryLabel = () => {
    const current = action();
    if (!current) return "";
    if (current.kind === "rename") return "Rename";
    if (current.kind === "delete") return "Delete";
    return "Rebase";
  };
  return (
    <Dialog
      open={action() !== null}
      animation="fade"
      accessibilityLabel={title()}
      onOpenChange={(event) => {
        if (!event.open) close();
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
          {title()}
        </Text>
        <Text style={{ color: T.muted, fontSize: M.small, lineHeight: fs(18), fontFamily: T.ui }}>
          {description()}
        </Text>
        <If when={action()?.kind === "rename"}>
          <Input autoCorrect={false}
            value={branchActionDraft()}
            onChange={({ value }) => branchActionDraft.set(value)}
            onSubmit={() => void submit()}
            accessibilityLabel="New branch name"
            placeholder="new-branch-name"
            autoFocus
            autoComplete="off"
            autoCapitalize="none"
            style={{
              height: 30,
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
          />
        </If>
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 2 }}>
          <Button
            onPress={close}
            disabled={branchBusy()}
            style={{ height: 28, paddingHorizontal: 12, borderRadius: M.controlRadius, cursor: "pointer" }}
            hoverStyle={{ backgroundColor: T.hover }}
            disabledStyle={disabled}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Cancel branch action"
          >
            <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Cancel</Text>
          </Button>
          <Button
            onPress={() => void submit()}
            disabled={branchBusy() || (action()?.kind === "rename" && !branchActionDraft().trim())}
            style={{
              height: 28,
              paddingHorizontal: 14,
              borderRadius: M.controlRadius,
              backgroundColor: action()?.kind === "delete" ? T.danger : T.accent,
              cursor: "pointer",
            }}
            hoverStyle={{ filter: "brightness(1.08)" }}
            disabledStyle={disabled}
            focusVisibleStyle={focusRing}
            accessibilityLabel={primaryLabel()}
          >
            <Text style={{ color: action()?.kind === "delete" ? T.onDanger : T.onAccent, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>
              {branchBusy() ? "Working…" : primaryLabel()}
            </Text>
          </Button>
        </View>
      </View>
    </Dialog>
  );
}
export function GitPanel(props: { onHistory?: () => void } = {}) {
  effect(() => {
    if (project()?.isGit) {
      void loadBranches();
      void loadStashes();
    }
  });
  return (
    <View style={{ flex: 1, minHeight: 0, flexDirection: "column" }}>
      <Scroll
        style={{ flex: 1, minHeight: 0 }}
        contentStyle={{ paddingHorizontal: 8, paddingBottom: 8 }}
        scrollbar={true}
      >
        <If
          when={project()}
          else={
            <View style={{ padding: 12, gap: 5 }}>
              <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>No project open</Text>
              <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>
                Open a Git folder to see its branch and changes.
              </Text>
            </View>
          }
        >
          <If
            when={project()?.isGit}
            else={
              <View style={{ padding: 12, gap: 5 }}>
                <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>
                  Not a Git repository
                </Text>
                <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>
                  The Git tool window works with Git projects.
                </Text>
              </View>
            }
          >
            <If when={conflictedRows().length > 0}>
              <View style={{ borderTopWidth: 1, borderTopColor: T.border, paddingTop: 4 }}>
                <Text style={{ height: 22, paddingLeft: 6, color: T.danger, fontSize: M.tiny, fontWeight: "700", fontFamily: T.ui }}>
                  {`Conflicts (${conflictedRows().length})`}
                </Text>
                <Each of={conflictedRows()} key={(status: FileStatus) => `c:${status.path}`}>
                  {(status) => <ConflictRow status={status} />}
                </Each>
              </View>
            </If>
            <View style={{ paddingTop: 2 }}>
              <View style={{ height: 26, flexDirection: "row", alignItems: "center", gap: 6, paddingLeft: 6, paddingRight: 2 }}>
                <Text style={{ color: T.fgStrong, fontSize: M.small, fontWeight: "600", fontFamily: T.ui, numberOfLines: 1 }}>
                  Changes
                </Text>
                <Text style={{ flex: 1, color: T.faint, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 1 }}>
                  {changeRows().length}
                </Text>
                <IconButton icon="history" label="Git History" size={13} style={{ width: 22, height: 22 }} onPress={() => (props.onHistory ? props.onHistory() : showTool("history"))} />
                <IconButton icon="refresh" label="Refresh changes" size={13} disabled={isBusy()} style={{ width: 22, height: 22 }} onPress={() => void refresh()} />
              </View>
              <If
                when={changeRows().length > 0}
                else={
                  <View style={{ paddingHorizontal: 6, paddingVertical: 6, gap: 3 }}>
                    <Text style={{ color: T.success, fontSize: M.small, fontFamily: T.ui }}>
                      Working tree clean
                    </Text>
                    <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>
                      No local changes.
                    </Text>
                  </View>
                }
              >
                <ChangeGroup title="Staged" rows={stagedRows} staged actionIcon="remove" actionLabel="Unstage all" onAction={() => void unstageAll()} />
                <ChangeGroup title="Unstaged" rows={unstagedRows} staged={false} actionIcon="add" actionLabel="Stage all" onAction={() => void stageAll()} />
              </If>
            </View>
            <View style={{ borderTopWidth: 1, borderTopColor: T.border, marginTop: 8, paddingTop: 6 }}>
              <View style={{ height: 26, flexDirection: "row", alignItems: "center", gap: 6, paddingLeft: 6 }}>
                <Text style={{ color: T.fgStrong, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>
                  Stashes
                </Text>
                <Text style={{ flex: 1, color: T.faint, fontSize: M.tiny, fontFamily: T.mono }}>
                  {stashes().length}
                </Text>
                <IconButton
                  icon="stash"
                  label="Stash all changes"
                  size={12}
                  disabled={isBusy() || changeRows().length === 0}
                  busy={stashWorking()}
                  style={{ width: 22, height: 22 }}
                  onPress={() => void saveStash()}
                />
              </View>
              <If
                when={stashes().length > 0}
                else={
                  <Text style={{ paddingHorizontal: 6, paddingVertical: 4, color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>
                    No stashes.
                  </Text>
                }
              >
                <Each of={stashes()} key={(stash: Stash) => stash.id}>
                  {(stash) => <StashRow stash={stash} />}
                </Each>
              </If>
            </View>
          </If>
        </If>
      </Scroll>
      <If when={project()?.isGit}>
        <CommitFooter />
      </If>
      <MergeDialog />
      <DiscardDialog />
      <CommitOptionsDialog />
    </View>
  );
}
