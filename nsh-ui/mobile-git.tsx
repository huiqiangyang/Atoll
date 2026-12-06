// Mobile Git Changes: branch context, touch-sized file rows, stash actions and
// a commit bottom sheet. History/diff stay shared with the desktop panels.
import { Scroll, Text, View, effect, safeArea, signal } from "nsh";
import { Menu, Sheet } from "nsh/base";
import { MenuItem } from "./ui-menu-item";
import { Button } from "./ui-button";
import { Icon, IconButton } from "./ui";
import { M, T, disabled, focusRing } from "./theme";
import { MOBILE, MobileEmpty, MobileSectionHeader } from "./mobile-ui";
import { BranchWidget } from "./branch-widget";
import { CommitFooter } from "./panels/CommitPanel";
import { openBranchManager, openMergeBranchDialog, openNewBranchDialog } from "./panels/GitPanel";
import { openDiff } from "./diff";
import {
  CHANGE_LETTERS,
  applyStash,
  changeKind,
  dropStash,
  isBusy,
  lastCommit,
  requestDiscard,
  saveStash,
  stage,
  stageAll,
  stashWorking,
  unstage,
  unstageAll,
  type Stash,
} from "./git";
import { VCS_COLORS, baseName } from "./workbench";
import { mobileGitModel } from "./mobile-model";
import type { ChangeKind, FileStatus } from "./types";

const commitOpen = signal(false);

function statusColor(kind: ChangeKind | null): string {
  return kind ? VCS_COLORS[kind] : T.faint;
}

function ChangeRow(props: { status: () => FileStatus; staged: boolean }) {
  const status = () => props.status();
  const kind = () => changeKind(status(), props.staged);
  return (
    <View style={{ height: 54, flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderBottomColor: T.border }}>
      <Button
        onPress={() => void openDiff(status().path, props.staged)}
        style={{ flex: 1, minWidth: 0, height: 54, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10, cursor: "pointer" }}
        hoverStyle={{ backgroundColor: T.hover }}
        focusVisibleStyle={focusRing}
        accessibilityLabel={`Open diff for ${status().relPath}`}
      >
        <View
          style={{
            width: 26,
            height: 26,
            borderRadius: 7,
            alignItems: "center",
            justifyContent: "center",
            borderWidth: 1,
            borderColor: statusColor(kind()),
            backgroundColor: T.elev,
            flexShrink: 0,
          }}
        >
          <Text style={{ color: statusColor(kind()), fontSize: MOBILE.meta, fontWeight: "700", fontFamily: T.mono }}>
            {kind() ? CHANGE_LETTERS[kind()!] : "·"}
          </Text>
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={{ color: T.fg, fontSize: MOBILE.row, fontFamily: T.ui, numberOfLines: 1 }}>{baseName(status().path)}</Text>
          <Text style={{ color: T.faint, fontSize: MOBILE.meta, fontFamily: T.mono, numberOfLines: 1 }}>{status().relPath}</Text>
        </View>
        <Icon name="chevron-right" size={13} opacity={0.45} />
      </Button>
      <IconButton
        icon={props.staged ? "remove" : "add"}
        label={`${props.staged ? "Unstage" : "Stage"} ${status().relPath}`}
        size={16}
        disabled={isBusy()}
        style={{ width: 40, height: 40 }}
        onPress={() => void (props.staged ? unstage([status().path]) : stage([status().path]))}
      />
      <If when={!props.staged}>
        <Menu
          offset={4}
          placement="bottom"
          align="end"
          popupStyle={{ minWidth: 170, padding: 4, borderRadius: M.islandRadius, borderWidth: 1, borderColor: T.borderStrong, backgroundColor: T.popup, boxShadow: T.shadowMenu }}
          trigger={
            <Button
              style={{ width: 36, height: 40, alignItems: "center", justifyContent: "center", borderRadius: M.controlRadius, cursor: "pointer" }}
              hoverStyle={{ backgroundColor: T.hover }}
              focusVisibleStyle={focusRing}
              accessibilityLabel={`Actions for ${status().relPath}`}
            >
              <Icon name="more" size={16} />
            </Button>
          }
        >
          <MenuItem
            onSelect={() => requestDiscard([status().path])}
            style={{ height: 36, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 9, borderRadius: M.controlRadius, cursor: "pointer" }}
            hoverStyle={{ backgroundColor: T.hover }}
            focusStyle={{ backgroundColor: T.hover }}
          >
            <Icon name="discard" size={14} />
            <Text style={{ color: T.danger, fontSize: M.small, fontFamily: T.ui }}>Discard changes</Text>
          </MenuItem>
        </Menu>
      </If>
    </View>
  );
}

