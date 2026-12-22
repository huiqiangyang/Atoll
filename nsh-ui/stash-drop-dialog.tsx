// Confirmation for dropping a stash, shared by the desktop Git tool window and
// the mobile Git screen so both guard the destructive action the same way.
import { Text, View } from "nsh";
import { Dialog } from "nsh/base";
import { Button } from "./ui-button";
import { M, T, disabled, focusRing, fs } from "./theme";
import { cancelDropStash, confirmDropStash, stashDropTarget, stashWorking } from "./git";

export function StashDropDialog() {
  const target = () => stashDropTarget();
  const close = () => cancelDropStash();
  const submit = async () => {
    await confirmDropStash();
  };
  return (
    <Dialog
      open={target() !== null}
      animation="fade"
      accessibilityLabel="Drop Stash"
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
          Drop Stash
        </Text>
        <Text style={{ color: T.muted, fontSize: M.small, lineHeight: fs(18), fontFamily: T.ui }}>
          {`Drop stash #${target()?.index} ${target()?.message || "(no message)"}? This cannot be undone.`}
        </Text>
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 2 }}>
          <Button
            onPress={close}
            disabled={stashWorking()}
            style={{ height: 28, paddingHorizontal: 12, borderRadius: M.controlRadius, cursor: "pointer" }}
            hoverStyle={{ backgroundColor: T.hover }}
            disabledStyle={disabled}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Cancel drop stash"
          >
            <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Cancel</Text>
          </Button>
          <Button
            onPress={() => void submit()}
            disabled={stashWorking()}
            style={{ height: 28, paddingHorizontal: 14, borderRadius: M.controlRadius, backgroundColor: T.danger, cursor: "pointer" }}
            hoverStyle={{ filter: "brightness(1.08)" }}
            disabledStyle={disabled}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Drop stash"
          >
            <Text style={{ color: T.onDanger, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>
              {stashWorking() ? "Dropping…" : "Drop"}
            </Text>
          </Button>
        </View>
      </View>
    </Dialog>
  );
}
