import { Image, Text, View, platform } from "nsh";
import { Tooltip } from "nsh/base";
import { Button } from "./ui-button";
import { iconAsset } from "./icons";
import { M, T, disabled as disabledStyle, focusRing, fs } from "./theme";
import { project } from "./workbench";
export function Icon(props: { name: string; size?: number; opacity?: number; unfiltered?: boolean; onAccent?: boolean }) {
  const size = props.size ?? 16;
  const monochrome =
    !props.unfiltered &&
    !props.name.startsWith("file-") &&
    !props.name.startsWith("fileIcon/") &&
    !props.name.startsWith("iconTheme/") &&
    props.name !== "atoll-mark";
  const native = platform.os !== "web";
  const tintStyle = props.onAccent
    ? native
      ? { tintColor: T.onAccent }
      : { filter: "brightness(0) invert(1)" }
    : monochrome
      ? native
        ? { tintColor: T.muted }
        : { filter: T.iconFilter }
      : {};
  return (
    <Image
      src={iconAsset(props.name)}
      style={{
        width: size,
        height: size,
        opacity: props.opacity ?? 1,
        objectFit: "contain",
        // Some native image hosts inherit the window's opaque fill; icons are
        // glyphs on transparent SVGs and must never paint a square behind them.
        backgroundColor: "transparent",
        // CSS filters on a native SVG image paint an opaque matte on macOS.
        // Tint its alpha instead; the web renderer keeps the filter path.
        ...tintStyle,
      }}
    />
  );
}
export function IconButton(props: {
  icon: string;
  label: string;
  size?: number;
  active?: boolean;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  style?: Record<string, unknown>;
  unfiltered?: boolean;
  onAccent?: boolean;
}) {
  return (
    <Button
      onPress={props.onPress}
      disabled={props.disabled}
      busy={props.busy}
      disabledStyle={disabledStyle}
      style={[
        {
          width: 30,
          height: 30,
          borderRadius: M.controlRadius,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: props.active ? T.stripeSelected : "transparent",
          cursor: "pointer",
        },
        props.style,
      ]}
      tooltip={<TooltipHint text={props.label} />}
      hoverStyle={{ backgroundColor: props.active ? T.stripeSelected : T.stripeHover }}
      focusVisibleStyle={focusRing}
      accessibilityLabel={props.label}
    >
      <Icon name={props.icon} size={props.size ?? 20} unfiltered={props.unfiltered} onAccent={props.onAccent} />
    </Button>
  );
}
export function TooltipHint(props: { text: string; placement?: "top" | "bottom" | "left" | "right" }) {
  return (
    <Tooltip
      placement={props.placement ?? "bottom"}
      offset={5}
      delay={400}
      style={{
        maxWidth: 280,
        paddingHorizontal: 8,
        paddingVertical: 5,
        borderRadius: 6,
        borderWidth: 1,
        borderColor: T.borderStrong,
        backgroundColor: T.popup,
        boxShadow: T.shadowMenu,
      }}
    >
      <Text style={{ color: T.fg, fontSize: M.tiny, fontFamily: T.ui }}>{props.text}</Text>
    </Tooltip>
  );
}
export function projectLabel(): string {
  return project()?.displayName || project()?.name || "Atoll";
}
export function projectInitials(name: string): string {
  const parts = name.split(/[-_\s]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return name.slice(0, 2).toUpperCase();
}
export function projectHue(name: string): number {
  let hue = 0;
  for (let i = 0; i < name.length; i++) hue = (hue * 31 + name.charCodeAt(i)) % 360;
  return hue;
}
export function ProjectAvatar(props: { name: string; size?: number }) {
  const size = props.size ?? 20;
  const hue = projectHue(props.name);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: M.controlRadius,
        alignItems: "center",
        justifyContent: "center",
        backgroundImage: `linear-gradient(135deg, hsl(${hue} 62% 58%), hsl(${(hue + 28) % 360} 62% 44%))`,
      }}
    >
      <Text
        style={{
          color: T.onAccent,
          fontSize: Math.max(8, Math.round(size * 0.42)),
          fontWeight: "600",
          fontFamily: T.ui,
        }}
      >
        {projectInitials(props.name)}
      </Text>
    </View>
  );
}
export const panelHeaderStyle = {
  height: M.header,
  flexShrink: 0,
  flexDirection: "row",
  alignItems: "center",
  gap: 4,
  paddingHorizontal: 8,
} as const;
export function panelTitleStyle() {
  return {
  flex: 1,
  minWidth: 0,
  get color() {
    return T.fgStrong;
  },
  fontSize: M.ui,
  fontFamily: T.ui,
  numberOfLines: 1,
  };
}
export const smallIconButtonStyle = { width: 22, height: 22 } as const;

/** A labelled press control with a border; `active` marks the selected one of a group. */
export function Choice(props: {
  label: string;
  danger?: boolean;
  disabled?: boolean;
  active?: boolean;
  onPress: () => void;
}) {
  return (
    <Button
      onPress={props.onPress}
      disabled={props.disabled}
      style={{
        height: 26,
        paddingHorizontal: 10,
        borderRadius: M.controlRadius,
        borderWidth: 1,
        borderColor: props.active ? T.accent : props.danger ? T.danger : T.borderStrong,
        backgroundColor: props.active ? T.stripeSelected : props.danger ? "transparent" : T.island,
        cursor: "pointer",
      }}
      hoverStyle={{ backgroundColor: T.hover }}
      disabledStyle={disabledStyle}
      focusVisibleStyle={focusRing}
      accessibilityLabel={props.label}
    >
      <Text
        style={{
          color: props.active ? T.fgStrong : props.danger ? T.danger : T.fg,
          fontSize: M.small,
          fontWeight: "500",
          fontFamily: T.ui,
        }}
      >
        {props.label}
      </Text>
    </Button>
  );
}
