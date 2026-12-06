// One draggable divider for every resizable surface. The caller owns the drag
// state; this component owns the hit area, cursor, hover/drag accent and the
// accessibility label.
import { View } from "nsh";
import { T } from "./theme";

export function Splitter(props: {
  orientation: "horizontal" | "vertical";
  active: boolean;
  label: string;
  onPressDown: (event: { pagePosition: { x: number; y: number } }) => void;
  absolute?: boolean;
  style?: Record<string, unknown>;
}) {
  const vertical = () => props.orientation === "vertical";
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
    >
      <View
        style={{
          width: vertical() ? 1 : "100%",
          height: vertical() ? "100%" : 1,
          backgroundColor: props.active ? T.accent : T.borderStrong,
          opacity: props.active ? 1 : 0.35,
        }}
      />
    </View>
  );
}
