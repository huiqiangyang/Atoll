// Shared phone-sized chrome ("Tactile Islands"). Keep it here so Agents, Files,
// Git and Settings share one display header, elevated surface, recessed input,
// segmented-control and empty-state language.
import { Text, View } from "nsh";
import { Button } from "./ui-button";
import { Icon, IconButton } from "./ui";
import { M, T, focusRing, fs, themeMode } from "./theme";

/** One type & spacing scale for the phone shell: 21 root display, 16 bar title,
 *  14 row, 13 body, 12 label/meta, 11 micro/tab. Text sizes follow the
 *  interface font size setting; touch metrics stay put. */
export const MOBILE = {
  topBar: 50,
  rootHeader: 58,
  tabBar: 60,
  sectionBar: 34,
  search: 40,
  footer: 28,
  input: 40,
  tap: 44,
  iconButton: 40,
  page: 16,
  radius: 12,
  cardRadius: 14,
  get display() {
    return fs(21);
  },
  get title() {
    return fs(16);
  },
  get row() {
    return fs(14);
  },
  get body() {
    return fs(13);
  },
  get label() {
    return fs(12);
  },
  get meta() {
    return fs(12);
  },
  get section() {
    return fs(12);
  },
  get micro() {
    return fs(11);
  },
  get tab() {
    return fs(11);
  },
};

export function mobileIsDark(): boolean {
  return themeMode() === "dark";
}

export function mobileCardBorder(): string {
  return mobileIsDark() ? "rgba(255, 255, 255, 0.08)" : "rgba(15, 23, 42, 0.08)";
}

export function mobileCardShadow(): string {
  return mobileIsDark() ? "0 4px 16px rgba(0, 0, 0, 0.24)" : "0 2px 10px rgba(15, 23, 42, 0.05)";
}

export function mobileWellBg(): string {
  return mobileIsDark() ? "#131416" : "#f1f3f7";
}

export function mobileDockShadow(): string {
  return mobileIsDark()
    ? "0 10px 28px rgba(0, 0, 0, 0.48), 0 1px 0 rgba(255, 255, 255, 0.06)"
    : "0 8px 24px rgba(15, 23, 42, 0.12), 0 1px 2px rgba(15, 23, 42, 0.05)";
}

/** Tinted semantic wash for status pills and VCS badges. */
export function mobileToneWash(tone: "accent" | "success" | "warning" | "danger" | "neutral"): {
  bg: string;
  border: string;
  fg: string;
} {
  const dark = mobileIsDark();
  switch (tone) {
    case "accent":
      return {
        bg: dark ? "rgba(56, 113, 225, 0.18)" : "rgba(56, 113, 225, 0.11)",
        border: dark ? "rgba(113, 161, 254, 0.28)" : "rgba(56, 113, 225, 0.22)",
        fg: T.link,
      };
    case "success":
      return {
        bg: dark ? "rgba(109, 176, 131, 0.16)" : "rgba(45, 138, 78, 0.10)",
        border: dark ? "rgba(109, 176, 131, 0.28)" : "rgba(45, 138, 78, 0.22)",
        fg: T.success,
      };
    case "warning":
      return {
        bg: dark ? "rgba(213, 150, 55, 0.17)" : "rgba(186, 118, 12, 0.11)",
        border: dark ? "rgba(213, 150, 55, 0.30)" : "rgba(186, 118, 12, 0.24)",
        fg: T.warning,
      };
    case "danger":
      return {
        bg: dark ? "rgba(245, 126, 132, 0.16)" : "rgba(217, 63, 74, 0.10)",
        border: dark ? "rgba(245, 126, 132, 0.30)" : "rgba(217, 63, 74, 0.22)",
        fg: T.danger,
      };
    default:
      return {
        bg: T.chipBg,
        border: mobileCardBorder(),
        fg: T.muted,
      };
  }
}

/** Centered grabber style shared by every mobile bottom Sheet. */
export function mobileSheetGrabber() {
  return {
    alignSelf: "center" as const,
    width: 38,
    height: 4,
    borderRadius: 2,
    get backgroundColor() {
      return T.borderStrong;
    },
    marginTop: 10,
    marginBottom: 4,
  };
}

