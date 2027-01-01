import { Text, View, signal } from "nsh";
import { Dialog, Input, Menu } from "nsh/base";
import { Button } from "../ui-button";
import { MenuItem } from "../ui-menu-item";
import { CheckBoxMark, ToggleSwitch as OptionToggle } from "../ui-toggle";
import { M, T, disabled, focusRing, fs } from "../theme";
import { closeDiff, openDiff } from "../diff";
import { diffView } from "../diff-state";
import type { ChangeKind, FileStatus } from "../types";
import {
  CHANGE_LETTERS,
  amend,
  changeRows,
  changeKind,
  commit,
  commitMessage,
  cancelDiscard,
  author,
  commitPaths,
  committing,
  confirmDiscard,
  discardTarget,
  discarding,
  isBusy,
  requestDiscard,
  runHooks,
  signOff,
  lastCommit,
  push,
  pushing,
  stage,
  staging,
  unstage,
} from "../git";
import { VCS_COLORS, baseName } from "../workbench";
import { pluginCommitMenus, runPluginCommand } from "../plugins";
import { Icon, IconButton, TooltipHint } from "../ui";
const commitOptionsOpen = signal(false);
const commitMessageHeight = signal(72);
const commitMessageResizing = signal(false);
let commitHeightDrag: { startY: number; startHeight: number } | null = null;

function beginCommitHeightDrag(page: { y: number }): void {
  commitHeightDrag = { startY: page.y, startHeight: commitMessageHeight() };
  commitMessageResizing.set(true);
}

function moveCommitHeightDrag(page: { y: number }): void {
  if (!commitHeightDrag) return;
  const next = commitHeightDrag.startHeight + commitHeightDrag.startY - page.y;
  commitMessageHeight.set(Math.max(44, Math.min(220, next)));
}

