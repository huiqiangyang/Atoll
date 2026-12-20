// Native Git blame gutter: the author, commit and date at the end of each
// visible line, aligned with the editor's real row boxes. The plugin API's
// decorations cannot carry trailing text, so this is a first-class workbench
// feature rather than a plugin surface.
import { Text, View, signal } from "nsh";
import { Button } from "./ui-button";
import { effect } from "nsh";
import type { EditorRef } from "nsh/base";
import { T } from "./theme";
import { TooltipHint } from "./ui";
import { errorText, rpc } from "./rpc";
import { prefs } from "./settings";
import { formatDate } from "./format";
import { project, type Tab } from "./workbench";
import { openCommitDetails, type BlameLine } from "./git";

type NativeBlameState = {
  path: string;
  text: string;
  loading: boolean;
  lines: BlameLine[];
  error: string;
};

export const nativeBlameTick = signal(0);
/** Width the editor should reserve for the blame gutter (0 when hidden). */
export const nativeBlameWidth = signal(0);
/** The editor's vertical scroll offset, set by `onScroll`. */
export const nativeBlameScroll = signal(0);
/** Per-file right-click overrides; absent follows the Editor setting. */
export const nativeBlameOverrides = signal<Record<string, boolean>>({});

export function nativeBlameVisible(path: string): boolean {
  return nativeBlameOverrides()[path] ?? prefs().editorShowBlame;
}

export function toggleNativeBlame(path: string): void {
  const next = !nativeBlameVisible(path);
  nativeBlameOverrides.update((all) => {
    const copy = { ...all };
    if (next === prefs().editorShowBlame) delete copy[path];
    else copy[path] = next;
    return copy;
  });
}

export function bumpNativeBlame(): void {
  nativeBlameTick.set(nativeBlameTick() + 1);
}

export function setNativeBlameScroll(offset: number): void {
  nativeBlameScroll.set(Number.isFinite(offset) ? Math.max(0, offset) : 0);
}

const blameByPath = signal<Record<string, NativeBlameState>>({});
let requestSeq = 0;
const blameTimers = new Map<string, number>();

function scheduleBlame(path: string, text: string): void {
  const timer = blameTimers.get(path);
  if (timer !== undefined) clearTimeout(timer);
  blameTimers.set(
    path,
    setTimeout(() => {
      blameTimers.delete(path);
      loadBlame(path, text);
    }, 350),
  );
}

function loadBlame(path: string, text: string): void {
  if (!project()?.isGit) {
    blameByPath.set({ ...blameByPath(), [path]: { path, text, loading: false, lines: [], error: "" } });
    return;
  }
  const seq = ++requestSeq;
  blameByPath.set({ ...blameByPath(), [path]: { path, text, loading: true, lines: [], error: "" } });
  void rpc
    .invoke<BlameLine[]>("vcs_blame", { path, text, revision: null })
    .then((lines) => {
      if (seq !== requestSeq) return;
      blameByPath.set({
        ...blameByPath(),
        [path]: { path, text, loading: false, lines: Array.isArray(lines) ? lines : [], error: "" },
      });
    })
    .catch((error) => {
      if (seq !== requestSeq) return;
      blameByPath.set({
        ...blameByPath(),
        [path]: { path, text, loading: false, lines: [], error: errorText(error) },
      });
    });
}

function shortCommit(commit: string): string {
  return /^0+$/.test(commit) ? "local" : commit.slice(0, 8);
}

function hash(value: string): number {
  let result = 0;
  for (let index = 0; index < value.length; index++) result = (result * 31 + value.charCodeAt(index)) | 0;
  return result;
}

type BlameRow = {
  line: number;
  top: number;
  height: number;
  author: string;
  detail: string;
  summary: string;
  band: number;
  commit: string;
};

/** A fixed column beside the editor. Rows use the editor's measured boxes, so
 *  they follow scrolling, folds and line heights exactly. */