function ChangeSection(props: {
  title: string;
  rows: () => FileStatus[];
  staged: boolean;
  actionLabel: string;
  actionIcon: string;
  onAction: () => void;
}) {
  return (
    <View>
      <MobileSectionHeader title={props.title} detail={String(props.rows().length)}>
        <IconButton
          icon={props.actionIcon}
          label={props.actionLabel}
          size={14}
          disabled={props.rows().length === 0 || isBusy()}
          style={{ width: 36, height: 36 }}
          onPress={props.onAction}
        />
      </MobileSectionHeader>
      <If when={props.rows().length > 0} else={<Text style={{ paddingHorizontal: 12, paddingBottom: 8, color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>Nothing here</Text>}>
        <Each of={props.rows()} key={(status: FileStatus) => `${props.staged ? "s" : "u"}:${status.path}`}>
          {(status) => <ChangeRow status={status} staged={props.staged} />}
        </Each>
      </If>
    </View>
  );
}

function StashRow(props: { stash: () => Stash }) {
  const stash = () => props.stash();
  return (
    <View style={{ marginHorizontal: 10, marginBottom: 4, padding: 8, gap: 6, borderRadius: 8, borderWidth: 1, borderColor: T.border, backgroundColor: T.elev }}>
      <Text style={{ color: T.fg, fontSize: MOBILE.body, fontFamily: T.ui, numberOfLines: 2 }}>
        {`#${stash().index} ${stash().message || "(no message)"}`}
      </Text>
      <View style={{ flexDirection: "row", gap: 6 }}>
        <Button
          onPress={() => void applyStash(stash(), false)}
          disabled={isBusy()}
          style={{ flex: 1, height: 32, borderRadius: M.controlRadius, borderWidth: 1, borderColor: T.borderStrong, alignItems: "center", justifyContent: "center", cursor: "pointer" }}
          hoverStyle={{ backgroundColor: T.hover }}
          disabledStyle={disabled}
          focusVisibleStyle={focusRing}
        >
          <Text style={{ color: T.fg, fontSize: MOBILE.meta, fontFamily: T.ui }}>Apply</Text>
        </Button>
        <Button
          onPress={() => void applyStash(stash(), true)}
          disabled={isBusy()}
          style={{ flex: 1, height: 32, borderRadius: M.controlRadius, borderWidth: 1, borderColor: T.borderStrong, alignItems: "center", justifyContent: "center", cursor: "pointer" }}
          hoverStyle={{ backgroundColor: T.hover }}
          disabledStyle={disabled}
          focusVisibleStyle={focusRing}
        >
          <Text style={{ color: T.fg, fontSize: MOBILE.meta, fontFamily: T.ui }}>Pop</Text>
        </Button>
        <Button
          onPress={() => void dropStash(stash())}
          disabled={isBusy()}
          style={{ flex: 1, height: 32, borderRadius: M.controlRadius, borderWidth: 1, borderColor: T.borderStrong, alignItems: "center", justifyContent: "center", cursor: "pointer" }}
          hoverStyle={{ backgroundColor: T.hover }}
          disabledStyle={disabled}
          focusVisibleStyle={focusRing}
        >
          <Text style={{ color: T.danger, fontSize: MOBILE.meta, fontFamily: T.ui }}>Drop</Text>
        </Button>
      </View>
    </View>
  );
}

let lastCommitSeen = "";

export function MobileGitChanges() {
  const model = () => mobileGitModel();
  const changes = () => model().changes;
  const stashes = () => model().stashes;
  effect(() => {
    const id = lastCommit();
    if (commitOpen() && id && id !== lastCommitSeen) commitOpen.set(false);
    lastCommitSeen = id ?? "";
  });
  return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: T.island }}>
      <Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ paddingBottom: 8 }} scrollbar={false}>
        <If when={model().isGit} else={<MobileEmpty icon="tw-vcs" title="Not a Git repository" body="Open a Git project to see changes and history." />}>
          <View style={{ margin: 8, marginBottom: 2, padding: 8, gap: 4, borderRadius: 10, borderWidth: 1, borderColor: T.border, backgroundColor: T.elev }}>
            <Text style={{ color: T.subtle, fontSize: MOBILE.section, fontWeight: "700", fontFamily: T.ui }}>BRANCH</Text>
            <BranchWidget
              wide
              onNewBranch={openNewBranchDialog}
              onMergeBranch={openMergeBranchDialog}
              onManageBranches={openBranchManager}
            />
          </View>
          <If when={changes().length > 0} else={<MobileEmpty icon="tw-vcs" title="Working tree clean" body="No local changes. You are up to date." />}>
            <ChangeSection
              title="Staged"
              rows={() => model().staged}
              staged
              actionLabel="Unstage all"
              actionIcon="remove"
              onAction={() => void unstageAll()}
            />
            <ChangeSection
              title="Unstaged"
              rows={() => model().unstaged}
              staged={false}
              actionLabel="Stage all"
              actionIcon="add"
              onAction={() => void stageAll()}
            />
          </If>
          <MobileSectionHeader title="Stashes" detail={String(stashes().length)}>
            <IconButton
              icon="stash"
              label="Stash all changes"
              size={14}
              disabled={isBusy() || changes().length === 0}
              busy={stashWorking()}
              style={{ width: 36, height: 36 }}
              onPress={() => void saveStash()}
            />
          </MobileSectionHeader>
          <If when={stashes().length > 0} else={<Text style={{ paddingHorizontal: 12, paddingBottom: 8, color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>No stashes.</Text>}>
            <Each of={stashes()} key={(stash: Stash) => stash.id}>
              {(stash) => <StashRow stash={stash} />}
            </Each>
          </If>
        </If>
      </Scroll>
      <If when={model().isGit}>
        <View style={{ flexShrink: 0, padding: 6, borderTopWidth: 1, borderTopColor: T.border, backgroundColor: T.island }}>
          <Button
          onPress={() => commitOpen.set(true)}
          disabled={!model().isGit || !model().canCommit}
          style={{ height: 44, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: T.accent, cursor: "pointer" }}
          hoverStyle={{ filter: "brightness(1.08)" }}
          disabledStyle={disabled}
          focusVisibleStyle={focusRing}
          accessibilityLabel="Open commit form"
        >
            <Text style={{ color: T.onAccent, fontSize: MOBILE.row, fontWeight: "600", fontFamily: T.ui }}>
              {model().commitLabel}
            </Text>
          </Button>
        </View>
      </If>
      <Sheet
        open={commitOpen()}
        side="bottom"
        grabber
        closeOnSwipe
        accessibilityLabel="Commit"
        onOpenChange={(event) => commitOpen.set(event.open)}
        backdropStyle={{ backgroundColor: T.scrim }}
        popupStyle={{ backgroundColor: T.island, borderTopLeftRadius: 16, borderTopRightRadius: 16, borderWidth: 1, borderColor: T.borderStrong }}
        grabberStyle={{ width: 34, height: 4, borderRadius: 2, backgroundColor: T.borderStrong, marginTop: 8, marginBottom: 4 }}
      >
        <View style={{ paddingBottom: safeArea().bottom }}>
          <View style={{ height: 44, flexDirection: "row", alignItems: "center", paddingHorizontal: 12 }}>
            <Text style={{ flex: 1, color: T.fgStrong, fontSize: MOBILE.title, fontWeight: "600", fontFamily: T.ui }}>Commit</Text>
            <IconButton icon="close" label="Close commit form" size={16} style={{ width: MOBILE.iconButton, height: MOBILE.iconButton }} onPress={() => commitOpen.set(false)} />
          </View>
          <CommitFooter mobile />
        </View>
      </Sheet>
    </View>
  );
}
