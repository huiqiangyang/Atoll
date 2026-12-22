// Side-by-side/unified diff rendered as aligned rows, with line numbers,
// added/deleted line backgrounds and intra-line highlights.
import { Scroll, Text, View, signal } from "nsh";
import { M, T, fs } from "./theme";
import { Splitter } from "./splitter";
import { DEFAULT_DIFF_RATIO, diffPaneRatio, saveLayout } from "./layout";
import { buildDiffModel, type DiffCell, type DiffModel, type DiffRow } from "./diff-model";

const ratio = diffPaneRatio;
const dragging = signal(false);
const width = signal(0);
let drag: { startX: number; startRatio: number; active: boolean } | null = null;
let cacheOld = "\u0000";
let cacheNew = "\u0000";
let cacheModel: DiffModel | null = null;

function model(oldText: string, newText: string): DiffModel {
  if (oldText === cacheOld && newText === cacheNew && cacheModel) return cacheModel;
  cacheOld = oldText;
  cacheNew = newText;
  cacheModel = buildDiffModel(oldText, newText, 3);
  return cacheModel;
}

function begin(page: { x: number; y: number }): void {
  drag = { startX: page.x, startRatio: ratio(), active: false };
}

function move(page: { x: number; y: number }): void {
  if (!drag || width() <= 0) return;
  if (!drag.active) {
    if (Math.abs(page.x - drag.startX) <= 4) return;
    drag.active = true;
    dragging.set(true);
  }
  ratio.set(Math.max(0.25, Math.min(0.75, drag.startRatio + (page.x - drag.startX) / width())));
}

function resetDrag(): void {
  drag = null;
  dragging.set(false);
}

function end(): void {
  if (!drag) return;
  const active = drag.active;
  resetDrag();
  if (active) void saveLayout();
}

function Cell(props: { cell: DiffCell | null; side: "left" | "right" }) {
  const cell = () => props.cell;
  const background = () => {
    if (!cell()) return T.diffBlankBg;
    return cell()!.kind === "del" ? T.diffDelBg : T.diffAddBg;
  };
  const strong = () => (props.side === "left" ? T.diffDelStrong : T.diffAddStrong);
  return (
    <View style={{ flex: 1, minWidth: 0, height: fs(18), flexDirection: "row", alignItems: "center", backgroundColor: background(), overflow: "hidden" }}>
      <Text style={{ width: fs(36), flexShrink: 0, color: T.faint, fontSize: fs(10), fontFamily: T.mono, textAlign: "right", numberOfLines: 1 }}>
        {cell()?.no ?? ""}
      </Text>
      <Text style={{ width: fs(14), flexShrink: 0, color: cell()?.kind === "del" ? T.diffDelSign : cell()?.kind === "ins" ? T.diffAddSign : T.faint, fontSize: fs(11), fontFamily: T.mono, textAlign: "center" }}>
        {cell()?.sign ?? " "}
      </Text>
      <Text style={{ flex: 1, minWidth: 0, color: cell()?.kind === "del" ? T.diffDelText : cell()?.kind === "ins" ? T.diffAddText : T.fg, fontSize: fs(11), lineHeight: fs(18), fontFamily: T.mono, numberOfLines: 1 }}>
        <If when={cell()?.changed} else={cell()?.text ?? ""}>
          {(range) => (
            <>
              {cell()!.text.slice(0, range()[0])}
              <Text style={{ backgroundColor: strong(), fontFamily: T.mono }}>{cell()!.text.slice(range()[0], range()[1])}</Text>
              {cell()!.text.slice(range()[1])}
            </>
          )}
        </If>
      </Text>
    </View>
  );
}

function lineRow(row: DiffRow): Extract<DiffRow, { kind: "line" }> | null {
  return row.kind === "line" ? row : null;
}

function headerOf(row: DiffRow): string {
  return row.kind === "hunk" ? row.header : "";
}