/** Shared bottom sheet container chrome. */
export function mobileSheetPopupStyle() {
  return {
    get backgroundColor() {
      return T.island;
    },
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    get borderColor() {
      return T.borderStrong;
    },
  };
}

/** Parent directory of a relative path, or empty string for root-level files. */
export function mobileDirName(relPath: string): string {
  const idx = relPath.lastIndexOf("/");
  return idx > 0 ? relPath.slice(0, idx) : "";
}

/** Editorial display header for root mobile tabs (Agents, Files, Git, Settings). */
export function MobileRootHeader(props: {
  title: string;
  badge?: string;
  subtitle?: string;
  leading?: any;
  onTitlePress?: () => void;
  children?: any;
}) {
  const titleBlock = () => (
    <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 10 }}>
      {props.leading}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Text
            style={{
              flexShrink: 1,
              minWidth: 0,
              color: T.fgStrong,
              fontSize: MOBILE.display,
              fontWeight: "700",
              letterSpacing: -0.4,
              fontFamily: T.ui,
              numberOfLines: 1,
            }}
          >
            {props.title}
          </Text>
          <If when={!!props.badge}>
            <View
              style={{
                height: 20,
                paddingHorizontal: 7,
                borderRadius: 999,
                borderWidth: 1,
                borderColor: mobileCardBorder(),
                backgroundColor: T.elev,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ color: T.subtle, fontSize: MOBILE.micro, fontWeight: "600", fontFamily: T.mono }}>
                {props.badge ?? ""}
              </Text>
            </View>
          </If>
        </View>
        <If when={!!props.subtitle}>
          <Text style={{ color: T.subtle, fontSize: MOBILE.micro, fontFamily: T.mono, numberOfLines: 1 }}>
            {props.subtitle ?? ""}
          </Text>
        </If>
      </View>
    </View>
  );
  return (
    <View
      style={{
        minHeight: MOBILE.rootHeader,
        flexShrink: 0,
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        paddingLeft: MOBILE.page,
        paddingRight: 12,
        paddingTop: 6,
        paddingBottom: 4,
        backgroundColor: T.island,
      }}
    >
      <If when={props.onTitlePress} else={titleBlock()}>
        <Button
          onPress={() => props.onTitlePress?.()}
          style={{
            flex: 1,
            minWidth: 0,
            minHeight: 44,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: 6,
            marginLeft: -6,
            borderRadius: 10,
            cursor: "pointer",
          }}
          hoverStyle={{ backgroundColor: T.hover }}
          focusVisibleStyle={focusRing}
          accessibilityLabel={props.title}
        >
          {titleBlock()}
          <Icon name="chevron-down" size={13} opacity={0.65} />
        </Button>
      </If>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>{props.children}</View>
    </View>
  );
}

