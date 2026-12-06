// nsh's Button lays its children out at the content box's top-left; wrapping
// them in a full-size row centers the label vertically (and keeps flex
// children, e.g. a label that fills the button, working).
import { View } from "nsh";
import { Button as BaseButton } from "nsh/base";
import type { ButtonProps } from "nsh/base";

function styleValue<T>(style: ButtonProps["style"], key: string): T | undefined {
  if (!style) return undefined;
  if (Array.isArray(style)) {
    for (let index = style.length - 1; index >= 0; index--) {
      const found = styleValue<T>(style[index] as ButtonProps["style"], key);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  return (style as Record<string, unknown>)[key] as T | undefined;
}

export function Button(props: ButtonProps) {
  const gap = styleValue<number>(props.style, "gap");
  const flexDirection = styleValue<"row" | "column">(props.style, "flexDirection") ?? "row";
  const alignItems = styleValue<string>(props.style, "alignItems") ?? (flexDirection === "column" ? "stretch" : "center");
  const justifyContent = styleValue<string>(props.style, "justifyContent") ?? "flex-start";
  return (
    <BaseButton {...props}>
      <View
        style={{
          width: "100%",
          height: "100%",
          paddingTop: 1,
          flexDirection,
          alignItems: alignItems as any,
          justifyContent: justifyContent as any,
          gap,
        }}
      >
        {props.children}
      </View>
    </BaseButton>
  );
}