function endCommitHeightDrag(): void {
  commitHeightDrag = null;
  commitMessageResizing.set(false);
}
function GitButton(props: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  primary?: boolean;
  busy?: boolean;
  compact?: boolean;
  mobile?: boolean;
  flex?: number;
  icon?: string;
  accessibilityLabel?: string;
}) {
  return (
    <Button
      onPress={props.onPress}
      disabled={props.disabled}
      busy={props.busy}
      accessibilityLabel={props.accessibilityLabel ?? props.label}
      style={[
        {
          height: props.mobile ? 42 : props.compact ? 22 : 26,
          paddingHorizontal: props.mobile ? 14 : props.compact ? 5 : 8,
          borderRadius: props.mobile ? 10 : M.controlRadius,
          borderWidth: 1,
          borderColor: props.primary ? T.accent : T.borderStrong,
          backgroundColor: props.primary ? T.accent : T.elev,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 5,
          flex: props.flex,
          cursor: "pointer",
        },
      ]}
      hoverStyle={props.primary ? { filter: "brightness(1.08)" } : { backgroundColor: T.hover }}
      focusVisibleStyle={focusRing}
      disabledStyle={disabled}
    >
      <If when={props.icon}>
        <Icon name={props.icon ?? ""} size={props.mobile ? 15 : 13} opacity={props.disabled ? 0.5 : 1} onAccent={props.primary} />
      </If>
      <Text
        style={{
          color: props.primary ? T.onAccent : T.fg,
          fontSize: props.mobile ? fs(13) : props.compact ? M.tiny : M.small,
          fontWeight: props.primary ? "600" : "500",
          fontFamily: T.ui,
          numberOfLines: 1,
        }}
      >
        {props.label}
      </Text>
    </Button>
  );
}
function AmendToggle(props: { mobile?: boolean } = {}) {
  return (
    <Button
      onPress={() => amend.set(!amend())}
      disabled={isBusy()}
      accessibilityLabel={amend() ? "Amend commit, on" : "Amend commit, off"}
      style={{
        height: props.mobile ? 36 : 24,
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        paddingHorizontal: 3,
        borderRadius: M.controlRadius,
        cursor: "pointer",
      }}
      hoverStyle={{ backgroundColor: T.hover }}
      focusVisibleStyle={focusRing}
      disabledStyle={disabled}
    >
      <CheckBoxMark checked={() => amend()} />
      <Text style={{ color: amend() ? T.fgStrong : T.muted, fontSize: props.mobile ? M.small : M.tiny, fontFamily: T.ui }}>Amend</Text>
    </Button>
  );
}
export function CommitOptionsDialog() {
  const close = () => {
    if (!isBusy()) commitOptionsOpen.set(false);
  };
  return (
    <Dialog
      open={commitOptionsOpen()}
      animation="fade"
      accessibilityLabel="Commit options"
      onOpenChange={(event) => {
        if (!event.open) close();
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
          Commit Options
        </Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: T.fg, fontSize: M.small, fontFamily: T.ui }}>Sign-off</Text>
            <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>
              Add the configured sign-off trailer.
            </Text>
          </View>
          <OptionToggle value={() => signOff()} label="Sign-off" onChange={(value) => signOff.set(value)} />
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ color: T.fg, fontSize: M.small, fontFamily: T.ui }}>Run hooks</Text>
            <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>
              Run pre-commit and commit-msg hooks.
            </Text>
          </View>
          <OptionToggle
            value={() => runHooks()}
            label="Run hooks"
            onChange={(value) => runHooks.set(value)}
          />
        </View>
        <View style={{ gap: 4 }}>
          <Text style={{ color: T.fg, fontSize: M.small, fontFamily: T.ui }}>Author</Text>
          <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>
            Optional `Name &lt;mail@example.com&gt;`; empty uses Git's configured author.
          </Text>
          <Input autoCorrect={false}
            value={author()}
            onChange={({ value }) => author.set(value)}
            accessibilityLabel="Commit author"
            placeholder="Name <mail@example.com>"
            autoComplete="off"
            style={{
              height: 30,
              paddingHorizontal: 9,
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
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 2 }}>
          <Button
            onPress={close}
            disabled={isBusy()}
            style={{ height: 28, paddingHorizontal: 12, borderRadius: M.controlRadius, cursor: "pointer" }}
            hoverStyle={{ backgroundColor: T.hover }}
            disabledStyle={disabled}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Close commit options"
          >
            <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Close</Text>
          </Button>
        </View>
      </View>
    </Dialog>
  );
}
export function ChangeRowItem(props: { status: () => FileStatus; staged: boolean }) {
  const kind = (): ChangeKind | null => changeKind(props.status(), props.staged);
  const color = (): string => {
    const value = kind();
    return value ? VCS_COLORS[value] : T.faint;
  };
  const selected = () => diffView()?.path === props.status().path;
  const hovered = signal(false);
  const fileName = () => baseName(props.status().relPath);
  const dirName = () => {
    const rel = props.status().relPath;
    const slash = rel.lastIndexOf("/");
    return slash > 0 ? rel.slice(0, slash) : "";
  };
  return (
    <View
      onMouseEnter={() => hovered.set(true)}
      onMouseLeave={() => hovered.set(false)}
      style={{
        height: 27,
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingLeft: 6,
        paddingRight: 2,
        borderRadius: M.rowRadius,
        backgroundColor: selected() ? T.selected : hovered() ? T.hover : "transparent",
      }}
    >
      <Text
        style={{
          width: 12,
          color: color(),
          fontSize: M.tiny,
          fontWeight: "700",
          fontFamily: T.mono,
          flexShrink: 0,
        }}
      >
        {kind() ? CHANGE_LETTERS[kind()!] : "·"}
      </Text>
      <Button
        onPress={() => void openDiff(props.status().path, props.staged)}
        tooltip={<TooltipHint text={props.status().relPath} />}
        style={{
          flex: 1,
          minWidth: 0,
          height: 25,
          flexDirection: "row",
          alignItems: "center",
          gap: 5,
          paddingHorizontal: 2,
          borderRadius: M.controlRadius,
          cursor: "pointer",
        }}
        focusVisibleStyle={focusRing}
        accessibilityLabel={`Open diff for ${props.status().relPath}`}
      >
        <Text
          style={{
            flexShrink: 1,
            minWidth: 0,
            color: selected() ? T.fgStrong : T.fg,
            fontSize: M.small,
            fontWeight: selected() ? "500" : "400",
            fontFamily: T.ui,
            numberOfLines: 1,
          }}
        >
          {fileName()}
        </Text>
        <If when={!!dirName()}>
          <Text
            style={{
              flex: 1,
              minWidth: 0,
              color: selected() ? T.selectedMuted : T.faint,
              fontSize: fs(10),
              fontFamily: T.ui,
              numberOfLines: 1,
            }}
          >
            {dirName()}
          </Text>
        </If>
      </Button>
      <View style={{ flexDirection: "row", alignItems: "center", opacity: hovered() || selected() ? 1 : 0.4 }}>
        <IconButton
          icon={props.staged ? "remove" : "add"}
          label={`${props.staged ? "Unstage" : "Stage"} ${props.status().relPath}`}
          size={12}
          disabled={isBusy()}
          style={{ width: 20, height: 20 }}
          onPress={() => {
            const path = props.status().path;
            void (props.staged ? unstage([path]) : stage([path]));
          }}
        />
        <If when={!props.staged}>
          <IconButton
            icon="discard"
            label={`Discard changes in ${props.status().relPath}`}
            size={12}
            style={{ width: 20, height: 20 }}
            onPress={() => requestDiscard([props.status().path])}
          />
        </If>
      </View>
    </View>
  );
}
export function CommitFooter(props: { mobile?: boolean } = {}) {
  const pluginItems = () => pluginCommitMenus();
  const canCommit = () =>
    !isBusy() && commitMessage().trim().length > 0 && (changeRows().length > 0 || amend());
  const runCommit = async (andPush: boolean) => {
    if (!canCommit()) return;
    const id = await commit(commitMessage(), { amend: amend(), paths: commitPaths() });
    if (id) closeDiff();
    if (id && andPush) await push();
  };
  const status = () => {
    if (committing()) return "Committing…";
    if (pushing()) return "Pushing…";
    if (staging()) return "Staging…";
    return lastCommit() ? lastCommit().slice(0, 7) : "";
  };
  return (
    <View
      style={{
        flexShrink: 0,
        paddingHorizontal: props.mobile ? 16 : 8,
        paddingTop: props.mobile ? 8 : 8,
        paddingBottom: props.mobile ? 16 : 8,
        gap: props.mobile ? 12 : 6,
        borderTopWidth: props.mobile ? 0 : 1,
        borderTopColor: T.border,
      }}
      onMouseMove={(event) => moveCommitHeightDrag(event.pagePosition)}
      onMouseUp={endCommitHeightDrag}
      onMouseLeave={endCommitHeightDrag}
    >
      <If when={!props.mobile}>
        <View
          onPressDown={(event) => beginCommitHeightDrag(event.pagePosition)}
          style={{ height: 5, marginTop: -3, marginBottom: -2, borderRadius: 3, cursor: "row-resize" }}
          hoverStyle={{ backgroundColor: T.accent }}
          accessibilityLabel="Resize commit message"
          accessibilityHint="Drag up or down to resize the commit message"
        />
      </If>
      <Input autoCorrect={false}
        value={commitMessage()}
        onChange={({ value }) => commitMessage.set(value)}
        multiline
        submitBehavior="newline"
        accessibilityLabel="Commit message"
        placeholder="Commit message"
        autoComplete="off"
        readonly={isBusy()}
        style={{
          height: props.mobile ? 96 : commitMessageHeight(),
          minHeight: 44,
          maxHeight: 220,
          paddingHorizontal: props.mobile ? 12 : 8,
          paddingVertical: props.mobile ? 10 : 6,
          lineHeight: props.mobile ? fs(20) : fs(17),
          borderRadius: props.mobile ? 10 : M.controlRadius,
          borderWidth: 1,
          borderColor: T.borderStrong,
          backgroundColor: props.mobile ? T.elev : T.island,
          color: T.fg,
          fontSize: props.mobile ? fs(14) : M.ui,
          fontFamily: T.ui,
          placeholderColor: props.mobile ? T.subtle : T.faint,
        }}
        focusStyle={{ borderColor: T.accent }}
      />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <AmendToggle mobile={props.mobile} />
        <IconButton
          icon="settings"
          label="Commit options"
          size={props.mobile ? 17 : 14}
          style={{ width: props.mobile ? 36 : 22, height: props.mobile ? 36 : 22 }}
          onPress={() => commitOptionsOpen.set(true)}
        />
        <If when={pluginItems().length > 0}>
          <Menu
            offset={3}
            placement="bottom"
            align="start"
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
              <IconButton
                icon="more"
                label="Commit message plugin actions"
                size={props.mobile ? 17 : 14}
                style={{ width: props.mobile ? 36 : 22, height: props.mobile ? 36 : 22 }}
                onPress={() => {}}
              />
            }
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
          </Menu>
        </If>
        <View style={{ flex: 1, minWidth: 0 }} />
        <Text
          style={{
            color: T.faint,
            fontSize: M.tiny,
            fontFamily: T.ui,
            numberOfLines: 1,
          }}
        >
          {status()}
        </Text>
      </View>
      <View style={{ flexDirection: "row", gap: props.mobile ? 8 : 5, alignItems: "center" }}>
        <GitButton
          label="Commit"
          icon="commit"
          primary
          mobile={props.mobile}
          flex={1}
          disabled={!canCommit()}
          busy={committing()}
          onPress={() => void runCommit(false)}
        />
        <GitButton
          label="Commit & Push"
          mobile={props.mobile}
          flex={1}
          disabled={!canCommit()}
          busy={committing()}
          onPress={() => void runCommit(true)}
        />
        <IconButton
          icon="push"
          label={pushing() ? "Pushing…" : "Push"}
          size={props.mobile ? 17 : 14}
          disabled={isBusy()}
          busy={pushing()}
          style={{ width: props.mobile ? 42 : 26, height: props.mobile ? 42 : 26 }}
          onPress={() => void push()}
        />
      </View>
    </View>
  );
}
export function DiscardDialog() {
  const paths = () => discardTarget() ?? [];
  return (
    <Dialog
      open={discardTarget() !== null}
      animation="fade"
      accessibilityLabel="Discard changes"
      onOpenChange={(event) => {
        if (!event.open) cancelDiscard();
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
          Discard changes?
        </Text>
        <Text style={{ color: T.muted, fontSize: M.small, lineHeight: fs(18), fontFamily: T.ui }}>
          {paths().length === 1
            ? `Revert ${paths()[0].slice(paths()[0].lastIndexOf("/") + 1)} to the index. This cannot be undone.`
            : `Revert ${paths().length} files to the index. This cannot be undone.`}
        </Text>
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 2 }}>
          <Button
            onPress={cancelDiscard}
            disabled={discarding()}
            style={{ height: 28, paddingHorizontal: 12, borderRadius: M.controlRadius, cursor: "pointer" }}
            hoverStyle={{ backgroundColor: T.hover }}
            disabledStyle={disabled}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Cancel discard"
          >
            <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Cancel</Text>
          </Button>
          <Button
            onPress={() => void confirmDiscard()}
            disabled={discarding()}
            style={{ height: 28, paddingHorizontal: 14, borderRadius: M.controlRadius, backgroundColor: T.danger, cursor: "pointer" }}
            hoverStyle={{ filter: "brightness(1.08)" }}
            disabledStyle={disabled}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Discard changes"
          >
            <Text style={{ color: T.onDanger, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>
              {discarding() ? "Discarding…" : "Discard"}
            </Text>
          </Button>
        </View>
      </View>
    </Dialog>
  );
}
