// A read-only three-way conflict view for the Git tool window. The host's
// conflict versions are shown as Ours | Base | Theirs (plus the merged result
// when it has one); resolution is whole-file: accept a side or mark resolved.
import { Text, View, effect, signal } from "nsh";
import { Dialog, Editor } from "nsh/base";
import { Button } from "./ui-button";
import { M, T, disabled, focusRing, fs } from "./theme";
import { Icon, IconButton } from "./ui";
import { errorText, rpc } from "./rpc";
import { acceptConflict, isBusy, markResolved } from "./git";
import { prefs } from "./settings";
import { languageFor, relativePath } from "./workbench";
import { codeFontStack } from "./fonts";
type MergeSides = {
  operation: string | null;
  reversed: boolean;
  branch: string | null;
  commit?: string | null;
  otherBranch?: string | null;
};
export type MergeVersions = {
  binary?: boolean;
  base: string | null;
  ours: string | null;
  theirs: string | null;
  merged: string | null;
  sides: MergeSides | null;
};
export type MergeTarget = { path: string; title: string };
export const mergeTarget = signal<MergeTarget | null>(null);
export const mergeVersions = signal<MergeVersions | null>(null);
export const mergeLoading = signal(false);
export const mergeError = signal("");
export const mergeBusy = signal(false);
let mergeSeq = 0;
export function openMerge(path: string): void {
  mergeTarget.set({ path, title: relativePath(path) });
}
export function closeMerge(): void {
  if (mergeBusy()) return;
  mergeSeq++;
  mergeTarget.set(null);
  mergeVersions.set(null);
  mergeLoading.set(false);
  mergeError.set("");
}
function isBinaryVersions(value: MergeVersions): boolean {
  if (value.binary) return true;
  return [value.base, value.ours, value.theirs, value.merged].some(
    (text) => typeof text === "string" && text.includes("\0"),
  );
}
function operationLabel(operation: string | null | undefined): string {
  if (!operation) return "Conflict";
  const text = operation.replace(/[-_]/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
function sidesSummary(sides: MergeSides | null): string {
  if (!sides) return "Conflict resolution";
  const parts = [operationLabel(sides.operation)];
  if (sides.branch) parts.push(sides.branch);
  if (sides.otherBranch) parts.push(`from ${sides.otherBranch}`);
  else if (sides.commit) parts.push(`from ${sides.commit.slice(0, 7)}`);
  if (sides.reversed) parts.push("sides swapped");
  return parts.join(" · ");
}
function oursLabel(sides: MergeSides | null): string {
  return sides?.branch ? `Ours · ${sides.branch}` : "Ours";
}
function theirsLabel(sides: MergeSides | null): string {
  if (sides?.otherBranch) return `Theirs · ${sides.otherBranch}`;
  if (sides?.commit) return `Theirs · ${sides.commit.slice(0, 7)}`;
  return "Theirs";
}
function PaneHeader(props: { label: string; detail?: string }) {
  return (
    <View
      style={{
        height: 29,
        flexShrink: 0,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: 8,
        borderBottomWidth: 1,
        borderBottomColor: T.border,
        backgroundColor: T.elev,
      }}
    >
      <Text
        style={{
          flex: 1,
          minWidth: 0,
          color: T.fgStrong,
          fontSize: M.tiny,
          fontWeight: "600",
          fontFamily: T.ui,
          numberOfLines: 1,
        }}
      >
        {props.label}
      </Text>
      <If when={props.detail}>
        <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
          {props.detail}
        </Text>
      </If>
    </View>
  );
}
function MergePane(props: { label: string; detail?: string; text: string | null; path: string }) {
  const pref = () => prefs();
  return (
    <View
      testID={`merge-pane-${props.label.toLowerCase().replace(/[^a-z]+/g, "-")}`}
      style={{
        flex: 1,
        minWidth: 0,
        minHeight: 0,
        flexDirection: "column",
        borderRadius: M.controlRadius,
        borderWidth: 1,
        borderColor: T.borderStrong,
        backgroundColor: T.island,
        overflow: "hidden",
      }}
    >
      <PaneHeader label={props.label} detail={props.detail ?? (props.text === null ? "missing" : undefined)} />
      <Editor
        value={props.text ?? ""}
        language={languageFor(props.path) || "text"}
        readOnly
        lineNumbers
        softWrap={false}
        fontFamily={codeFontStack()}
        fontSize={pref().editorFontSize}
        lineHeight={Math.max(14, pref().editorLineHeight - 2)}
        scrollBeyondLastLine={2}
        activeLine
        style={{ flex: 1, minHeight: 0 }}
        accessibilityLabel={`${props.label} version of the conflict`}
      />
    </View>
  );
}
function ResultPane(props: { text: string; path: string }) {
  const pref = () => prefs();
  return (
    <View
      style={{
        height: 170,
        flexShrink: 0,
        flexDirection: "column",
        borderRadius: M.controlRadius,
        borderWidth: 1,
        borderColor: T.borderStrong,
        backgroundColor: T.island,
        overflow: "hidden",
      }}
    >
      <PaneHeader label="Merged result" detail="conflict markers preserved" />
      <Editor
        value={props.text}
        language={languageFor(props.path) || "text"}
        readOnly
        lineNumbers
        softWrap={false}
        fontFamily={codeFontStack()}
        fontSize={pref().editorFontSize}
        lineHeight={Math.max(14, pref().editorLineHeight - 2)}
        scrollBeyondLastLine={2}
        activeLine
        style={{ flex: 1, minHeight: 0 }}
        accessibilityLabel="Merged result of the conflict"
      />
    </View>
  );
}
function ActionButton(props: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  primary?: boolean;
}) {
  return (
    <Button
      onPress={props.onPress}
      disabled={props.disabled}
      accessibilityLabel={props.label}
      style={{
        height: 28,
        paddingHorizontal: 12,
        borderRadius: M.controlRadius,
        borderWidth: 1,
        borderColor: props.primary ? T.accent : T.borderStrong,
        backgroundColor: props.primary ? T.accent : T.elev,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        cursor: "pointer",
      }}
      hoverStyle={props.primary ? { filter: "brightness(1.08)" } : { backgroundColor: T.hover }}
      focusVisibleStyle={focusRing}
      disabledStyle={disabled}
    >
      <Text
        style={{
          color: props.primary ? T.onAccent : T.fg,
          fontSize: M.small,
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
export function MergeDialog() {
  const target = () => mergeTarget();
  const versions = () => mergeVersions();
  const loading = () => mergeLoading();
  const error = () => mergeError();
  const busy = () => mergeBusy();
  const binary = () => {
    const value = versions();
    return !!value && isBinaryVersions(value);
  };
  const sides = () => versions()?.sides ?? null;
  effect(() => {
    const current = mergeTarget();
    if (!current) return;
    const seq = ++mergeSeq;
    mergeVersions.set(null);
    mergeLoading.set(true);
    mergeError.set("");
    void (async () => {
      try {
        const value = await rpc.invoke<MergeVersions>("vcs_conflict_versions", {
          path: current.path,
        });
        if (seq !== mergeSeq) return;
        mergeVersions.set(value);
      } catch (failure) {
        if (seq !== mergeSeq) return;
        mergeError.set(errorText(failure));
      } finally {
        if (seq === mergeSeq) mergeLoading.set(false);
      }
    })();
  });
  const run = async (action: (path: string) => Promise<boolean>): Promise<void> => {
    const current = target();
    if (!current || busy()) return;
    mergeBusy.set(true);
    try {
      if (await action(current.path)) {
        mergeSeq++;
        mergeTarget.set(null);
        mergeVersions.set(null);
        mergeError.set("");
      }
    } finally {
      mergeBusy.set(false);
    }
  };
  const close = () => closeMerge();
  return (
    <Dialog
      open={target() !== null}
      animation="fade"
      accessibilityLabel="Resolve conflict"
      onOpenChange={(event) => {
        if (!event.open) close();
      }}
      backdropStyle={{ backgroundColor: T.scrim }}
      style={{
        width: 900,
        maxWidth: "96%",
        height: 620,
        maxHeight: "92%",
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
        <View
          style={{
            height: 44,
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            paddingHorizontal: 16,
            borderBottomWidth: 1,
            borderBottomColor: T.border,
          }}
        >
          <Icon name="tw-vcs" size={15} />
          <Text
            style={{
              flex: 1,
              minWidth: 0,
              color: T.fgStrong,
              fontSize: fs(15),
              fontWeight: "600",
              fontFamily: T.ui,
              numberOfLines: 1,
            }}
          >
            {`Merge · ${target()?.title ?? ""}`}
          </Text>
          <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
            {sidesSummary(sides())}
          </Text>
          <IconButton
            icon="close"
            label="Close merge view"
            size={14}
            style={{ width: 24, height: 24 }}
            onPress={close}
          />
        </View>
        <If when={loading()}>
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>
              Loading conflict versions…
            </Text>
          </View>
        </If>
        <If when={error()}>
          <View style={{ flex: 1, padding: 18 }}>
            <Text style={{ color: T.danger, fontSize: M.small, lineHeight: fs(18), fontFamily: T.ui }}>
              {error()}
            </Text>
          </View>
        </If>
        <If when={!loading() && !error() && binary()}>
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 24, gap: 5 }}>
            <Icon name="file-unknown" size={22} opacity={0.55} />
            <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>
              Binary conflict — text versions cannot be shown.
            </Text>
            <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui, textAlign: "center" }}>
              Accept Ours, Accept Theirs or Mark Resolved still apply to the whole file.
            </Text>
          </View>
        </If>
        <If when={!loading() && !error() && !binary() && versions()}>
          <View style={{ flex: 1, minHeight: 0, flexDirection: "column", gap: 8, padding: 12 }}>
            <View style={{ flexShrink: 0, gap: 2 }}>
              <Text style={{ color: T.fg, fontSize: M.small, fontFamily: T.ui }}>
                {sidesSummary(sides())}
              </Text>
              <Text style={{ color: T.faint, fontSize: M.tiny, lineHeight: fs(16), fontFamily: T.ui }}>
                Read-only 3-way view. Accept one side or mark the file resolved; manual editing is
                not available here.
              </Text>
            </View>
            <View style={{ flex: 1, minHeight: 0, flexDirection: "row", gap: 8 }}>
              <MergePane
                label={oursLabel(sides())}
                text={versions()!.ours}
                path={target()?.path ?? ""}
              />
              <MergePane
                label="Base"
                text={versions()!.base}
                path={target()?.path ?? ""}
              />
              <MergePane
                label={theirsLabel(sides())}
                text={versions()!.theirs}
                path={target()?.path ?? ""}
              />
            </View>
            <If when={versions()?.merged !== null}>
              <ResultPane text={versions()?.merged ?? ""} path={target()?.path ?? ""} />
            </If>
          </View>
        </If>
        <View
          style={{
            height: 52,
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            paddingHorizontal: 16,
            borderTopWidth: 1,
            borderTopColor: T.border,
          }}
        >
          <Text style={{ flex: 1, minWidth: 0, color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>
            {busy() ? "Working…" : "Whole-file resolution"}
          </Text>
          <ActionButton
            label="Accept Ours"
            disabled={!versions() || busy() || isBusy()}
            onPress={() => void run((path) => acceptConflict(path, "ours"))}
          />
          <ActionButton
            label="Accept Theirs"
            disabled={!versions() || busy() || isBusy()}
            onPress={() => void run((path) => acceptConflict(path, "theirs"))}
          />
          <ActionButton
            label="Mark Resolved"
            primary
            disabled={!versions() || busy() || isBusy()}
            onPress={() => void run((path) => markResolved(path))}
          />
          <ActionButton label="Close" disabled={busy()} onPress={close} />
        </View>
      </View>
    </Dialog>
  );
}
