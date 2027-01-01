import { Overlay, Scroll, Text, View, effect, keymap, signal } from "nsh";
import { ContextMenu, Editor, MenuItem } from "nsh/base";
import type { EditorRef } from "nsh/base";
import { Button } from "./ui-button";
import { M, T, focusRing, fs } from "./theme";
import { Icon, IconButton, projectLabel } from "./ui";
import { fileIcon } from "./file-icons";
import { activeIndex, activePane, activeTab, closeTabAt, cursor, editorRuntime, focusPane, languageFor, moveTabToPane, onEditorChange, openInOppositePane, paneIndex, paneKeys, project, relativePath, selectPaneTab, splitEditor, splitMode, tabKey, tabs, unsplitEditor, type PaneId, type Tab } from "./workbench";
import { diagnosticsFor } from "./lsp";
import { prefs } from "./settings";
import { diffView } from "./diff-state";
import { DiffView } from "./diff-view";
import { commitViewOpen } from "./commit-view-state";
import { CommitWorkspace } from "./commit-workspace";
import { AgentConversation, AgentHome } from "./agent-view";
import { AgentWelcome } from "./agent-welcome";
import { PluginCustomEditor } from "./plugins-custom";
import { PluginEditorPanels } from "./plugin-editor-panels";
import { EDITING_BINDINGS, runEditing } from "./editing";
import { Splitter } from "./splitter";
import { DEFAULT_SPLIT_RATIO, saveLayout, splitRatio } from "./layout";
import { isMacKeymap, keymapPreset, shortcutKeys, shortcutLabel } from "./keymap-preset";
import { closeSurface } from "./close-surface";
import { openWithCustomEditor, pluginCustomEditorsFor, pluginMenus, pluginOpenInMenus, runPluginCommand } from "./plugins";
import { codeActionsAt } from "./lsp-refactor";
import { actionById, actionShortcutLabel, runAction } from "./actions";
import { setPluginActiveEditor, type PluginEditorContext } from "./plugin-events";
import { focusEditor } from "./focus-region";
import { codeFontStack } from "./fonts";

let editorModHeld = false;
const lineNumbersOverrides = signal<Record<string, boolean>>({});

function lineNumbersVisible(path: string): boolean {
  return lineNumbersOverrides()[path] ?? prefs().editorShowLineNumbers;
}

function toggleLineNumbers(path: string): void {
  const next = !lineNumbersVisible(path);
  lineNumbersOverrides.update((all) => {
    const copy = { ...all };
    if (next === prefs().editorShowLineNumbers) delete copy[path];
    else copy[path] = next;
    return copy;
  });
}
effect(() => {
  const doc = (globalThis as unknown as { document?: { addEventListener: Function; removeEventListener: Function } }).document;
  if (!doc) return;
  const down = (event: { key?: string }) => {
    if (event.key === "Meta" || event.key === "Control") editorModHeld = true;
  };
  const up = (event: { key?: string }) => {
    if (event.key === "Meta" || event.key === "Control") editorModHeld = false;
  };
  doc.addEventListener("keydown", down, true);
  doc.addEventListener("keyup", up, true);
  return () => {
    doc.removeEventListener("keydown", down, true);
    doc.removeEventListener("keyup", up, true);
  };
});
import {
  clearLspTransient,
  completionTriggers,
  diagnosticColor,
  endHover,
  hoverCard,
  requestCompletion,
  requestDefinition,
  requestHover,
  requestInlineCompletion,
  type HoverCardState,
} from "./editor-lsp";
import { editorVisualBlocks, renderEditorVisualBlock, syncEditorVisuals } from "./editor-visual";
import { NativeBlameColumn, bumpNativeBlame, nativeBlameVisible, nativeBlameWidth, setNativeBlameScroll, toggleNativeBlame } from "./native-blame";
import { CrashBoundary } from "./crash-boundary";
export function TabStrip(props: { pane?: PaneId; active?: () => number; showSplit?: boolean } = {}) {
  const active = () => (props.active ? props.active() : activeIndex());
  const select = (index: number) => {
    if (props.pane) selectPaneTab(props.pane, index);
    else activeIndex.set(index);
  };
  const items = () => {
    const all = tabs().map((tab, index) => ({ tab, index }));
    if (!props.pane) return all;
    const keys = paneKeys(props.pane);
    return all.filter((item) => keys.includes(tabKey(item.tab)));
  };
  return (
    <View
      style={{
        height: M.tabbar,
        flexShrink: 0,
        flexDirection: "row",
        alignItems: "stretch",
        paddingHorizontal: 4,
        borderBottomWidth: 1,
        borderBottomColor: T.border,
        backgroundColor: T.island,
      }}
    >
      <Scroll horizontal scrollbar={false} style={{ flex: 1, minWidth: 0, height: M.tabbar }}>
        <View style={{ flexDirection: "row", height: M.tabbar, paddingTop: 6, alignItems: "flex-start" }}>
          <Each of={items()} key={(item: { tab: Tab; index: number }) => tabKey(item.tab)}>
            {(item) => (
              <TabItem
                tab={() => item().tab}
                index={() => item().index}
                active={active}
                pane={props.pane ?? "primary"}
                onSelect={() => select(item().index)}
              />
            )}
          </Each>
        </View>
      </Scroll>
      <If when={props.showSplit !== false}>
        <View style={{ width: 56, height: M.tabbar, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 2, flexShrink: 0 }}>
          <If when={splitMode() === "none"} else={
            <IconButton icon="close" label="Unsplit editor" size={14} style={{ width: 22, height: 22 }} onPress={unsplitEditor} />
          }>
            <IconButton icon="split-right" label="Split right" size={15} style={{ width: 22, height: 22 }} onPress={() => splitEditor("right")} />
            <IconButton icon="split-down" label="Split down" size={15} style={{ width: 22, height: 22 }} onPress={() => splitEditor("down")} />
          </If>
        </View>
      </If>
    </View>
  );
}
function tabMenuItem(label: string, icon: string, onSelect: () => void) {
  return (
    <MenuItem
      onSelect={onSelect}
      style={{
        height: 28,
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        paddingHorizontal: 9,
        borderRadius: M.controlRadius,
        cursor: "pointer",
      }}
      hoverStyle={{ backgroundColor: T.hover }}
      focusStyle={{ backgroundColor: T.hover }}
      accessibilityLabel={label}
    >
      <Icon name={icon} size={14} />
      <Text style={{ color: T.fg, fontSize: M.ui, fontFamily: T.ui }}>{label}</Text>
    </MenuItem>
  );
}