/** Compact navigation bar for pushed screens (Chat, File, Diff, Commit, New Task). */
export function MobileTopBar(props: {
  title: string;
  subtitle?: string;
  onBack?: () => void;
  onTitlePress?: () => void;
  children?: any;
}) {
  return (
    <View
      style={{
        height: MOBILE.topBar,
        flexShrink: 0,
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingLeft: props.onBack ? 6 : MOBILE.page,
        paddingRight: 10,
        borderBottomWidth: 1,
        borderBottomColor: T.border,
        backgroundColor: T.island,
      }}
    >
      <If when={props.onBack}>
        <IconButton
          icon="chevron-left"
          label="Back"
          size={20}
          style={{ width: MOBILE.iconButton, height: MOBILE.iconButton, borderRadius: 10 }}
          onPress={() => props.onBack?.()}
        />
      </If>
      <If
        when={props.onTitlePress}
        else={
          <View style={{ flex: 1, minWidth: 0, justifyContent: "center", gap: 2 }}>
            <Text style={{ color: T.fgStrong, fontSize: MOBILE.title, fontWeight: "600", letterSpacing: -0.2, fontFamily: T.ui, numberOfLines: 1 }}>
              {props.title}
            </Text>
            <If when={props.subtitle}>
              <Text style={{ color: T.subtle, fontSize: MOBILE.micro, fontFamily: T.ui, numberOfLines: 1 }}>
                {props.subtitle ?? ""}
              </Text>
            </If>
          </View>
        }
      >
        <Button
          onPress={() => props.onTitlePress?.()}
          style={{
            flex: 1,
            minWidth: 0,
            height: 44,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: 4,
            marginLeft: -4,
            borderRadius: M.controlRadius,
            cursor: "pointer",
          }}
          hoverStyle={{ backgroundColor: T.hover }}
          focusVisibleStyle={focusRing}
          accessibilityLabel={props.title}
        >
          <View style={{ flex: 1, minWidth: 0, flexDirection: "column", gap: 2 }}>
            <Text style={{ color: T.fgStrong, fontSize: MOBILE.title, fontWeight: "600", letterSpacing: -0.2, fontFamily: T.ui, numberOfLines: 1 }}>
              {props.title}
            </Text>
            <If when={props.subtitle}>
              <Text style={{ color: T.subtle, fontSize: MOBILE.micro, fontFamily: T.ui, numberOfLines: 1 }}>
                {props.subtitle ?? ""}
              </Text>
            </If>
          </View>
          <Icon name="chevron-down" size={13} opacity={0.65} />
        </Button>
      </If>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 2 }}>{props.children}</View>
    </View>
  );
}

export function MobileSectionHeader(props: { title: string; detail?: string; topGap?: number; children?: any }) {
  return (
    <View
      style={{
        height: MOBILE.sectionBar,
        marginTop: props.topGap ?? 10,
        flexShrink: 0,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: MOBILE.page + 2,
      }}
    >
      <Text
        style={{
          flex: 1,
          minWidth: 0,
          color: T.muted,
          fontSize: MOBILE.label,
          fontWeight: "600",
          letterSpacing: -0.1,
          fontFamily: T.ui,
          numberOfLines: 1,
        }}
      >
        {props.title}
      </Text>
      <If when={props.detail}>
        <Text style={{ color: T.subtle, fontSize: MOBILE.micro, fontFamily: T.mono, numberOfLines: 1 }}>
          {props.detail ?? ""}
        </Text>
      </If>
      {props.children}
    </View>
  );
}

/** Tactile elevated island card used for lists and settings sections. */
export function MobileSurface(props: { children?: any; style?: any }) {
  return (
    <View
      style={[
        {
          marginHorizontal: MOBILE.page,
          borderRadius: MOBILE.cardRadius,
          borderWidth: 1,
          borderColor: mobileCardBorder(),
          backgroundColor: T.elev,
          boxShadow: mobileCardShadow(),
          overflow: "hidden",
        },
        props.style,
      ]}
    >
      {props.children}
    </View>
  );
}

/** Quiet inset hairline separator inside a MobileSurface. */
export function MobileHairline(props: { inset?: number } = {}) {
  return (
    <View
      style={{
        height: 1,
        marginLeft: props.inset ?? MOBILE.page,
        backgroundColor: mobileIsDark() ? "rgba(255, 255, 255, 0.06)" : "rgba(15, 23, 42, 0.06)",
      }}
    />
  );
}

