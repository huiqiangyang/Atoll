// Mobile Git Changes: branch context, color-washed file rows, stash actions
// and a bespoke commit action + sheet. History/diff stay shared with desktop.
import { Scroll, Text, View, effect, safeArea, signal } from "nsh";
import { Menu, Sheet } from "nsh/base";
import { Haptics } from "nsh/mobile";
import { MenuItem } from "./ui-menu-item";
import { Button } from "./ui-button";
import { Icon, IconButton } from "./ui";
import { M, T, disabled, focusRing } from "./theme";
import {
  MOBILE,
  MobileEmpty,
  MobileHairline,
  MobileSectionHeader,
  MobileSurface,
  mobileDirName,
  mobileSheetGrabber,
  mobileSheetPopupStyle,
  mobileToneWash,
} from "./mobile-ui";
import { BranchWidget } from "./branch-widget";
import { CommitFooter } from "./panels/CommitPanel";
import { openBranchManager, openMergeBranchDialog, openNewBranchDialog } from "./panels/GitPanel";
import { openDiff } from "./diff";
import {
  CHANGE_LETTERS,
  applyStash,
  changeKind,
  isBusy,
  lastCommit,
  loadStashes,
  requestDiscard,
  requestDropStash,
  saveStash,
  stage,
  stageAll,
  stashWorking,
  unstage,
  unstageAll,
  type Stash,
} from "./git";
import { baseName, project } from "./workbench";
import { mobileGitModel } from "./mobile-model";
import type { ChangeKind, FileStatus } from "./types";

const commitOpen = signal(false);

function statusTone(kind: ChangeKind | null): "accent" | "success" | "warning" | "danger" | "neutral" {
  if (kind === "added") return "success";
  if (kind === "deleted" || kind === "conflicted") return "danger";
  if (kind === "untracked") return "warning";
  if (kind === "modified" || kind === "renamed") return "accent";
  return "neutral";
}

function ChangeRow(props: { status: () => FileStatus; staged: boolean; first: () => boolean }) {
  const status = () => props.status();
  const kind = () => changeKind(status(), props.staged);
  const wash = () => mobileToneWash(statusTone(kind()));
  const dir = () => mobileDirName(status().relPath);
  return (
    <View>
      <If when={!props.first()}>
        <MobileHairline inset={50} />
      </If>
      <View style={{ minHeight: 54, flexDirection: "row", alignItems: "center" }}>
        <Button
          onPress={() => void openDiff(status().path, props.staged)}
          style={{
            flex: 1,
            minWidth: 0,
            minHeight: 54,
            flexDirection: "row",
            alignItems: "center",
            gap: 11,
            paddingLeft: 13,
            paddingRight: 4,
            paddingVertical: 8,
            cursor: "pointer",
          }}
          hoverStyle={{ backgroundColor: T.hover }}
          focusVisibleStyle={focusRing}
          accessibilityLabel={`Open diff for ${status().relPath}`}
        >
          <View
            style={{
              width: 26,
              height: 26,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: wash().border,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: wash().bg,
              flexShrink: 0,
            }}
          >
            <Text style={{ color: wash().fg, fontSize: MOBILE.micro, fontWeight: "700", fontFamily: T.mono }}>
              {kind() ? CHANGE_LETTERS[kind()!] : "·"}
            </Text>
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text style={{ color: T.fg, fontSize: MOBILE.row, fontWeight: "500", fontFamily: T.ui, numberOfLines: 1 }}>
              {baseName(status().path)}
            </Text>
            <If when={!!dir()}>
              <Text style={{ color: T.subtle, fontSize: MOBILE.micro, fontFamily: T.mono, numberOfLines: 1 }}>
                {dir()}
              </Text>
            </If>
          </View>
        </Button>
        <IconButton
          icon={props.staged ? "remove" : "add"}
          label={`${props.staged ? "Unstage" : "Stage"} ${status().relPath}`}
          size={16}
          disabled={isBusy()}
          style={{ width: 38, height: 42 }}
          onPress={() => void (props.staged ? unstage([status().path]) : stage([status().path]))}
        />
        <If when={!props.staged}>
          <Menu
            offset={4}
            placement="bottom"
            align="end"
            popupStyle={{ minWidth: 180, padding: 4, borderRadius: M.islandRadius, borderWidth: 1, borderColor: T.borderStrong, backgroundColor: T.popup, boxShadow: T.shadowMenu }}
            trigger={
              <IconButton
                icon="more"
                label={`Actions for ${status().relPath}`}
                size={16}
                style={{ width: 36, height: 42 }}
                onPress={() => undefined}
              />
            }
          >
            <MenuItem
              onSelect={() => requestDiscard([status().path])}
              style={{ height: 40, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, borderRadius: M.controlRadius, cursor: "pointer" }}
              hoverStyle={{ backgroundColor: T.hover }}
              focusStyle={{ backgroundColor: T.hover }}
            >
              <Icon name="discard" size={14} />
              <Text style={{ color: T.danger, fontSize: MOBILE.body, fontFamily: T.ui }}>Discard changes</Text>
            </MenuItem>
          </Menu>
        </If>
      </View>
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
    <If when={props.rows().length > 0}>
      <View>
        <MobileSectionHeader title={props.title} detail={String(props.rows().length)}>
          <IconButton
            icon={props.actionIcon}
            label={props.actionLabel}
            size={15}
            disabled={isBusy()}
            style={{ width: 34, height: 34 }}
            onPress={props.onAction}
          />
        </MobileSectionHeader>
        <MobileSurface style={{ marginBottom: 4 }}>
          <Each of={props.rows()} key={(status: FileStatus) => `${props.staged ? "s" : "u"}:${status.path}`}>
            {(status) => (
              <ChangeRow
                status={status}
                staged={props.staged}
                first={() => props.rows()[0]?.path === status().path}
              />
            )}
          </Each>
        </MobileSurface>
      </View>
    </If>
  );
}

