// One draggable divider for every resizable surface. The caller owns the drag
// state; this component owns the hit area, cursor, hover/drag accent and the
// accessibility label. Double-click resets the surface (see `onPress`).
import { View, signal } from "nsh";
import { T } from "./theme";

export function Splitter(props: {
  orientation: "horizontal" | "vertical";
  active: boolean;
  label: string;
  onPressDown: (event: { pagePosition: { x: number; y: number } }) => void;
  /** Called on press; `clickCount === 2` means double-click. */
  onPress?: (event: { clickCount: number }) => void;
  absolute?: boolean;
  style?: Record<string, unknown>;
}) {
  const hovered = signal(false);
  const vertical = () => props.orientation === "vertical";
  const lit = () => props.active || hovered();
  const base = props.absolute
    ? ({
        position: "absolute",
        width: vertical() ? 7 : "100%",
        cursor: vertical() ? "col-resize" : "row-resize",
      } as const)
    : ({
        width: vertical() ? 7 : "100%",
        height: vertical() ? "100%" : 7,
        flexShrink: 0,
        cursor: vertical() ? "col-resize" : "row-resize",
      } as const);
  return (
    <View
      onPressDown={(event) => props.onPressDown(event)}
      onPress={(event) => props.onPress?.(event)}
      onMouseEnter={() => hovered.set(true)}
      onMouseLeave={() => hovered.set(false)}
      style={[
        base,
        {
          alignItems: "center",
          justifyContent: "center",
        },
        props.style,
      ]}
      hoverStyle={{ backgroundColor: T.stripeHover }}
      accessibilityLabel={props.label}
      accessibilityHint="Drag to resize; double-click to restore the default"
    >
      <View
        style={{
          width: vertical() ? 1 : "100%",
          height: vertical() ? "100%" : 1,
          backgroundColor: lit() ? T.accent : T.borderStrong,
          opacity: lit() ? 1 : 0.35,
        }}
      />
    </View>
  );
}
