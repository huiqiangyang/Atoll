// Replace in Files dialog: query options and a streaming Replace All.
import { Text, View } from "nsh";
import { Dialog, Input } from "nsh/base";
import { Button } from "./ui-button";
import { M, T, disabled, focusRing } from "./theme";
import {
  cancelReplaceInFiles,
  closeReplaceInFiles,
  replaceAllInFiles,
  replaceBusy,
  replaceCase,
  replaceError,
  replaceExclude,
  replaceInclude,
  replaceOpen,
  replacePreserveCase,
  replaceRegex,
  replaceSearch,
  replaceStatus,
  replaceSummary,
  replaceWholeWord,
  replaceWith,
} from "./replace";

function inputStyle() {
  return {
  height: 30,
  paddingHorizontal: 9,
  borderRadius: M.controlRadius,
  borderWidth: 1,
  get borderColor() {
    return T.borderStrong;
  },
  get backgroundColor() {
    return T.island;
  },
  get color() {
    return T.fg;
  },
  fontSize: M.ui,
  fontFamily: T.ui,
  get placeholderColor() {
    return T.faint;
  },
  };
}

function Option(props: { label: string; value: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
  return (
    <Button
      onPress={() => props.onChange(!props.value)}
      selected={props.value}
      disabled={props.disabled}
      style={[
        { height: 24, paddingHorizontal: 8, borderRadius: M.controlRadius, borderWidth: 1, borderColor: T.borderStrong, cursor: "pointer" },
        props.value && { backgroundColor: T.selected, borderColor: T.selectedStrong },
      ]}
      hoverStyle={{ backgroundColor: T.hover }}
      disabledStyle={disabled}
      focusVisibleStyle={focusRing}
      accessibilityLabel={`${props.label}, ${props.value ? "on" : "off"}`}
    >
      <Text style={{ color: props.value ? T.fgStrong : T.muted, fontSize: M.tiny, fontFamily: T.ui }}>{props.label}</Text>
    </Button>
  );
}

export function ReplaceDialog() {
  const close = () => closeReplaceInFiles();
  return (
    <Dialog
      open={replaceOpen()}
      animation="fade"
      accessibilityLabel="Replace in Files"
      onOpenChange={(event) => {
        if (!event.open) close();
      }}
      backdropStyle={{ backgroundColor: T.scrim }}
      style={{
        width: 580,
        maxWidth: "94%",
        margin: "auto",
        borderRadius: M.islandRadius,
        borderWidth: 1,
        borderColor: T.borderStrong,
        backgroundColor: T.popup,
        overflow: "hidden",
        boxShadow: T.shadowDialog,
      }}
    >
      <View style={{ padding: 18, gap: 10 }}>
        <Text style={{ color: T.fgStrong, fontSize: 15, fontWeight: "600", fontFamily: T.ui }}>Replace in Files</Text>
        <Input
          value={replaceSearch()}
          onChange={({ value }) => replaceSearch.set(value)}
          onSubmit={() => void replaceAllInFiles()}
          placeholder="Find"
          autoFocus
          autoComplete="off"
          style={{ ...inputStyle() }}
          focusStyle={{ borderColor: T.accent }}
          accessibilityLabel="Find text"
        />
        <Input
          value={replaceWith()}
          onChange={({ value }) => replaceWith.set(value)}
          placeholder="Replace with"
          autoComplete="off"
          style={{ ...inputStyle() }}
          focusStyle={{ borderColor: T.accent }}
          accessibilityLabel="Replacement text"
        />
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Input
            value={replaceInclude()}
            onChange={({ value }) => replaceInclude.set(value)}
            placeholder="File mask, e.g. *.ts, src/**"
            autoComplete="off"
            style={{ ...inputStyle(), flex: 1, minWidth: 0 }}
            focusStyle={{ borderColor: T.accent }}
            accessibilityLabel="Include files"
          />
          <Input
            value={replaceExclude()}
            onChange={({ value }) => replaceExclude.set(value)}
            placeholder="Exclude"
            autoComplete="off"
            style={{ ...inputStyle(), width: 150 }}
            focusStyle={{ borderColor: T.accent }}
            accessibilityLabel="Exclude files"
          />
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
          <Option label="Regex" value={replaceRegex()} onChange={replaceRegex.set} disabled={replaceBusy()} />
          <Option label="Case sensitive" value={replaceCase()} onChange={replaceCase.set} disabled={replaceBusy()} />
          <Option label="Whole words" value={replaceWholeWord()} onChange={replaceWholeWord.set} disabled={replaceBusy()} />
          <Option label="Preserve case" value={replacePreserveCase()} onChange={replacePreserveCase.set} disabled={replaceBusy()} />
        </View>
        <If when={!!replaceError()}>
          <Text style={{ color: T.danger, fontSize: M.small, lineHeight: 18, fontFamily: T.ui }}>{replaceError()}</Text>
        </If>
        <If when={!!replaceStatus() || !!replaceSummary()}>
          <Text style={{ color: T.faint, fontSize: M.tiny, lineHeight: 17, fontFamily: T.ui }}>
            {replaceSummary() || replaceStatus()}
          </Text>
        </If>
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 2 }}>
          <Button
            onPress={close}
            style={{ height: 28, paddingHorizontal: 12, borderRadius: M.controlRadius, cursor: "pointer" }}
            hoverStyle={{ backgroundColor: T.hover }}
            focusVisibleStyle={focusRing}
            accessibilityLabel={replaceBusy() ? "Cancel replace" : "Close replace"}
          >
            <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>{replaceBusy() ? "Cancel" : "Close"}</Text>
          </Button>
          <If when={replaceBusy()}>
            <Button
              onPress={cancelReplaceInFiles}
              style={{ height: 28, paddingHorizontal: 12, borderRadius: M.controlRadius, borderWidth: 1, borderColor: T.borderStrong, cursor: "pointer" }}
              hoverStyle={{ backgroundColor: T.hover }}
              focusVisibleStyle={focusRing}
              accessibilityLabel="Stop replacing"
            >
              <Text style={{ color: T.fg, fontSize: M.small, fontFamily: T.ui }}>Stop</Text>
            </Button>
          </If>
          <Button
            onPress={() => void replaceAllInFiles()}
            disabled={!replaceSearch().trim() || replaceBusy()}
            style={{ height: 28, paddingHorizontal: 14, borderRadius: M.controlRadius, backgroundColor: T.accent, cursor: "pointer" }}
            hoverStyle={{ filter: "brightness(1.08)" }}
            disabledStyle={disabled}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Replace all"
          >
            <Text style={{ color: T.onAccent, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>
              {replaceBusy() ? "Replacing…" : "Replace All"}
            </Text>
          </Button>
        </View>
      </View>
    </Dialog>
  );
}