export function NativeBlameColumn(props: { tab: () => Tab; editor: () => EditorRef | null }) {
  const baseTop = signal(0);
  const rowHeight = signal(22);
  const columnHeight = signal(0);
  const enabled = () => nativeBlameVisible(props.tab().path) && !!project()?.isGit;
  const stateForTab = () => {
    const tab = props.tab();
    return tab.kind === "doc" ? blameByPath()[tab.path] : undefined;
  };
  const hasBlame = () => {
    const state = stateForTab();
    return enabled() && !!state && state.lines.some((line) => !!line.commit && !/^0+$/.test(line.commit));
  };
  effect(() => {
    nativeBlameWidth.set(hasBlame() ? 172 : 0);
  });
  let seenSetting = prefs().editorShowBlame;
  effect(() => {
    const setting = prefs().editorShowBlame;
    if (setting !== seenSetting) {
      seenSetting = setting;
      nativeBlameOverrides.set({});
    }
  });

  effect(() => {
    if (!enabled()) return;
    const tab = props.tab();
    if (tab.kind !== "doc") return;
    const state = blameByPath()[tab.path];
    if (!state) loadBlame(tab.path, tab.text);
    else if (!state.loading && state.text !== tab.text) scheduleBlame(tab.path, tab.text);
  });

  // Calibrate the editor's content origin and row height. This runs when the
  // document/layout changes, never while the wheel is moving: scrolling then
  // only shifts already laid-out rows, so the gutter cannot lag behind.
  effect(() => {
    if (!enabled()) return;
    nativeBlameTick();
    const tab = props.tab();
    const ref = props.editor();
    if (!ref || tab.kind !== "doc") return;
    void (async () => {
      try {
        const range = await ref.visibleRange();
        const first = Math.max(0, range.start.line);
        const boxes = await ref.rangeBounds({
          start: { line: first, column: 0 },
          end: { line: first + 2, column: 0 },
        });
        const box = boxes[0];
        if (!box) return;
        const height = boxes[1]
          ? boxes[1].bounds.origin.y - box.bounds.origin.y
          : prefs().editorLineHeight;
        const lineHeight = Math.max(1, height);
        rowHeight.set(lineHeight);
        baseTop.set(box.bounds.origin.y + nativeBlameScroll() - first * lineHeight);
      } catch {
        // The editor is not laid out yet; the next layout/scroll tick retries.
      }
    })();
  });

  const rows = (): BlameRow[] => {
    if (!enabled()) return [];
    const tab = props.tab();
    const state = tab.kind === "doc" ? blameByPath()[tab.path] : undefined;
    if (!state || state.loading || state.path !== tab.path || state.lines.length === 0) return [];
    const height = rowHeight();
    const scroll = nativeBlameScroll();
    const top = baseTop();
    const viewport = columnHeight() || 800;
    const first = Math.max(0, Math.floor((scroll - top) / height) - 2);
    const last = Math.min(state.lines.length - 1, Math.ceil((scroll - top + viewport) / height) + 2);
    const list: BlameRow[] = [];
    for (let line = first; line <= last; line++) {
      const item = state.lines[line];
      if (!item) continue;
      list.push({
        line,
        top: top + line * height - scroll,
        height,
        author: item.author || "unknown",
        detail: `${shortCommit(item.commit)}${item.timeMs ? ` · ${formatDate(item.timeMs)}` : ""}`,
        summary: item.summary ?? "",
        band: Math.abs(hash(item.commit ?? "")) % 2,
        commit: item.commit ?? "",
      });
    }
    return list;
  };

  return (
    <View
      style={{
        width: hasBlame() ? 172 : 0,
        flexShrink: 0,
        minHeight: 0,
        position: "relative",
        overflow: "hidden",
        borderRightWidth: hasBlame() ? 1 : 0,
        borderRightColor: T.border,
        backgroundColor: T.island,
      }}
      onLayout={({ bounds }) => columnHeight.set(bounds.size.height)}
    >
      <Each of={rows()} key={(row) => String(row.line)}>
        {(row) => (
          <Button
            disabled={!row().commit || /^0+$/.test(row().commit)}
            accessibilityLabel={`Line ${row().line + 1}: ${row().author} ${row().detail} ${row().summary}`}
            onPress={() => {
              if (!row().commit || /^0+$/.test(row().commit)) return;
              void openCommitDetails({
                id: row().commit,
                shortId: row().commit.slice(0, 8),
                summary: row().summary,
                author: row().author,
                timeMs: null,
                refs: [],
              });
            }}
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: row().top,
              height: row().height,
              paddingHorizontal: 6,
              justifyContent: "center",
              gap: 0,
              backgroundColor: row().band === 0 ? T.island : T.hover,
              cursor: "pointer",
            }}
            hoverStyle={{ backgroundColor: T.selected }}
            focusVisibleStyle={{ outlineWidth: 1, outlineColor: T.accent, outlineStyle: "solid" }}
          >
            <If when={row().height >= 24} else={
              <Text
                tooltip={<TooltipHint text={row().summary} />}
                style={{
                  color: T.muted,
                  fontSize: 9,
                  fontWeight: "500",
                  lineHeight: 12,
                  fontFamily: T.ui,
                  numberOfLines: 1,
                }}
              >
                {`${row().author} · ${row().detail}`}
              </Text>
            }>
              <Text
                tooltip={<TooltipHint text={row().summary} />}
                style={{
                  color: T.muted,
                  fontSize: 9,
                  fontWeight: "500",
                  lineHeight: 11,
                  fontFamily: T.ui,
                  numberOfLines: 1,
                }}
              >
                {row().author}
              </Text>
              <Text
                tooltip={<TooltipHint text={row().summary} />}
                style={{
                  color: T.faint,
                  fontSize: 8,
                  lineHeight: 10,
                  fontFamily: T.mono,
                  numberOfLines: 1,
                }}
              >
                {row().detail}
              </Text>
            </If>
          </Button>
        )}
      </Each>
    </View>
  );
}