export function TabItem(props: { tab: () => Tab; index: () => number; active: () => number; pane: PaneId; onSelect: () => void }) {
  const tab = () => props.tab();
  const selected = () => props.active() === props.index();
  return (
    <ContextMenu
      popupStyle={{
        minWidth: 210,
        padding: 4,
        borderRadius: M.islandRadius,
        borderWidth: 1,
        borderColor: T.borderStrong,
        backgroundColor: T.popup,
        boxShadow: T.shadowMenu,
      }}
      trigger={
    <View
      style={{
        height: M.tab,
        flexDirection: "row",
        alignItems: "center",
        maxWidth: 210,
        overflow: "hidden",
        borderRadius: M.tabRadius,
        backgroundColor: selected() ? T.tabSelected : "transparent",
        marginRight: 1,
      }}
    >
      <Button
        // The Button's onPressDown payload omits pagePosition, so the
        // start is the island's last mouse position.
        onPressDown={() => beginTabDrag(props.index(), lastMousePos)}
        onPress={() => {
          if (tabDrag()?.active) return;
          // Keyboard activation and touch taps may never deliver a mouse-up on
          // the island; clear the pending drag so it cannot go stale.
          tabDrag.set(null);
          if (tabDropJustEnded()) return;
          props.onSelect();
        }}
        style={{
          height: M.tab,
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          paddingLeft: 8,
          paddingRight: 0,
          flexShrink: 1,
          minWidth: 0,
          borderTopLeftRadius: M.tabRadius,
          borderBottomLeftRadius: M.tabRadius,
          cursor: "pointer",
        }}
        hoverStyle={{ backgroundColor: selected() ? T.tabSelected : T.tabHover }}
        focusVisibleStyle={focusRing}
        accessibilityLabel={`Open ${tab().name}`}
      >
        <Icon name={tab().kind === "doc" || tab().kind === "pluginCustom" ? fileIcon(tab().name) : "tw-agents"} size={14} />
        <Text
          style={{
            color: selected() ? T.fgStrong : T.muted,
            fontSize: M.ui,
            fontFamily: T.ui,
            fontWeight: selected() ? "500" : "400",
            numberOfLines: 1,
          }}
        >
          {tab().name}
        </Text>
        <If when={tab().dirty}>
          <Text style={{ color: T.accent, fontSize: 11, fontFamily: T.ui }}>●</Text>
        </If>
      </Button>
      <If when={selected() || tab().dirty || tab().kind !== "doc"}>
        <Button
          onPress={() => void closeTabAt(props.index(), false, props.pane)}
          style={{
            width: 22,
            height: 22,
            borderRadius: 4,
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
          }}
          hoverStyle={{ backgroundColor: T.stripeHover }}
          focusVisibleStyle={focusRing}
          accessibilityLabel={`Close ${tab().name}`}
        >
          <Icon name="close" size={12} />
        </Button>
      </If>
    </View>
      }
    >
      {tabMenuItem("Split Right", "split-right", () => {
        selectPaneTab(props.pane, props.index());
        splitEditor("right");
      })}
      {tabMenuItem("Split Down", "split-down", () => {
        selectPaneTab(props.pane, props.index());
        splitEditor("down");
      })}
      <View style={{ height: 1, backgroundColor: T.border, marginVertical: 4 }} />
      {tabMenuItem(props.pane === "primary" ? "Move to Right Split" : "Move to Left Split", "chevron-right", () => {
        moveTabToPane(props.index(), props.pane === "primary" ? "secondary" : "primary");
      })}
      {tabMenuItem("Open in Opposite Group", "file-text", () => openInOppositePane(props.index(), props.pane))}
      <View style={{ height: 1, backgroundColor: T.border, marginVertical: 4 }} />
      {tabMenuItem("Close", "close", () => void closeTabAt(props.index(), false, props.pane))}
      <If when={pluginCustomEditorsFor(tab().path).length > 0}>
        <View style={{ height: 1, backgroundColor: T.border, marginVertical: 4 }} />
        {tabMenuItem("Open as Text", "file-text", () => void openWithCustomEditor(tab().path, null))}
        <Each of={pluginCustomEditorsFor(tab().path)} key={(editor) => `${editor.pluginId}:${editor.id}`}>
          {(editor) => tabMenuItem(`Open With: ${editor().title}`, "file-text", () => void openWithCustomEditor(tab().path, editor()))}
        </Each>
      </If>
      <If when={pluginOpenInMenus(tab().path).length > 0}>
        <View style={{ height: 1, backgroundColor: T.border, marginVertical: 4 }} />
        <Each of={pluginOpenInMenus(tab().path)} key={(item) => `${item.pluginId}:${item.command}`}>
          {(item) => tabMenuItem(`Open In: ${item().label}`, "chevron-right", () =>
            void runPluginCommand(item().pluginId, item().command, item().arg),
          )}
        </Each>
      </If>
      <If when={pluginMenus("editorTab.context", {
        editorFocus: true,
        language: tab().language,
        project: true,
        view: "editorTab",
      }).length > 0}>
        <View style={{ height: 1, backgroundColor: T.border, marginVertical: 4 }} />
        <Each
          of={pluginMenus("editorTab.context", {
            editorFocus: true,
            language: tab().language,
            project: true,
            view: "editorTab",
          })}
          key={(item) => `${item.pluginId}:${item.command}`}
        >
          {(item) => tabMenuItem(item().label, "file-text", () =>
            void runPluginCommand(item().pluginId, item().command, JSON.stringify({ path: tab().path, paths: [tab().path] })),
          )}
        </Each>
      </If>
    </ContextMenu>
  );
}
export function editorPartStyles() {
  return {
  get gutter() {
    return { backgroundColor: T.island, color: T.lineNumber };
  },
  get lineNumber() {
    return { color: T.lineNumber };
  },
  get activeLineNumber() {
    return { color: T.lineNumberActive };
  },
  get foldMarker() {
    return { color: T.foldPlaceholderFg };
  },
  get content() {
    return { backgroundColor: T.island, color: T.editorFg };
  },
  get line() {
    return { color: T.editorFg };
  },
  get activeLine() {
    return { backgroundColor: T.editorActive };
  },
  get selection() {
    return { backgroundColor: T.editorSelection };
  },
  get caret() {
    return { backgroundColor: T.caret };
  },
  get searchMatch() {
    return { backgroundColor: T.searchMatchBg };
  },
  get currentSearchMatch() {
    return { backgroundColor: T.searchMatchCurrentBg };
  },
  get matchingBracket() {
    return { backgroundColor: T.matchedBraceBg, borderColor: T.accent, borderWidth: 1, borderRadius: 2 };
  },
  get indentGuide() {
    return { backgroundColor: T.indentGuide };
  },
  get foldPlaceholder() {
    return { color: T.foldPlaceholderFg };
  },
  get whitespace() {
    return { color: T.whitespaceFg };
  },
  get ruler() {
    return { backgroundColor: T.ruler };
  },
  get diagnosticError() {
    return { color: T.diagnosticError };
  },
  get diagnosticWarning() {
    return { color: T.diagnosticWarning };
  },
  get diagnosticInfo() {
    return { color: T.info };
  },
  get diagnosticHint() {
    return { color: T.muted };
  },
  get unnecessaryText() {
    return { color: T.unusedFg };
  },
    get deprecatedText() {
      return { color: T.deprecatedFg };
    },
  };
}
export function LspHoverCard() {
  return (
    <If when={hoverCard()}>
      {(card) => (
        <Overlay
          anchor={card().bounds}
          placement="bottom"
          align="start"
          offset={6}
          onPressOutside={() => endHover()}
          onCancel={() => endHover()}
        >
          <HoverBody card={card} />
        </Overlay>
      )}
    </If>
  );
}
function HoverBody(props: { card: () => HoverCardState }) {
  const card = () => props.card();
  const lines = () => (card().text ? card().text.split("\n") : []);
  return (
    <View
      testID="lsp-hover-card"
      style={{
        maxWidth: 420,
        maxHeight: 340,
        overflow: "hidden",
        borderRadius: 6,
        borderWidth: 1,
        borderColor: T.borderStrong,
        backgroundColor: T.popup,
        boxShadow: T.shadowTooltip,
      }}
    >
      <Scroll style={{ maxHeight: 340 }} contentStyle={{ padding: 10 }}>
        <View style={{ gap: 0 }}>
          <Each of={lines()} key="index">
            {(line) => (
              <Text style={{ color: T.fg, fontSize: M.small, lineHeight: fs(18), fontFamily: T.mono }}>
                {line() || " "}
              </Text>
            )}
          </Each>
          <If when={card().diagnostics.length > 0}>
            <View
              style={{
                marginTop: 6,
                paddingTop: 6,
                gap: 3,
                borderTopWidth: 1,
                borderTopColor: T.borderStrong,
              }}
            >
              <Each of={card().diagnostics} key="index">
                {(diagnostic) => (
                  <Text
                    style={{
                      color: diagnosticColor(diagnostic().severity),
                      fontSize: M.tiny,
                      lineHeight: fs(16),
                      fontFamily: T.ui,
                    }}
                  >
                    {diagnostic().message}
                  </Text>
                )}
              </Each>
            </View>
          </If>
        </View>
      </Scroll>
    </View>
  );
}
export function Breadcrumbs(props: { tab: () => Tab }) {
  const segments = () => {
    const entries = relativePath(props.tab().path).split("/").filter(Boolean);
    const underProject = project() && props.tab().path.startsWith(project()!.root.replace(/\/+$/, "") + "/");
    return underProject ? [projectLabel(), ...entries] : entries;
  };
  const prefix = () => segments().slice(0, -1).join(" › ");
  const leaf = () => segments().slice(-1)[0] ?? props.tab().name;
  return (
    <View
      style={{
        height: M.navigationbar,
        flexShrink: 0,
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingHorizontal: 10,
        backgroundColor: T.island,
      }}
    >
      <Icon name={fileIcon(props.tab().name)} size={14} />
      <Text
        style={{
          color: T.subtle,
          fontSize: M.small,
          fontFamily: T.ui,
          numberOfLines: 1,
        }}
      >
        {prefix()}
        {prefix() ? " › " : ""}
      </Text>
      <Text
        style={{
          color: T.fg,
          fontSize: M.small,
          fontFamily: T.ui,
          numberOfLines: 1,
        }}
      >
        {leaf()}
      </Text>
      <View style={{ flex: 1 }} />
      <If when={props.tab().readOnly}>
        <Text style={{ color: T.warning, fontSize: M.tiny, fontWeight: "600", fontFamily: T.ui }}>
          READ-ONLY
        </Text>
      </If>
    </View>
  );
}
let editingDisposers: Array<() => void> = [];