/** Tactile status pill with soft semantic tint. */
export function MobilePill(props: { label: string; tone?: "accent" | "success" | "warning" | "danger" | "neutral"; mono?: boolean }) {
  const tone = () => mobileToneWash(props.tone ?? "neutral");
  return (
    <View
      style={{
        height: 20,
        paddingHorizontal: 7,
        borderRadius: 6,
        borderWidth: 1,
        borderColor: tone().border,
        backgroundColor: tone().bg,
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      <Text
        style={{
          color: tone().fg,
          fontSize: fs(10.5),
          fontWeight: "600",
          fontFamily: props.mono ? T.mono : T.ui,
          numberOfLines: 1,
        }}
      >
        {props.label}
      </Text>
    </View>
  );
}

/** Inset recessed segmented control shared across Git, Commit and Settings. */
export function MobileSegment<V extends string>(props: {
  options: Array<{ value: V; label: string; accessibilityLabel?: string }>;
  value: () => V;
  onChange: (value: V) => void;
  compact?: boolean;
}) {
  const height = props.compact ? 32 : 36;
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        padding: 3,
        gap: 3,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: mobileCardBorder(),
        backgroundColor: mobileWellBg(),
      }}
    >
      <Each of={props.options} key={(item) => item.value}>
        {(item) => {
          const active = () => props.value() === item().value;
          return (
            <Button
              onPress={() => props.onChange(item().value)}
              selected={active()}
              style={[
                {
                  flex: props.compact ? undefined : 1,
                  height: height - 6,
                  paddingHorizontal: props.compact ? 12 : 12,
                  borderRadius: 9,
                  borderWidth: 1,
                  borderColor: active() ? T.selectedStrong : "transparent",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                },
                active() && { backgroundColor: T.selected },
              ]}
              hoverStyle={{ backgroundColor: active() ? T.selected : T.hover }}
              focusVisibleStyle={focusRing}
              accessibilityLabel={item().accessibilityLabel ?? item().label}
            >
              <Text
                style={{
                  color: active() ? T.fgStrong : T.muted,
                  fontSize: props.compact ? MOBILE.micro : MOBILE.body,
                  fontWeight: active() ? "600" : "500",
                  fontFamily: T.ui,
                  numberOfLines: 1,
                }}
              >
                {item().label}
              </Text>
            </Button>
          );
        }}
      </Each>
    </View>
  );
}

export function MobileEmpty(props: { icon: string; title: string; body: string; children?: any }) {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 32, paddingVertical: 44, gap: 10 }}>
      <View
        style={{
          width: 52,
          height: 52,
          borderRadius: 16,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: T.elev,
          borderWidth: 1,
          borderColor: mobileCardBorder(),
          boxShadow: mobileCardShadow(),
        }}
      >
        <Icon name={props.icon} size={23} opacity={0.8} />
      </View>
      <Text style={{ color: T.fgStrong, fontSize: MOBILE.title, fontWeight: "600", letterSpacing: -0.2, fontFamily: T.ui, textAlign: "center" }}>
        {props.title}
      </Text>
      <Text style={{ color: T.subtle, fontSize: MOBILE.body, lineHeight: fs(19), fontFamily: T.ui, textAlign: "center", maxWidth: 280 }}>
        {props.body}
      </Text>
      {props.children}
    </View>
  );
}

export function MobileSearchButton(props: { placeholder: string; onPress: () => void }) {
  return (
    <Button
      onPress={props.onPress}
      style={{
        height: MOBILE.search,
        marginHorizontal: MOBILE.page,
        marginTop: 6,
        marginBottom: 4,
        paddingHorizontal: 13,
        flexDirection: "row",
        alignItems: "center",
        gap: 9,
        borderRadius: MOBILE.radius,
        borderWidth: 1,
        borderColor: mobileCardBorder(),
        backgroundColor: mobileWellBg(),
        cursor: "pointer",
      }}
      hoverStyle={{ backgroundColor: T.hover }}
      focusVisibleStyle={focusRing}
      accessibilityLabel={props.placeholder}
    >
      <Icon name="tw-find" size={15} opacity={0.65} />
      <Text style={{ flex: 1, minWidth: 0, color: T.subtle, fontSize: MOBILE.body, fontFamily: T.ui, numberOfLines: 1 }}>
        {props.placeholder}
      </Text>
    </Button>
  );
}

export function mobileInputStyle() {
  return {
    height: MOBILE.input,
    paddingHorizontal: 12,
    borderRadius: MOBILE.radius,
    borderWidth: 1,
    get borderColor() {
      return mobileCardBorder();
    },
    get backgroundColor() {
      return mobileWellBg();
    },
    get color() {
      return T.fg;
    },
    fontSize: MOBILE.body,
    fontFamily: T.ui,
    get placeholderColor() {
      return T.subtle;
    },
  };
}
