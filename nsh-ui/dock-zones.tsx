import { Text, View } from "nsh";
import { M, T } from "./theme";
import { DOCK_GEOMETRY, dockingDrag, type Slot } from "./tools";

const SIDE_WIDTH = `${DOCK_GEOMETRY.sideWidth * 100}%`;
const SIDE_HEIGHT = `${DOCK_GEOMETRY.sideHeight * 100}%`;
const BOTTOM_HEIGHT = `${DOCK_GEOMETRY.bottomHeight * 100}%`;
const BOTTOM_SIDE = `${DOCK_GEOMETRY.bottomSide * 100}%`;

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
        <Zone slot="left" label="Dock left" style={{ left: DOCK_GEOMETRY.inset, top: DOCK_GEOMETRY.sideTop, width: SIDE_WIDTH, height: SIDE_HEIGHT }} />
        <Zone slot="right" label="Dock right" style={{ right: DOCK_GEOMETRY.inset, top: DOCK_GEOMETRY.sideTop, width: SIDE_WIDTH, height: SIDE_HEIGHT }} />
        <Zone slot="bottom" label="Dock bottom" style={{ left: BOTTOM_SIDE, right: BOTTOM_SIDE, bottom: DOCK_GEOMETRY.inset, height: BOTTOM_HEIGHT }} />
      </View>
    </If>
  );
}