function unbindEditingKeys(): void {
  for (const dispose of editingDisposers) dispose();
  editingDisposers = [];
}

function bindEditingKeys(): void {
  unbindEditingKeys();
  editingDisposers.push(keymap.bind("alt+w", closeSurface, { when: "always", overFocused: true }));
  editingDisposers.push(keymap.bind("ctrl+f4", closeSurface, { when: "always", overFocused: true }));
  const mac = isMacKeymap();
  for (const binding of EDITING_BINDINGS) {
    const key = mac && binding.macKey ? binding.macKey : binding.key;
    const alternate = mac && binding.macAlternate ? binding.macAlternate : binding.alternate;
    editingDisposers.push(
      keymap.bind(shortcutKeys(key), () => runEditing(binding.command), { when: "always", overFocused: true }),
    );
    if (alternate) {
      editingDisposers.push(
        keymap.bind(shortcutKeys(alternate), () => runEditing(binding.command), { when: "always", overFocused: true }),
      );
    }
  }
}

const editingFocused = signal(false);

effect(() => {
  keymapPreset();
  if (editingFocused()) bindEditingKeys();
});

type EditorContextMenuState = { x: number; y: number };

function EditorMenuItem(props: { label: string; shortcut?: string; onSelect: () => void }) {
  return (
    <Button
      onPress={props.onSelect}
      accessibilityLabel={props.label}
      style={{
        height: 27,
        paddingHorizontal: 9,
        borderRadius: M.controlRadius,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        cursor: "pointer",
      }}
      hoverStyle={{ backgroundColor: T.hover }}
      focusVisibleStyle={focusRing}
    >
      <Text style={{ flex: 1, minWidth: 0, color: T.fg, fontSize: M.small, fontFamily: T.ui, numberOfLines: 1 }}>
        {props.label}
      </Text>
      <If when={props.shortcut}>
        <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 1 }}>
          {props.shortcut}
        </Text>
      </If>
    </Button>
  );
}