function StashRow(props: { stash: () => Stash; first: () => boolean }) {
  const stash = () => props.stash();
  return (
    <View>
      <If when={!props.first()}>
        <MobileHairline inset={14} />
      </If>
      <View style={{ paddingHorizontal: 14, paddingVertical: 10, flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={{ color: T.fg, fontSize: MOBILE.body, fontWeight: "500", fontFamily: T.ui, numberOfLines: 2 }}>
            {stash().message || "(no message)"}
          </Text>
          <Text style={{ color: T.subtle, fontSize: MOBILE.micro, fontFamily: T.mono }}>
            {`stash@{${stash().index}}`}
          </Text>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>
          <IconButton
            icon="pull"
            label={`Apply stash #${stash().index}`}
            size={15}
            disabled={isBusy()}
            style={{ width: 36, height: 36 }}
            onPress={() => void applyStash(stash(), false)}
          />
          <IconButton
            icon="stash"
            label={`Pop stash #${stash().index}`}
            size={15}
            disabled={isBusy()}
            style={{ width: 36, height: 36 }}
            onPress={() => void applyStash(stash(), true)}
          />
          <IconButton
            icon="delete"
            label={`Drop stash #${stash().index}`}
            size={15}
            disabled={isBusy()}
            style={{ width: 36, height: 36 }}
            onPress={() => requestDropStash(stash())}
          />
        </View>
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
  // The stash list belongs to the Git panel's load, which the mobile shell
  // never mounts: fetch it here so the section is not empty on first open.
  effect(() => {
    if (project()?.isGit) void loadStashes();
  });
  return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: T.island }}>
      <Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ paddingTop: 2, paddingBottom: 16 }} scrollbar={false}>
        <If when={model().isGit} else={<MobileEmpty icon="tw-vcs" title="Not a Git repository" body="Open a Git project to see changes and history." />}>
          <MobileSurface style={{ paddingHorizontal: 4, paddingVertical: 2 }}>
            <BranchWidget
              wide
              onNewBranch={openNewBranchDialog}
              onMergeBranch={openMergeBranchDialog}
              onManageBranches={openBranchManager}
            />
          </MobileSurface>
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
              size={15}
              disabled={isBusy() || changes().length === 0}
              busy={stashWorking()}
              style={{ width: 34, height: 34 }}
              onPress={() => void saveStash()}
            />
          </MobileSectionHeader>
          <If
            when={stashes().length > 0}
            else={
              <Text style={{ paddingHorizontal: MOBILE.page + 2, paddingBottom: 8, color: T.subtle, fontSize: MOBILE.micro, fontFamily: T.ui }}>
                No stashes.
              </Text>
            }
          >
            <MobileSurface>
              <Each of={stashes()} key={(stash: Stash) => stash.id}>
                {(stash) => <StashRow stash={stash} first={() => stashes()[0]?.id === stash().id} />}
              </Each>
            </MobileSurface>
          </If>
        </If>
      </Scroll>
      <If when={model().isGit}>
        <View
          style={{
            flexShrink: 0,
            paddingHorizontal: MOBILE.page,
            paddingTop: 8,
            paddingBottom: 4,
            backgroundColor: T.island,
          }}
        >
          <Button
            onPress={() => {
              Haptics.impact("light");
              commitOpen.set(true);
            }}
            disabled={!model().isGit || !model().canCommit}
            style={{
              height: 44,
              paddingHorizontal: 16,
              borderRadius: 13,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              backgroundColor: T.accent,
              cursor: "pointer",
            }}
            hoverStyle={{ filter: "brightness(1.08)" }}
            disabledStyle={disabled}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Open commit form"
          >
            <Icon name="commit" size={16} onAccent />
            <Text style={{ color: T.onAccent, fontSize: MOBILE.row, fontWeight: "600", fontFamily: T.ui }}>
              Commit
            </Text>
            <If when={changes().length > 0}>
              <View
                style={{
                  height: 20,
                  paddingHorizontal: 7,
                  borderRadius: 999,
                  backgroundColor: "rgba(255, 255, 255, 0.2)",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <Text style={{ color: T.onAccent, fontSize: MOBILE.micro, fontWeight: "700", fontFamily: T.mono }}>
                  {String(changes().length)}
                </Text>
              </View>
            </If>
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
        popupStyle={mobileSheetPopupStyle()}
        grabberStyle={mobileSheetGrabber()}
      >
        <View style={{ paddingBottom: safeArea().bottom }}>
          <View style={{ height: 46, flexDirection: "row", alignItems: "center", paddingLeft: 16, paddingRight: 8 }}>
            <Text style={{ flex: 1, color: T.fgStrong, fontSize: MOBILE.title, fontWeight: "600", fontFamily: T.ui }}>Commit</Text>
            <IconButton icon="close" label="Close commit form" size={16} style={{ width: MOBILE.iconButton, height: MOBILE.iconButton }} onPress={() => commitOpen.set(false)} />
          </View>
          <CommitFooter mobile />
        </View>
      </Sheet>
    </View>
  );
}