function Row(props: { row: DiffRow; mode: "split" | "unified" }) {
  const row = () => props.row;
  const line = () => lineRow(row());
  return (
    <If when={row().kind === "hunk"} else={
      props.mode === "unified" ? (
        <View style={{ height: 18, flexDirection: "row", alignItems: "center" }}>
          <Cell cell={line()?.left ?? line()?.right ?? null} side={line()?.left ? "left" : "right"} />
        </View>
      ) : (
        <View style={{ height: 18, flexDirection: "row", alignItems: "stretch" }}>
          <View style={{ flexGrow: ratio(), flexBasis: 0, minWidth: 0 }}>
            <Cell cell={line()?.left ?? null} side="left" />
          </View>
          <View style={{ width: fs(7), flexShrink: 0 }} />
          <View style={{ flexGrow: 1 - ratio(), flexBasis: 0, minWidth: 0 }}>
            <Cell cell={line()?.right ?? null} side="right" />
          </View>
        </View>
      )
    }>
      <View style={{ height: fs(20), justifyContent: "center", paddingHorizontal: 8, backgroundColor: T.diffHunkBg, borderTopWidth: 1, borderBottomWidth: 1, borderColor: T.diffHunkBorder }}>
        <Text style={{ color: T.link, fontSize: fs(10), fontFamily: T.mono, numberOfLines: 1 }}>
          {headerOf(row())}
        </Text>
      </View>
    </If>
  );
}

export function DiffRows(props: {
  oldText: string;
  newText: string;
  mode: "split" | "unified";
  oldLabel: string;
  newLabel: string;
}) {
  const data = () => model(props.oldText, props.newText);
  const rows = () => data().rows;
  return (
    <View
      style={{ flex: 1, minHeight: 0, flexDirection: "column", position: "relative", backgroundColor: T.island }}
      onLayout={({ bounds }) => width.set(bounds.size.width)}
      onMouseMove={(event) => move(event.pagePosition)}
      onMouseUp={end}
      onMouseLeave={end}
    >
      <View style={{ height: 24, flexShrink: 0, flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderBottomColor: T.border, backgroundColor: T.elev }}>
        <If when={props.mode === "split"} else={
          <Text style={{ flex: 1, paddingHorizontal: 8, color: T.muted, fontSize: M.tiny, fontFamily: T.ui }}>
            Unified diff
          </Text>
        }>
          <Text style={{ flexGrow: ratio(), flexBasis: 0, paddingHorizontal: 8, color: T.muted, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
            {props.oldLabel}
          </Text>
          <View style={{ width: 7, flexShrink: 0 }} />
          <Text style={{ flexGrow: 1 - ratio(), flexBasis: 0, paddingHorizontal: 8, color: T.muted, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
            {props.newLabel}
          </Text>
        </If>
        <Text style={{ paddingHorizontal: 8, color: T.success, fontSize: M.tiny, fontFamily: T.mono }}>
          {`+${data().additions}`}
        </Text>
        <Text style={{ paddingRight: 8, color: T.danger, fontSize: M.tiny, fontFamily: T.mono }}>
          {`-${data().deletions}`}
        </Text>
      </View>
      <If
        when={rows().length > 0}
        else={
          <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: T.faint, fontSize: M.small, fontFamily: T.ui }}>No textual changes</Text>
          </View>
        }
      >
        <Scroll style={{ flex: 1, minHeight: 0 }} scrollbar={true}>
          <Each of={rows()} key={(row: DiffRow, index) => (row.kind === "hunk" ? `h${index}:${row.header}` : `l${index}`)}>
            {(row) => <Row row={row()} mode={props.mode} />}
          </Each>
        </Scroll>
      </If>
      <If when={props.mode === "split"}>
        <Splitter
          orientation="vertical"
          active={dragging()}
          label="Resize diff panes"
          absolute
          style={{ top: 24, bottom: 0, left: `${ratio() * 100}%`, marginLeft: -3.5, zIndex: 20 }}
          onPressDown={(event) => begin(event.pagePosition)}
          onPress={(event) => {
            if (event.clickCount === 2) {
              resetDrag();
              ratio.set(DEFAULT_DIFF_RATIO);
              void saveLayout();
            }
          }}
        />
      </If>
      <If when={dragging()}>
        <View style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%", zIndex: 15, cursor: "col-resize" }} />
      </If>
    </View>
  );
}