function EditorContextMenu(props: {
  menu: () => EditorContextMenuState;
  onClose: () => void;
  onAction: (action: () => void) => void;
}) {
  const pluginItems = () =>
    pluginMenus("editor.context", {
      editorFocus: true,
      language: activeTab()?.language ?? null,
      project: !!project(),
    });
  return (
    <Overlay
      anchor={{ origin: { x: props.menu().x, y: props.menu().y }, size: { width: 0, height: 0 } }}
      placement="bottom"
      align="start"
      offset={2}
      onPressOutside={props.onClose}
      onCancel={props.onClose}
    >
      <View
        style={{
          width: 214,
          padding: 4,
          borderRadius: M.islandRadius,
          borderWidth: 1,
          borderColor: T.borderStrong,
          backgroundColor: T.popup,
          boxShadow: T.shadowMenu,
        }}
      >
        <EditorMenuItem
          label="Go to Definition"
          shortcut={shortcutLabel("mod+b")}
          onSelect={() => props.onAction(() => runAction("nav.declaration", "contextMenu"))}
        />
        <EditorMenuItem
          label="Find Usages"
          shortcut={shortcutLabel("alt+f7")}
          onSelect={() => props.onAction(() => runAction("edit.findUsages", "contextMenu"))}
        />
        <EditorMenuItem
          label="Rename Symbol…"
          shortcut={shortcutLabel("shift+f6")}
          onSelect={() => props.onAction(() => runAction("edit.rename", "contextMenu"))}
        />
        <EditorMenuItem
          label="Show Context Actions"
          shortcut={shortcutLabel("alt+enter")}
          onSelect={() => props.onAction(() => runAction("edit.codeActions", "contextMenu"))}
        />
        <View style={{ height: 1, marginVertical: 4, backgroundColor: T.border }} />
        <EditorMenuItem
          label="Cut"
          shortcut={shortcutLabel("mod+x")}
          onSelect={() => props.onAction(() => editorRuntime.ref?.run("cut"))}
        />
        <EditorMenuItem
          label="Copy"
          shortcut={shortcutLabel("mod+c")}
          onSelect={() => props.onAction(() => editorRuntime.ref?.run("copy"))}
        />
        <EditorMenuItem
          label="Paste"
          shortcut={shortcutLabel("mod+v")}
          onSelect={() => props.onAction(() => editorRuntime.ref?.run("paste"))}
        />
        <EditorMenuItem
          label="Select All"
          shortcut={shortcutLabel("mod+a")}
          onSelect={() => props.onAction(() => editorRuntime.ref?.run("selectAll"))}
        />
        <If when={pluginItems().length > 0}>
          <View style={{ height: 1, marginVertical: 4, backgroundColor: T.border }} />
          <Each of={pluginItems()} key={(item) => `${item.pluginId}:${item.command}`}>
            {(item) => (
              <EditorMenuItem
                label={item().label}
                onSelect={() => props.onAction(() => void runPluginCommand(item().pluginId, item().command, item().arg))}
              />
            )}
          </Each>
        </If>
      </View>
    </Overlay>
  );
}

