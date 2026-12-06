import { Text, View } from "nsh";
import { M, T } from "./theme";
import { dockingDrag, type Slot } from "./tools";

function Zone(props: { slot: Slot; label: string; style: Record<string, unknown> }) {
  const active = () => dockingDrag()?.target === props.slot;
  return (
    <View
      style={[
        {
          position: "absolute",
          borderRadius: M.islandRadius,
          borderWidth: 1,
          borderColor: active() ? T.accent : T.borderStrong,
          backgroundColor: active() ? T.selected : T.scrim,
          alignItems: "center",
          justifyContent: "center",
        },
        props.style,
      ]}
    >
      <Text
        style={{
          color: active() ? T.fgStrong : T.muted,
          fontSize: M.small,
          fontWeight: "600",
          fontFamily: T.ui,
        }}
      >
        {props.label}
      </Text>
    </View>
  );
}

/** Drop targets shown while a tool-window header is dragged. The top 80% is
 *  split into left/right; the bottom 20% is a full-width dock target. */
export function DockZones() {
  return (
    <If when={dockingDrag()?.active}>
      <View
        style={{
          position: "absolute",
          left: 0,
          top: 0,
          width: "100%",
          height: "100%",
          zIndex: 70,
          pointerEvents: "none",
        }}
      >
        <Zone slot="left" label="Dock left" style={{ left: 8, top: 48, width: "17%", height: "72%" }} />
        <Zone slot="right" label="Dock right" style={{ right: 8, top: 48, width: "17%", height: "72%" }} />
        <Zone slot="bottom" label="Dock bottom" style={{ left: "18%", right: "18%", bottom: 8, height: "18%" }} />
      </View>
    </If>
  );
}
