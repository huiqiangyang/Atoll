import { View, signal } from "nsh";
import { T } from "./theme";
import { cancelDockDrag } from "./tools";
import {
  beginResize,
  endResize,
  resetSize,
  resizing,
  type ResizeSide,
} from "./layout";

/** The 6 px island gap as a divider: a faint 1 px rule that becomes the
 *  accent while dragged. Double-click restores the IDE default. */
export function ResizeHandle(props: { side: ResizeSide }) {
  const hovered = signal(false);
  const vertical = () => props.side !== "bottom";
  const active = () => resizing() === props.side || hovered();
  return (
    <View
      onPressDown={(event) => {
        cancelDockDrag();
        beginResize(props.side, event.pagePosition);
      }}
      onMouseEnter={() => hovered.set(true)}
      onMouseLeave={() => hovered.set(false)}
      onPress={(event) => {
        if (event.clickCount === 2) {
          endResize();
          resetSize(props.side);
        }
      }}
      style={{
        width: vertical() ? 6 : "100%",
        height: vertical() ? "100%" : 6,
        flexShrink: 0,
        alignItems: "center",
        justifyContent: "center",
        cursor: vertical() ? "col-resize" : "row-resize",
      }}
      hoverStyle={{ backgroundColor: T.stripeHover }}
      accessibilityLabel={`Resize ${props.side} panel`}
      accessibilityHint="Drag to resize; double-click to restore the default"
    >
      <View
        style={
          vertical()
            ? {
                width: 1,
                height: "100%",
                backgroundColor: active() ? T.accent : T.borderStrong,
                opacity: active() ? 1 : 0.28,
              }
            : {
                height: 1,
                width: "100%",
                backgroundColor: active() ? T.accent : T.borderStrong,
                opacity: active() ? 1 : 0.28,
              }
        }
      />
    </View>
  );
}
