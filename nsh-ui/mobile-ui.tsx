// Shared phone-sized chrome. Keep it here so Files, Git and Agents use the same
// header, section and empty-state language.
import { Text, View } from "nsh";
import { Button } from "./ui-button";
import { Icon, IconButton } from "./ui";
import { M, T, focusRing, fs } from "./theme";

/** One type scale for the phone shell: 15 title, 14 row, 13 body, 12 label,
 *  11 meta, 10 only for uppercase section marks and badges. The text sizes
 *  follow the interface font size setting; the touch metrics stay put. */
export const MOBILE = {
  topBar: 44,
  tabBar: 52,
  sectionBar: 36,
  search: 36,
  footer: 24,
  input: 36,
  tap: 44,
  iconButton: 40,
  page: 10,
  radius: 10,
  get title() {
    return fs(15);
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
    return fs(11);
  },
  get section() {
    return fs(10);
  },
  get micro() {
    return fs(10);
  },
  get tab() {
    return fs(11);
  },
};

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
        gap: 2,
        paddingHorizontal: 4,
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
          style={{ width: MOBILE.iconButton, height: MOBILE.iconButton }}
          onPress={() => props.onBack?.()}
        />
      </If>
      <If when={props.onTitlePress} else={
        <View style={{ flex: 1, minWidth: 0, height: 44, justifyContent: "center", paddingHorizontal: 6, gap: 1 }}>
          <Text style={{ color: T.fgStrong, fontSize: MOBILE.title, fontWeight: "600", fontFamily: T.ui, numberOfLines: 1 }}>
            {props.title}
          </Text>
          <If when={props.subtitle}>
            <Text style={{ color: T.faint, fontSize: MOBILE.meta, fontFamily: T.ui, numberOfLines: 1 }}>
              {props.subtitle ?? ""}
            </Text>
          </If>
        </View>
      }>
        <Button
          onPress={() => props.onTitlePress?.()}
          style={{
            flex: 1,
            minWidth: 0,
            height: 44,
            flexDirection: "row",
            alignItems: "center",
            gap: 4,
            paddingHorizontal: 6,
            borderRadius: M.controlRadius,
            cursor: "pointer",
          }}
          hoverStyle={{ backgroundColor: T.hover }}
          focusVisibleStyle={focusRing}
          accessibilityLabel={props.title}
        >
          <View style={{ flex: 1, minWidth: 0, flexDirection: "column", gap: 1 }}>
            <Text style={{ color: T.fgStrong, fontSize: MOBILE.title, fontWeight: "600", fontFamily: T.ui, numberOfLines: 1 }}>
              {props.title}
            </Text>
            <If when={props.subtitle}>
              <Text style={{ color: T.faint, fontSize: MOBILE.meta, fontFamily: T.ui, numberOfLines: 1 }}>
                {props.subtitle ?? ""}
              </Text>
            </If>
          </View>
          <Icon name="chevron-down" size={13} opacity={0.65} />
        </Button>
      </If>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 1 }}>{props.children}</View>
    </View>
  );
}

export function MobileSectionHeader(props: { title: string; detail?: string; children?: any }) {
  return (
    <View
      style={{
        height: MOBILE.sectionBar,
        flexShrink: 0,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: 12,
      }}
    >
      <Text
        style={{
          flex: 1,
          minWidth: 0,
          color: T.subtle,
          fontSize: MOBILE.section,
          fontWeight: "700",
          fontFamily: T.ui,
          numberOfLines: 1,
        }}
      >
        {props.title.toUpperCase()}
      </Text>
      <If when={props.detail}>
        <Text style={{ color: T.faint, fontSize: MOBILE.micro ?? MOBILE.meta, fontFamily: T.mono, numberOfLines: 1 }}>
          {props.detail ?? ""}
        </Text>
      </If>
      {props.children}
    </View>
  );
}

export function MobileEmpty(props: { icon: string; title: string; body: string; children?: any }) {
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 28, gap: 8 }}>
      <View
        style={{
          width: 52,
          height: 52,
          borderRadius: 26,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: T.elev,
          borderWidth: 1,
          borderColor: T.border,
        }}
      >
        <Icon name={props.icon} size={25} opacity={0.7} />
      </View>
      <Text style={{ color: T.fgStrong, fontSize: MOBILE.title, fontWeight: "600", fontFamily: T.ui, textAlign: "center" }}>
        {props.title}
      </Text>
      <Text style={{ color: T.muted, fontSize: MOBILE.body, lineHeight: fs(19), fontFamily: T.ui, textAlign: "center" }}>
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
        marginVertical: 6,
        paddingHorizontal: 10,
        flexDirection: "row",
        alignItems: "center",
        gap: 7,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: T.border,
        backgroundColor: T.elev,
        cursor: "pointer",
      }}
      hoverStyle={{ backgroundColor: T.hover }}
      focusVisibleStyle={focusRing}
      accessibilityLabel={props.placeholder}
    >
      <Icon name="tw-find" size={15} opacity={0.65} />
      <Text style={{ flex: 1, minWidth: 0, color: T.faint, fontSize: MOBILE.body, fontFamily: T.ui, numberOfLines: 1 }}>
        {props.placeholder}
      </Text>
    </Button>
  );
}

export function mobileInputStyle() {
  return {
  height: MOBILE.input,
  paddingHorizontal: 9,
  borderRadius: 10,
  borderWidth: 1,
  get borderColor() {
    return T.border;
  },
  get backgroundColor() {
    return T.elev;
  },
  get color() {
    return T.fg;
  },
  fontSize: MOBILE.body,
  fontFamily: T.ui,
  get placeholderColor() {
    return T.faint;
  },
  };
}
