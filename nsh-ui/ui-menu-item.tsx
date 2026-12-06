// MenuItem (like Button) lays its children at the content box's top-left.
// A full-size row keeps labels and checked indicators vertically centered.
import { View } from "nsh";
import { MenuItem as BaseMenuItem } from "nsh/base";
import type { MenuItemProps } from "nsh/base";

function styleValue<T>(style: MenuItemProps["style"], key: string): T | undefined {
  if (!style) return undefined;
  if (Array.isArray(style)) {
    for (let index = style.length - 1; index >= 0; index--) {
      const found = styleValue<T>(style[index] as MenuItemProps["style"], key);
      if (found !== undefined) return found;
    }
    return undefined;
  }
  return (style as Record<string, unknown>)[key] as T | undefined;
}

export function MenuItem(props: MenuItemProps) {
  const gap = styleValue<number>(props.style, "gap");
  return (
    <BaseMenuItem {...props}>
      <View
        style={{
          width: "100%",
          height: "100%",
          flexDirection: "row",
          alignItems: "center",
          gap,
        }}
      >
        {props.children}
      </View>
    </BaseMenuItem>
  );
}