type EditorGutterMenuState = { x: number; y: number };

function EditorGutterMenu(props: { menu: () => EditorGutterMenuState; tab: () => Tab; onClose: () => void }) {
  return (
    <Overlay
      anchor={{ origin: { x: props.menu().x, y: props.menu().y }, size: { width: 0, height: 0 } }}
      placement="bottom"
      align="start"
      offset={2}
      onPressOutside={props.onClose}
      onCancel={props.onClose}
    >
      <View
        style={{
          width: 238,
          padding: 4,
          borderRadius: M.islandRadius,
          borderWidth: 1,
          borderColor: T.borderStrong,
          backgroundColor: T.popup,
          boxShadow: T.shadowMenu,
        }}
      >
        <EditorMenuItem
          label={nativeBlameVisible(props.tab().path) ? "Hide Git blame annotations" : "Show Git blame annotations"}
          onSelect={() => {
            props.onClose();
            toggleNativeBlame(props.tab().path);
          }}
        />
        <EditorMenuItem
          label={lineNumbersVisible(props.tab().path) ? "Hide Line Numbers" : "Show Line Numbers"}
          onSelect={() => {
            props.onClose();
            toggleLineNumbers(props.tab().path);
          }}
        />
      </View>
    </Overlay>
  );
}

async function announceEditor(tab: Tab, ref: EditorRef | null): Promise<void> {
  if (!ref || (tab.kind !== "doc" && tab.kind !== "pluginCustom")) {
    setPluginActiveEditor(null);
    return;
  }
  let editor: PluginEditorContext | null = null;
  try {
    const selections = await ref.selections();
    editor = {
      path: tab.path,
      language: tab.language,
      selections: selections.map((selection) => ({
        start: { line: selection.anchor.line, col: selection.anchor.column },
        end: { line: selection.head.line, col: selection.head.column },
      })),
    };
  } catch {
    editor = null;
  }
  setPluginActiveEditor(tab.path, editor);
}

export function EditorView(props: { tab: () => Tab; pane?: PaneId; autoFocus?: boolean; onFocus?: () => void }) {
  const tab = () => props.tab();
  const pref = () => prefs();
  let localRef: EditorRef | null = null;
  const contextMenu = signal<EditorContextMenuState | null>(null);
  const gutterMenu = signal<EditorGutterMenuState | null>(null);
  let lastDoc: number | null = null;
  effect(() => {
    const doc = tab().doc;
    if (lastDoc !== doc) clearLspTransient();
    lastDoc = doc;
  });
  effect(() => syncEditorVisuals(tab()));
  let seenLineNumbers = prefs().editorShowLineNumbers;
  effect(() => {
    const setting = prefs().editorShowLineNumbers;
    if (setting !== seenLineNumbers) {
      seenLineNumbers = setting;
      lineNumbersOverrides.set({});
    }
  });
  return (
    <View style={{ flex: 1, minHeight: 0, flexDirection: "column", backgroundColor: T.island }}>
      <Breadcrumbs tab={props.tab} />
      <View
        style={{ flex: 1, minHeight: 0, flexDirection: "row" }}
        onMouseUp={(event) => {
          const gutterEnd = nativeBlameWidth() + (lineNumbersVisible(tab().path) ? 40 : 72);
          if (event.button === "right" && event.position.x <= gutterEnd) {
            gutterMenu.set({ x: event.pagePosition.x, y: event.pagePosition.y });
          }
        }}
        onContextMenu={(event) => {
          const gutterEnd = nativeBlameWidth() + (lineNumbersVisible(tab().path) ? 40 : 72);
          if (event.position.x <= gutterEnd) gutterMenu.set({ x: event.pagePosition.x, y: event.pagePosition.y });
        }}
      >
        <NativeBlameColumn tab={tab} editor={() => localRef} />
        <View style={{ flex: 1, minWidth: 0, minHeight: 0 }}>
          <Editor
            ref={(ref) => {
              localRef = ref;
              if (props.pane) editorRuntime.refs[props.pane] = ref;
              else editorRuntime.ref = ref;
            }}
            value={tab().text}
            language={languageFor(tab().path) === "text" ? tab().language : languageFor(tab().path)}
            readOnly={tab().readOnly}
            highlighting
            lineNumbers={lineNumbersVisible(tab().path)}
            softWrap={pref().editorSoftWrap}
            tabSize={pref().editorTabSize}
            hardTabs={!pref().editorInsertSpaces}
            showWhitespaces={pref().editorShowWhitespace}
            diagnostics={diagnosticsFor(tab().path)}
            blocks={editorVisualBlocks(tab().doc)}
            renderBlock={renderEditorVisualBlock}
            autoFocus={props.autoFocus ?? true}
            completion
            completionTriggerCharacters={completionTriggers}
            fontFamily={codeFontStack()}
            fontSize={pref().editorFontSize}
            lineHeight={pref().editorLineHeight}
            scrollBeyondLastLine={4}
            activeLine
            indentGuides
            folding
            autoClose
            autoIndent
            onChange={({ value }) => onEditorChange(value)}
            onSelectionChange={({ selections }) => {
              const last = selections[selections.length - 1];
              if (last) cursor.set({ line: last.head.line + 1, column: last.head.column + 1 });
            }}
            onCompletionRequest={(event) => requestCompletion(event, tab().doc)}
            onInlineCompletionRequest={(event) => requestInlineCompletion(event, tab().doc)}
            onHover={(event) => requestHover(event, tab().doc)}
            onHoverEnd={() => endHover()}
            onDefinitionRequest={(event) => requestDefinition(event, tab().doc)}
            onTextPress={(event) => {
              const mod = editorModHeld || (isMacKeymap() ? event.modifiers.platform : event.modifiers.control);
              if (!mod) return;
              requestDefinition(
                { id: 0, position: event.position, offset: event.offset, range: event.range, trigger: "press" },
                tab().doc,
              );
            }}
            onCodeActionRequest={(event) => void codeActionsAt(event)}
            onContextMenu={(event) => {
              localRef?.setSelections([{ anchor: event.position, head: event.position }]);
              if (localRef) editorRuntime.ref = localRef;
              contextMenu.set({ x: event.x, y: event.y });
            }}
            onFocus={() => {
              if (localRef) {
                if (props.pane) editorRuntime.refs[props.pane] = localRef;
                editorRuntime.ref = localRef;
              }
              props.onFocus?.();
              editingFocused.set(true);
              bindEditingKeys();
              void announceEditor(tab(), localRef);
            }}
            onBlur={() => {
              editingFocused.set(false);
              unbindEditingKeys();
            }}
            onScroll={(event) => setNativeBlameScroll(event.offset.y)}
            onLayout={() => bumpNativeBlame()}
            style={{ flex: 1, minHeight: 0 }}
            styles={editorPartStyles()}
            accessibilityLabel={`Editor: ${tab().name}`}
          />
        </View>
      </View>
      <LspHoverCard />
      <If when={contextMenu()}>
        {(menu) => (
          <EditorContextMenu
            menu={menu}
            onClose={() => contextMenu.set(null)}
            onAction={(action) => {
              contextMenu.set(null);
              localRef?.focus();
              if (localRef) editorRuntime.ref = localRef;
              action();
            }}
          />
        )}
      </If>
      <If when={gutterMenu()}>
        {(menu) => <EditorGutterMenu menu={menu} tab={tab} onClose={() => gutterMenu.set(null)} />}
      </If>
    </View>
  );
}
export type Hint = { label: string; keys?: string; subtle?: boolean };
export function EmptyEditor() {
  const hints = (): Hint[] => {
    const shortcut = (id: string): string | undefined => {
      const action = actionById(id);
      return action ? actionShortcutLabel(action) || undefined : undefined;
    };
    const list: Hint[] = [
      { label: "Search Everywhere", keys: shortcut("nav.searchEverywhere") },
      { label: "Go to File", keys: shortcut("nav.goToFile") },
      { label: "Recent Files", keys: shortcut("nav.recent") },
    ];
    if (!project()) list.unshift({ label: "Open Project", keys: shortcut("file.openProject") });
    return list;
  };
  return (
    <View style={{ flex: 1, minHeight: 0, flexDirection: "column", alignItems: "center", padding: 16 }}>
      <View style={{ flex: 0.6 }} />
      <View style={{ gap: 0 }}>
        <Each of={hints()} key={(hint: Hint) => hint.label}>
          {(hint) => (
            <View style={{ flexDirection: "row", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
              <Text
                style={{
                  color: hint().subtle ? T.subtle : T.muted,
                  fontSize: fs(16),
                  lineHeight: fs(29),
                  fontFamily: T.ui,
                }}
              >
                {hint().label}
              </Text>
              <If when={hint().keys}>
                <Text
                  style={{
                    color: T.fgStrong,
                    fontSize: fs(14),
                    lineHeight: fs(29),
                    fontFamily: T.mono,
                  }}
                >
                  {hint().keys}
                </Text>
              </If>
            </View>
          )}
        </Each>
      </View>
      <View style={{ flex: 1 }} />
    </View>
  );
}
// Drag a tab to a half of the editor island: left/right move it between the
// split groups (or split the island), bottom splits it down. The island's
// bounds come from its onLayout; the drop overlay shows the target half.
type TabDropTarget = "left" | "right" | "bottom";
type TabDrag = { index: number; startX: number; startY: number; active: boolean; target: TabDropTarget | null };
const tabDrag = signal<TabDrag | null>(null);
let lastMousePos = { x: 0, y: 0 };
const islandSize = signal({ width: 0, height: 0 });
let lastTabDropAt = 0;

function beginTabDrag(index: number, page: { x: number; y: number }): void {
  tabDrag.set({ index, startX: page.x, startY: page.y, active: false, target: null });
}

function moveTabDrag(position: { x: number; y: number }): void {
  const drag = tabDrag();
  if (!drag) return;
  if (!drag.active && Math.hypot(position.x - drag.startX, position.y - drag.startY) <= 8) return;
  const size = islandSize();
  if (size.width <= 0 || size.height <= 0) return;
  const target: TabDropTarget =
    position.y > size.height * 0.6 ? "bottom" : position.x > size.width * 0.5 ? "right" : "left";
  tabDrag.set({ ...drag, active: true, target });
}

function endTabDrag(): void {
  const drag = tabDrag();
  tabDrag.set(null);
  if (!drag?.active || !drag.target) return;
  lastTabDropAt = Date.now();
  if (drag.target === "left") moveTabToPane(drag.index, "primary");
  else if (drag.target === "right") moveTabToPane(drag.index, "secondary", "right");
  else moveTabToPane(drag.index, "secondary", "down");
}

function tabDropJustEnded(): boolean {
  return Date.now() - lastTabDropAt < 100;
}

const splitDragging = signal(false);
const splitSize = signal({ width: 0, height: 0 });
let splitDrag: { start: number; startRatio: number; active: boolean } | null = null;

function beginSplitDrag(page: { x: number; y: number }): void {
  splitDrag = {
    start: splitMode() === "right" ? page.x : page.y,
    startRatio: splitRatio(),
    active: false,
  };
}

function moveSplitDrag(page: { x: number; y: number }): void {
  if (!splitDrag) return;
  const size = splitMode() === "right" ? splitSize().width : splitSize().height;
  if (size <= 0) return;
  const delta = (splitMode() === "right" ? page.x : page.y) - splitDrag.start;
  if (!splitDrag.active) {
    if (Math.abs(delta) <= 4) return;
    splitDrag.active = true;
    splitDragging.set(true);
  }
  splitRatio.set(Math.max(0.25, Math.min(0.75, splitDrag.startRatio + delta / size)));
}

function resetSplitDrag(): void {
  splitDrag = null;
  splitDragging.set(false);
}

function endSplitDrag(): void {
  if (!splitDrag) return;
  const active = splitDrag.active;
  resetSplitDrag();
  if (active) void saveLayout();
}

function TabContent(props: { tab: () => Tab | undefined; pane?: PaneId; onFocus?: () => void; autoFocus?: boolean; empty?: any }) {
  const tab = () => props.tab();
  const task = () => {
    const current = tab();
    return current?.kind === "agent" ? (current.task ?? "") : "";
  };
  effect(() => {
    const current = tab();
    if (current && (current.kind === "doc" || current.kind === "pluginCustom")) {
      setPluginActiveEditor(current.path, null);
    } else {
      setPluginActiveEditor(null);
    }
  });
  return (
    <CrashBoundary label={tab()?.name ?? "Editor"}>
      <If when={tab()} else={props.empty ?? <EmptyEditor />}>
        <If when={tab()?.kind === "agent"}>
        <AgentConversation task={task} />
      </If>
      <If when={tab()?.kind === "agentHome"}>
        <AgentHome />
      </If>
      <If when={tab()?.kind === "doc"}>
        <EditorView tab={() => tab()!} pane={props.pane} autoFocus={props.autoFocus !== false} onFocus={props.onFocus} />
      </If>
      <If when={tab()?.kind === "pluginCustom" && (tab()?.pluginLayout === "split" || tab()?.pluginLayout === "preview")}>
        <View style={{ flex: 1, minHeight: 0, flexDirection: "row" }}>
          <View style={{ flex: 1, minWidth: 0, minHeight: 0 }}>
            <EditorView tab={() => tab()!} pane={props.pane} autoFocus={false} onFocus={props.onFocus} />
          </View>
          <View style={{ width: 1, backgroundColor: T.border }} />
          <View style={{ flex: 1, minWidth: 0, minHeight: 0 }}>
            <PluginCustomEditor tab={() => tab()!} />
          </View>
        </View>
      </If>
      <If when={tab()?.kind === "pluginCustom" && tab()?.pluginLayout !== "split" && tab()?.pluginLayout !== "preview"}>
        <PluginCustomEditor tab={() => tab()!} />
      </If>
      </If>
    </CrashBoundary>
  );
}

function EditorPane(props: { pane: PaneId }) {
  const index = () => paneIndex(props.pane);
  const tab = () => tabs()[index()];
  return (
    <View style={{ flex: 1, minWidth: 0, minHeight: 0, flexDirection: "column", backgroundColor: T.island }}>
      <View style={{ height: 2, flexShrink: 0, backgroundColor: activePane() === props.pane ? T.accent : "transparent" }} />
      <TabStrip
        pane={props.pane}
        active={index}
        showSplit={props.pane === "primary"}
      />
      <PluginEditorPanels pane={props.pane}>
        <TabContent tab={tab} pane={props.pane} autoFocus={props.pane === "secondary"} onFocus={() => focusPane(props.pane)} />
      </PluginEditorPanels>
    </View>
  );
}

function EditorSplit() {
  const vertical = () => splitMode() === "right";
  return (
    <View
      style={{ flex: 1, minHeight: 0, flexDirection: vertical() ? "row" : "column", position: "relative" }}
      onLayout={({ bounds }) => splitSize.set({ width: bounds.size.width, height: bounds.size.height })}
      onMouseMove={(event) => moveSplitDrag(event.pagePosition)}
      onMouseUp={endSplitDrag}
      onMouseLeave={endSplitDrag}
    >
      <View style={{ flexGrow: splitRatio(), flexBasis: 0, minWidth: 0, minHeight: 0 }}>
        <EditorPane pane="primary" />
      </View>
      <Splitter
        orientation={vertical() ? "vertical" : "horizontal"}
        active={splitDragging()}
        label="Resize split editors"
        onPressDown={(event) => beginSplitDrag(event.pagePosition)}
        onPress={(event) => {
          if (event.clickCount === 2) {
            resetSplitDrag();
            splitRatio.set(DEFAULT_SPLIT_RATIO);
            void saveLayout();
          }
        }}
      />
      <View style={{ flexGrow: 1 - splitRatio(), flexBasis: 0, minWidth: 0, minHeight: 0 }}>
        <EditorPane pane="secondary" />
      </View>
      <If when={splitDragging()}>
        <View style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%", zIndex: 50, cursor: vertical() ? "col-resize" : "row-resize" }} />
      </If>
    </View>
  );
}

export function EditorIsland() {
  const tab = () => activeTab();
  const task = () => {
    const current = tab();
    return current?.kind === "agent" ? (current.task ?? "") : "";
  };
  effect(() => {
    const current = tab();
    if (current && (current.kind === "doc" || current.kind === "pluginCustom")) {
      setPluginActiveEditor(current.path, null);
    } else {
      setPluginActiveEditor(null);
    }
  });
  // Overlays (diff / commit) and agent tabs replace the editor; its focused
  // shortcut bindings must go with it even if no blur event is delivered.
  effect(() => {
    if (diffView() || commitViewOpen() || tab()?.kind !== "doc") {
      editingFocused.set(false);
      unbindEditingKeys();
    }
  });
  return (
    <View
      onLayout={({ bounds }) => islandSize.set({ width: bounds.size.width, height: bounds.size.height })}
      onMouseEnter={(event) => { lastMousePos = event.position; }}
      onMouseMove={(event) => {
        lastMousePos = event.position;
        // Only a held left button drags a tab; hover or a stale press cannot
        // start a drag on its own.
        if (event.pressedButton === "left") moveTabDrag(event.position);
      }}
      onMouseUp={(event) => {
        endTabDrag();
        if (event.button === "left") focusEditor();
      }}
      onMouseLeave={() => tabDrag.set(null)}
      style={{
        flex: 1,
        minWidth: 0,
        minHeight: 0,
        flexDirection: "column",
        backgroundColor: T.island,
        borderRadius: M.islandRadius,
        overflow: "hidden",
        position: "relative",
      }}
    >
      <If when={tabDrag()?.active && tabDrag()?.target}>
        <View
          style={{
            position: "absolute",
            zIndex: 60,
            pointerEvents: "none",
            backgroundColor: T.selected,
            borderWidth: 1,
            borderColor: T.accent,
            borderRadius: M.islandRadius,
            alignItems: "center",
            justifyContent: "center",
            ...(tabDrag()?.target === "right"
              ? { left: "50%", top: 0, width: "50%", height: "100%" }
              : tabDrag()?.target === "bottom"
                ? { left: 0, top: "50%", width: "100%", height: "50%" }
                : { right: "50%", top: 0, width: "50%", height: "100%" }),
          }}
        >
          <Text style={{ color: T.fgStrong, fontSize: M.small, fontFamily: T.ui }}>Drop tab here</Text>
        </View>
      </If>
      <If when={commitViewOpen()}>
        <CommitWorkspace />
      </If>
      <If when={!commitViewOpen()}>
        <If when={diffView()}>
          <DiffView />
        </If>
        <If when={!diffView()}>
          <If when={splitMode() !== "none"}>
            <EditorSplit />
          </If>
          <If when={splitMode() === "none"}>
            <If when={tabs().length > 0}>
              <TabStrip />
            </If>
            <TabContent tab={tab} empty={<AgentWelcome />} />
          </If>
        </If>
      </If>
    </View>
  );
}
