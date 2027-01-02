// A session's conversation, shown in the editor island. The Agents tool window
// keeps the list (what needs the user); this is where a session is read and
// answered, with the editor's width for long replies, tool output and diffs.
import { Clipboard, Image, List, Scroll, Text, View, effect, signal, windowSize } from "nsh";
import type { ListRef } from "nsh";
import { Input, Menu } from "nsh/base";
import { Button } from "./ui-button";
import { Choice, Icon, IconButton } from "./ui";
import { MenuItem } from "./ui-menu-item";
import { chatCodeFontStack, chatCodeFs, chatFontStack, chatFs } from "./fonts";
import { M, T, disabled, focusRing, fs } from "./theme";
import { errorText, rpc } from "./rpc";
import type { AgentConfigValue, AgentCost, AgentEntry, AgentImage, AgentQuestion, AgentTask, AgentToolDiff } from "./types";
import {
  PI_AGENT_ID,
  addAgentAttachments,
  agentAttachments,
  agentDrafts,
  agentEntries,
  agentEntryImageState,
  agentEntryState,
  agentGroupLabel,
  agentHomeIsolation,
  agentHomeProvider,
  agentHomeStarting,
  agentHomeText,
  agentInstalling,
  agentModel,
  agentProviderName,
  agentProviders,
  agentSending,
  agentStatusColor,
  agentTasks,
  agentUnread,
  answerAgentQuestion,
  dismissAgentInterrupted,
  installAgent,
  installCliAgent,
  isAgentBusy,
  isAgentInterrupted,
  loadAgentEntries,
  loadAgentEntryImages,
  markAgentRead,
  respondAgentPermission,
  removeAgentAttachment,
  resumeAgentTask,
  retryAgentEntryImages,
  sendAgentPrompt,
  setAgentConfig,
  setAgentDraft,
  startAgentTask,
  stopAgentTask,
  unqueueAgentPrompt,
  withdrawAgentPrompt,
} from "./agent";
import { openPath, project, projectName, relativePath, showNotice } from "./workbench";
import { PathPickerHost, openPathPicker } from "./path-picker";
import { formatClock, formatDateTime } from "./format";
import { agentTokenSpeeds } from "./token-speed";
import { firstLine, parseMarkdown, type Block } from "./markdown";

/** Tool output and reasoning open per entry; both stay closed so a long run of
 *  tool calls stays scannable. */
const expanded = signal<Record<string, boolean>>({});
const isOpen = (key: string) => !!expanded()[key];
const toggle = (key: string) => expanded.update((state) => ({ ...state, [key]: !state[key] }));

/** The approval or question whose answer is on its way to the host. */
const answering = signal<string | null>(null);


function cardStyle() {
  return {
  padding: 12,
  gap: 8,
  borderRadius: 10,
  borderWidth: 1,
  get borderColor() {
    return T.borderStrong;
  },
  get backgroundColor() {
    return T.elev;
  },
  };
}

/** A message's text, one `<Text>` per line. */
function Lines(props: { text: () => string; color?: string; italic?: boolean; mono?: boolean }) {
  const lines = () => (props.text() || " ").split("\n");
  return (
    <View selectable style={{ gap: 0 }}>
      <Each of={lines()} key="index">
        {(line) => (
          <Text
            style={{
              color: props.color ?? T.fg,
              fontSize: props.mono ? chatCodeFs(12) : chatFs(13),
              lineHeight: props.mono ? chatCodeFs(18) : chatFs(19),
              fontFamily: props.mono ? chatCodeFontStack() : chatFontStack(),
              fontStyle: props.italic ? "italic" : "normal",
            }}
          >
            {line() || " "}
          </Text>
        )}
      </Each>
    </View>
  );
}

function CODE_STYLE() {
  return {
  padding: 8,
  borderRadius: M.controlRadius,
  borderWidth: 1,
  get borderColor() {
    return T.border;
  },
  get backgroundColor() {
    return T.island;
  },
  };
}

/** Approximate visual units for a cell so CJK and Latin columns size cleanly. */
function cellDisplayUnits(text: string): number {
  let maxUnits = 0;
  for (const line of text.split("\n")) {
    let units = 0;
    for (const ch of line) {
      const cp = ch.codePointAt(0) ?? 0;
      units += cp > 0x2e7f ? 1.85 : 1;
    }
    if (units > maxUnits) maxUnits = units;
  }
  return maxUnits;
}

/** A Markdown table: deterministic aligned columns inside a horizontal scroll container. */
function TableBlock(props: { block: () => Extract<Block, { kind: "table" }> }) {
  const widths = () => {
    const b = props.block();
    const unitPx = chatFs(13) * 0.58;
    const padPx = 22;
    const minPx = 64;
    const maxPx = 280;
    return b.headers.map((header, col) => {
      let units = cellDisplayUnits(header);
      for (const row of b.rows) {
        const cellUnits = cellDisplayUnits(row[col] ?? "");
        if (cellUnits > units) units = cellUnits;
      }
      return Math.round(Math.max(minPx, Math.min(maxPx, units * unitPx + padPx)));
    });
  };
  const totalWidth = () => widths().reduce((sum, w) => sum + w, 0);

  return (
    <View
      style={{
        marginVertical: 2,
        borderRadius: M.controlRadius,
        borderWidth: 1,
        borderColor: T.border,
        backgroundColor: T.island,
        overflow: "hidden",
      }}
    >
      <Scroll horizontal style={{ width: "100%" }}>
        <View style={{ minWidth: "100%", width: totalWidth() }}>
          <View
            style={{
              flexDirection: "row",
              backgroundColor: T.elev,
              borderBottomWidth: 1,
              borderBottomColor: T.borderStrong,
            }}
          >
            <Each of={props.block().headers} key="index">
              {(header, col) => (
                <View
                  style={{
                    flexGrow: widths()[col()] ?? 80,
                    flexShrink: 0,
                    flexBasis: widths()[col()] ?? 80,
                    minWidth: widths()[col()] ?? 80,
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRightWidth: col() < props.block().headers.length - 1 ? 1 : 0,
                    borderRightColor: T.border,
                    overflow: "hidden",
                  }}
                >
                  <Text
                    style={{
                      color: T.fgStrong,
                      fontSize: chatFs(12),
                      fontWeight: "600",
                      lineHeight: chatFs(18),
                      fontFamily: chatFontStack(),
                      textAlign: props.block().align[col()] ?? "left",
                    }}
                  >
                    {header() || " "}
                  </Text>
                </View>
              )}
            </Each>
          </View>
          <Each of={props.block().rows} key="index">
            {(row, rowIndex) => (
              <View
                style={{
                  flexDirection: "row",
                  borderBottomWidth: rowIndex() < props.block().rows.length - 1 ? 1 : 0,
                  borderBottomColor: T.border,
                }}
              >
                <Each of={row()} key="index">
                  {(cell, col) => (
                    <View
                      style={{
                        flexGrow: widths()[col()] ?? 80,
                        flexShrink: 0,
                        flexBasis: widths()[col()] ?? 80,
                        minWidth: widths()[col()] ?? 80,
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRightWidth: col() < props.block().headers.length - 1 ? 1 : 0,
                        borderRightColor: T.border,
                        overflow: "hidden",
                      }}
                    >
                      <Text
                        style={{
                          color: T.fg,
                          fontSize: chatFs(13),
                          lineHeight: chatFs(19),
                          fontFamily: chatFontStack(),
                          textAlign: props.block().align[col()] ?? "left",
                        }}
                      >
                        {cell() || " "}
                      </Text>
                    </View>
                  )}
                </Each>
              </View>
            )}
          </Each>
        </View>
      </Scroll>
    </View>
  );
}

/** One Markdown block: a heading, a line, a list item, a quote, code, a table or a rule. */
function BlockView(props: { block: () => Block }) {
  const block = () => props.block();
  return (
    <View>
      <If when={block().kind === "h"}>
        <Text
          style={{
            paddingTop: 4,
            color: T.fgStrong,
            fontSize: chatFs((block() as Extract<Block, { kind: "h" }>).level <= 2 ? 15 : 14),
            fontWeight: "600",
            lineHeight: chatFs(22),
            fontFamily: chatFontStack(),
          }}
        >
          {(block() as Extract<Block, { kind: "h" }>).text}
        </Text>
      </If>
      <If when={block().kind === "p"}>
        <Text style={{ color: T.fg, fontSize: chatFs(13), lineHeight: chatFs(20), fontFamily: chatFontStack() }}>
          {(block() as Extract<Block, { kind: "p" }>).text || " "}
        </Text>
      </If>
      <If when={block().kind === "list"}>
        <View style={{ gap: 2 }}>
          <Each of={(block() as Extract<Block, { kind: "list" }>).items} key="index">
            {(item) => (
              <View style={{ flexDirection: "row", gap: 6, paddingLeft: item().depth * 14 }}>
                <Text
                  style={{
                    minWidth: 12,
                    color: T.subtle,
                    fontSize: chatFs(13),
                    lineHeight: chatFs(20),
                    fontFamily: chatFontStack(),
                  }}
                >
                  {item().marker}
                </Text>
                <Text style={{ flex: 1, minWidth: 0, color: T.fg, fontSize: chatFs(13), lineHeight: chatFs(20), fontFamily: chatFontStack() }}>
                  {item().text}
                </Text>
              </View>
            )}
          </Each>
        </View>
      </If>
      <If when={block().kind === "quote"}>
        <View style={{ paddingLeft: 8, borderLeftWidth: 2, borderLeftColor: T.borderStrong }}>
          <Text style={{ color: T.muted, fontSize: chatFs(13), lineHeight: chatFs(20), fontFamily: chatFontStack(), fontStyle: "italic" }}>
            {(block() as Extract<Block, { kind: "quote" }>).text}
          </Text>
        </View>
      </If>
      <If when={block().kind === "code"}>
        <View style={{ ...CODE_STYLE(), flexDirection: "row", alignItems: "flex-start", gap: 4 }}>
          <Scroll horizontal scrollbar={false} style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ color: T.fg, fontSize: chatCodeFs(12), lineHeight: chatCodeFs(18), fontFamily: chatCodeFontStack() }}>
              {(block() as Extract<Block, { kind: "code" }>).text || " "}
            </Text>
          </Scroll>
          <IconButton
            icon="copy"
            label="Copy code"
            size={11}
            style={{ width: 20, height: 20, flexShrink: 0 }}
            onPress={() => copy((block() as Extract<Block, { kind: "code" }>).text)}
          />
        </View>
      </If>
      <If when={block().kind === "table"}>
        <TableBlock block={() => block() as Extract<Block, { kind: "table" }>} />
      </If>
      <If when={block().kind === "hr"}>
        <View style={{ height: 1, marginVertical: 4, backgroundColor: T.borderStrong }} />
      </If>
    </View>
  );
}

/** The agent's reply as Markdown, or any plain text as its lines. */
function MessageBody(props: { text: () => string; markdown?: boolean }) {
  const blocks = () => (props.markdown === false ? [] : parseMarkdown(props.text()));
  const plain = () => (props.text() || " ").split("\n");
  return (
    <View selectable style={{ gap: 4 }}>
      <If when={props.markdown === false}>
        <Each of={plain()} key="index">
          {(line) => (
            <Text style={{ color: T.fg, fontSize: chatFs(13), lineHeight: chatFs(19), fontFamily: chatFontStack() }}>{line() || " "}</Text>
          )}
        </Each>
      </If>
      <If when={props.markdown !== false}>
        <Each of={blocks()} key="index">
          {(block) => <BlockView block={block} />}
        </Each>
      </If>
    </View>
  );
}

function hasTextSelection(): boolean {
  try {
    const sel = (globalThis as { getSelection?: () => { toString(): string } | null }).getSelection?.();
    return !!sel && sel.toString().length > 0;
  } catch {
    return false;
  }
}

function collapseOnTap(fn: () => void): () => void {
  return () => {
    if (hasTextSelection()) return;
    fn();
  };
}

function copy(text: string) {
  void Clipboard.writeText(text).then(
    () => showNotice("Copied"),
    () => showNotice("Cannot copy"),
  );
}

/** One changed file of an edit tool: its VCS diff opens inline, with a button
 *  to open the file itself. */
function DiffFileRow(props: { diff: AgentToolDiff }) {
  const open = signal(false);
  const text = signal<string | null>(null);
  const error = signal("");
  effect(() => {
    if (!open() || text() !== null) return;
    let live = true;
    rpc.invoke<string>("vcs_diff_text", { path: props.diff.path, staged: false }).then(
      (value) => { if (live) text.set(value); },
      (cause) => { if (live) error.set(errorText(cause)); },
    );
    return () => { live = false; };
  });
  return (
    <View style={{ gap: 2 }}>
      <Button
        onPress={() => open.set(!open())}
        accessibilityLabel={`${open() ? "Hide" : "Show"} diff for ${relativePath(props.diff.path)}`}
        style={{
          minHeight: 26,
          paddingHorizontal: 6,
          flexDirection: "row",
          alignItems: "center",
          gap: 6,
          borderRadius: M.controlRadius,
          cursor: "pointer",
        }}
        hoverStyle={{ backgroundColor: T.hover }}
        focusVisibleStyle={focusRing}
      >
        <Icon name="file-text" size={12} opacity={0.7} />
        <Text style={{ flex: 1, minWidth: 0, color: T.fg, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 1 }}>
          {relativePath(props.diff.path)}
        </Text>
        <Text style={{ color: T.success, fontSize: M.tiny, fontFamily: T.mono }}>{`+${props.diff.added}`}</Text>
        <Text style={{ color: T.danger, fontSize: M.tiny, fontFamily: T.mono }}>{`\u2212${props.diff.removed}`}</Text>
        <Icon name={open() ? "chevron-down" : "chevron-right"} size={11} opacity={0.45} />
      </Button>
      <If when={open()}>
        <View
          style={{
            marginLeft: 16,
            padding: 6,
            borderRadius: M.controlRadius,
            borderWidth: 1,
            borderColor: T.border,
            backgroundColor: T.island,
            gap: 4,
          }}
        >
          <If when={!!error()}>
            <Text style={{ color: T.danger, fontSize: M.tiny, fontFamily: T.ui }}>{error()}</Text>
          </If>
          <If when={text() !== null && !error()}>
            <View
              onPress={collapseOnTap(() => open.set(false))}
              style={{ cursor: "pointer" }}
              accessibilityHint="Tap to collapse diff"
            >
              <Scroll style={{ maxHeight: 240 }} contentStyle={{ paddingRight: 4 }}>
                <Each of={(text() || "No textual diff for this file.").split("\n")} key="index">
                  {(line) => (
                    <Text
                      style={{
                        color: line().startsWith("+") && !line().startsWith("+++") ? T.success
                          : line().startsWith("-") && !line().startsWith("---") ? T.danger
                            : line().startsWith("@@") ? T.accent : T.muted,
                        fontSize: M.tiny,
                        lineHeight: fs(16),
                        fontFamily: T.mono,
                      }}
                    >
                      {line() || " "}
                    </Text>
                  )}
                </Each>
              </Scroll>
            </View>
          </If>
          <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 2 }}>
            <IconButton icon="editor" label="Open file" size={12} style={{ width: 22, height: 22 }} onPress={() => void openPath(props.diff.path)} />
            <IconButton icon="copy" label="Copy diff" size={12} style={{ width: 22, height: 22 }} onPress={() => copy(text() || "")} />
          </View>
        </View>
      </If>
    </View>
  );
}

function EntryImage(props: { image: () => AgentImage }) {
  const ratio = signal<number | null>(null);
  return (
    <Image
      src={`data:${props.image().mimeType};base64,${props.image().data}`}
      onLoad={(event) => {
        const { width, height } = event.size;
        if (width > 0 && height > 0) ratio.set(width / height);
      }}
      style={{
        width: "100%",
        maxHeight: 360,
        ...(ratio() ? { aspectRatio: ratio()! } : { height: 180 }),
        objectFit: "contain",
        borderRadius: 6,
        borderWidth: 1,
        borderColor: T.border,
        backgroundColor: T.island,
      }}
      accessibilityLabel={props.image().name ?? "Image"}
    />
  );
}

/** Inline images of an entry: shown when present, fetched on demand for history entries
 *  whose metadata arrived without their bytes. */
function EntryImages(props: { task: string; index: () => number; images: () => AgentImage[] }) {
  const images = () => props.images();
  const imageState = () => agentEntryImageState()[`${props.task}:${props.index()}`];
  effect(() => {
    if (images().some((image) => !image.data) && !imageState()) {
      loadAgentEntryImages(props.task, props.index());
    }
  });
  return (
    <If when={images().length > 0}>
      <View style={{ gap: 6 }}>
        <Each of={images()} key="index">
          {(image) => (
            <If
              when={!!image().data}
              else={
                <View
                  style={{
                    minHeight: 80,
                    paddingHorizontal: 12,
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 8,
                    borderRadius: 6,
                    borderWidth: 1,
                    borderColor: T.border,
                    backgroundColor: T.island,
                  }}
                >
                  <If
                    when={imageState() === "failed"}
                    else={
                      <Text style={{ color: T.subtle, fontSize: M.tiny, fontFamily: T.ui }}>Loading image…</Text>
                    }
                  >
                    <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.ui }}>
                      Could not load image
                    </Text>
                    <IconButton
                      icon="refresh"
                      label="Retry loading image"
                      size={13}
                      style={{ width: 28, height: 28 }}
                      onPress={() => retryAgentEntryImages(props.task, props.index())}
                    />
                  </If>
                </View>
              }
            >
              <EntryImage image={() => image()} />
            </If>
          )}
        </Each>
      </View>
    </If>
  );
}

function ToolRow(props: {
  entry: () => Extract<AgentEntry, { type: "tool" }>;
  entryKey: string;
  task: string;
  index: () => number;
  onCollapseGroup?: () => void;
}) {
  const entry = () => props.entry();
  const open = () => isOpen(props.entryKey);
  const output = () => entry().output ?? "";
  const images = () => entry().images ?? [];
  const diffs = () => entry().diffs ?? [];
  const command = () => entry().command ?? (entry().kind === "execute" ? entry().title : null);
  const expandable = () => !!output() || !!command() || diffs().length > 0 || images().length > 0;
  const mark = () => {
    switch (entry().status) {
      case "running":
        return "•";
      case "completed":
        return "✓";
      case "failed":
        return "✕";
      default:
        return "○";
    }
  };
  const markColor = () =>
    entry().status === "failed" ? T.danger : entry().status === "completed" ? T.success : T.subtle;
  const added = () => diffs().reduce((sum, diff) => sum + diff.added, 0);
  const removed = () => diffs().reduce((sum, diff) => sum + diff.removed, 0);
  const duration = () => {
    const started = entry().startedMs;
    const ended = entry().endedMs;
    if (!started || !ended || ended <= started) return "";
    const seconds = Math.round((ended - started) / 1000);
    return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  };
  return (
    <View style={{ gap: 1 }}>
      <Button
        onPress={() => {
          if (expandable()) toggle(props.entryKey);
          else props.onCollapseGroup?.();
        }}
        style={{
          minHeight: 22,
          flexDirection: "row",
          alignItems: "center",
          gap: 5,
          paddingHorizontal: 4,
          paddingVertical: 1,
          borderRadius: 5,
          cursor: expandable() || props.onCollapseGroup ? "pointer" : "default",
        }}
        hoverStyle={expandable() || props.onCollapseGroup ? { backgroundColor: T.hover } : undefined}
        focusVisibleStyle={focusRing}
        accessibilityLabel={`${entry().title}, ${entry().status}`}
        accessibilityHint={expandable() ? "Shows or hides the tool's details" : props.onCollapseGroup ? "Collapses the step group" : undefined}
      >
        <Text style={{ color: markColor(), fontSize: fs(11), fontFamily: T.mono }}>{mark()}</Text>
        <View style={{ flex: 1, minWidth: 0, gap: 0 }}>
          <Text
            style={{
              color: T.muted,
              fontSize: M.small,
              fontFamily: T.ui,
              numberOfLines: 1,
            }}
          >
            {entry().title}
          </Text>
          <If when={!!command() && command() !== entry().title}>
            <Text style={{ color: T.faint, fontSize: fs(10), fontFamily: T.mono, numberOfLines: 1 }}>
              {`$ ${command() ?? ""}`}
            </Text>
          </If>
        </View>
        <If when={images().length > 0}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
            <Icon name="file-image" size={11} opacity={0.65} />
            <Text style={{ color: T.faint, fontSize: fs(10), fontFamily: T.mono }}>{images().length}</Text>
          </View>
        </If>
        <If when={diffs().length > 0}>
          <Text style={{ color: T.success, fontSize: fs(10), fontFamily: T.mono }}>{`+${added()}`}</Text>
          <Text style={{ color: T.danger, fontSize: fs(10), fontFamily: T.mono }}>{`\u2212${removed()}`}</Text>
          <Text style={{ color: T.faint, fontSize: fs(10), fontFamily: T.mono }}>
            {`${diffs().length} file${diffs().length === 1 ? "" : "s"}`}
          </Text>
        </If>
        <If when={!!duration()}>
          <Text style={{ color: T.faint, fontSize: fs(10), fontFamily: T.mono }}>{duration()}</Text>
        </If>
        <If when={expandable()}>
          <Icon name={open() ? "chevron-down" : "chevron-right"} size={11} opacity={0.55} />
        </If>
      </Button>
      <If when={open()}>
        <View
          style={{
            marginLeft: 14,
            padding: 6,
            gap: 4,
            borderRadius: 6,
            borderWidth: 1,
            borderColor: T.border,
            backgroundColor: T.island,
          }}
        >
          <If when={images().length > 0}>
            <View onPress={collapseOnTap(() => toggle(props.entryKey))} style={{ cursor: "pointer" }}>
              <EntryImages task={props.task} index={props.index} images={images} />
            </View>
          </If>
          <If when={diffs().length > 0}>
            <View style={{ gap: 2 }}>
              <Each of={diffs()} key={(diff) => diff.path}>
                {(diff) => <DiffFileRow diff={diff()} />}
              </Each>
            </View>
          </If>
          <If when={!!command()}>
            <View onPress={collapseOnTap(() => toggle(props.entryKey))} style={{ cursor: "pointer" }}>
              <Text style={{ color: T.fg, fontSize: M.small, lineHeight: fs(18), fontFamily: T.mono }}>
                {`$ ${command() ?? ""}`}
              </Text>
            </View>
          </If>
          <If when={!!output()}>
            <View onPress={collapseOnTap(() => toggle(props.entryKey))} style={{ cursor: "pointer" }}>
              <Scroll style={{ maxHeight: 240 }} contentStyle={{ paddingRight: 4 }}>
                <Lines text={() => output()} color={T.subtle} mono />
              </Scroll>
            </View>
            <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
              <IconButton icon="copy" label="Copy the output" size={12} style={{ width: 22, height: 22 }} onPress={() => copy(output())} />
            </View>
          </If>
        </View>
      </If>
    </View>
  );
}


/** The answer a question card sends: the option itself, or a JSON object keyed
 *  by question when the agent asked several at once. */
function questionAnswer(questions: AgentQuestion[], label: string): string {
  const first = questions[0];
  if (questions.length <= 1 || !first) return label;
  return JSON.stringify({ [first.question]: [label] });
}

function QuestionCard(props: { task: string; entry: () => Extract<AgentEntry, { type: "question" }> }) {
  const entry = () => props.entry();
  const key = () => `${props.task}:q:${entry().id}`;
  const busy = () => answering() === key();
  const pending = () => !entry().chosen;
  return (
    <View style={[{ ...cardStyle() }, pending() ? { borderColor: T.accent } : null]}>
      <Text style={{ color: T.fgStrong, fontSize: M.ui, fontWeight: "600", fontFamily: T.ui }}>
        {entry().title || "The agent needs an answer"}
      </Text>
      <Each of={entry().questions} key="index">
        {(question) => (
          <View style={{ gap: 5 }}>
            <Text style={{ color: T.fg, fontSize: M.small, lineHeight: fs(18), fontFamily: T.ui }}>
              {question().question}
            </Text>
            <If when={pending()}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                <Each of={question().options} key="index">
                  {(option) => (
                    <Choice
                      label={option().label}
                      disabled={busy()}
                      onPress={() => {
                        answering.set(key());
                        void answerAgentQuestion(props.task, entry().id, questionAnswer(entry().questions, option().label))
                          .catch(() => undefined)
                          .finally(() => answering.set(null));
                      }}
                    />
                  )}
                </Each>
              </View>
            </If>
          </View>
        )}
      </Each>
      <If when={!!entry().chosen}>
        <Text style={{ color: T.subtle, fontSize: M.tiny, fontFamily: T.ui }}>{`Answered: ${entry().chosen}`}</Text>
      </If>
    </View>
  );
}

function PermissionCard(props: { task: string; entry: () => Extract<AgentEntry, { type: "permission" }> }) {
  const entry = () => props.entry();
  const key = () => `${props.task}:p:${entry().id}`;
  const busy = () => answering() === key();
  const pending = () => !entry().chosen;
  return (
    <View style={[{ ...cardStyle() }, pending() ? { borderColor: T.accent } : null]}>
      <Text style={{ color: T.fgStrong, fontSize: M.ui, fontWeight: "600", fontFamily: T.ui }}>
        {entry().title || "The agent asks for permission"}
      </Text>
      <If when={!!entry().command}>
        <Text
          style={{
            padding: 6,
            borderRadius: M.controlRadius,
            backgroundColor: T.island,
            color: T.fg,
            fontSize: M.small,
            lineHeight: fs(18),
            fontFamily: T.mono,
          }}
        >
          {entry().command ?? ""}
        </Text>
      </If>
      <If when={pending()}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          <Each of={entry().options} key={(option) => option.id}>
            {(option) => (
              <Choice
                label={option().name}
                danger={option().kind.startsWith("reject")}
                disabled={busy()}
                onPress={() => {
                  answering.set(key());
                  void respondAgentPermission(props.task, entry().id, option().id)
                    .catch(() => undefined)
                    .finally(() => answering.set(null));
                }}
              />
            )}
          </Each>
        </View>
      </If>
      <If when={!!entry().chosen}>
        <Text style={{ color: T.subtle, fontSize: M.tiny, fontFamily: T.ui }}>{`Answered: ${entry().chosen}`}</Text>
      </If>
    </View>
  );
}

function isSessionContext(text: string): boolean {
  return /(^|\n)## (Context|Skills|Extensions)\b/.test(text);
}

function contextSummary(text: string): string {
  const count = (heading: string) => {
    const section = new RegExp(String.raw`\n## ${heading}\n([\s\S]*?)(?=\n## |$)`).exec(text)?.[1] ?? "";
    return section.split("\n").filter((line) => /^\s*[-*]\s+/.test(line)).length;
  };
  const parts = [
    count("Context") ? `${count("Context")} file${count("Context") === 1 ? "" : "s"}` : "",
    count("Skills") ? `${count("Skills")} skill${count("Skills") === 1 ? "" : "s"}` : "",
    count("Extensions") ? `${count("Extensions")} extension${count("Extensions") === 1 ? "" : "s"}` : "",
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "Session context";
}

/** A row of the conversation list: one entry, or a run of consecutive
 *  reasoning/tool entries folded into one collapsed group. */
type ConversationRow =
  | { kind: "earlier"; remaining: number }
  | { kind: "entry"; entry: AgentEntry; index: number }
  | { kind: "run"; start: number; count: number; thoughts: number; tools: number; failed: number };

/** Rows shown before the "Show earlier messages" button restores the previous ones. */
const INITIAL_ROWS = 100;

/** Folds each run of consecutive thought/tool entries into one row so a long
 *  turn stays scannable; `offset` is the absolute index of `entries[0]`. */
function conversationRows(entries: AgentEntry[], offset = 0): ConversationRow[] {
  const rows: ConversationRow[] = [];
  let i = 0;
  while (i < entries.length) {
    const entry = entries[i];
    if (entry.type === "thought" || entry.type === "tool") {
      const start = i;
      let thoughts = 0;
      let tools = 0;
      let failed = 0;
      while (i < entries.length && (entries[i].type === "thought" || entries[i].type === "tool")) {
        const part = entries[i];
        if (part.type === "thought") thoughts += 1;
        else if (part.type === "tool") {
          tools += 1;
          if (part.status === "failed") failed += 1;
        }
        i += 1;
      }
      rows.push({ kind: "run", start: offset + start, count: i - start, thoughts, tools, failed });
      continue;
    }
    rows.push({ kind: "entry", entry, index: offset + i });
    i += 1;
  }
  return rows;
}

/** Earlier entries are not loaded into the conversation until asked for. */
const CONVERSATION_MAX_WIDTH = 780;

function conversationPadX(mobile?: boolean): number {
  return mobile || windowSize().width < 760 ? 16 : 24;
}

function EarlierRow(props: { remaining: () => number; onLoad: () => void }) {
  return (
    <View style={{ width: "100%", alignItems: "center" }}>
      <View style={{ width: "100%", maxWidth: CONVERSATION_MAX_WIDTH, flexDirection: "row", justifyContent: "center", paddingVertical: 2 }}>
        <Button
          onPress={props.onLoad}
          style={{
            height: 26,
            paddingHorizontal: 10,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            borderRadius: 13,
            borderWidth: 1,
            borderColor: T.border,
            backgroundColor: T.elev,
            cursor: "pointer",
          }}
          hoverStyle={{ backgroundColor: T.hover, borderColor: T.borderStrong }}
          focusVisibleStyle={focusRing}
          accessibilityLabel={`Show ${props.remaining()} earlier messages`}
        >
          <Icon name="history" size={12} opacity={0.65} />
          <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.ui }}>
            {`Show ${props.remaining()} earlier message${props.remaining() === 1 ? "" : "s"}`}
          </Text>
        </Button>
      </View>
    </View>
  );
}

/** The label of a folded run: what it holds and how it ended. */
function runLabel(run: Extract<ConversationRow, { kind: "run" }>): string {
  const parts: string[] = [];
  if (run.tools > 0) parts.push(`${run.tools} tool${run.tools === 1 ? "" : "s"}`);
  if (run.thoughts > 0) parts.push(`${run.thoughts} thought${run.thoughts === 1 ? "" : "s"}`);
  return parts.join(" · ") || "Details";
}

/** A run of consecutive thought/tool entries: one unified group, collapsed by
 *  default. Expanding shows each step inline (tool status/title/command/duration,
 *  thought preview), still compact. */
function RunGroup(props: { task: string; run: () => Extract<ConversationRow, { kind: "run" }>; entries: () => AgentEntry[] }) {
  const run = () => props.run();
  const key = () => `${props.task}:run:${run().start}`;
  const open = () => isOpen(key());
  const active = () => props.entries().some((entry) => entry.type === "tool" && entry.status === "running");
  const summary = () => {
    const label = runLabel(run());
    return active() ? `Working… · ${label}` : label;
  };
  return (
    <View style={{ width: "100%", alignItems: "center" }}>
      <View style={{ width: "100%", maxWidth: CONVERSATION_MAX_WIDTH }}>
        <Button
          onPress={() => toggle(key())}
          style={{
            alignSelf: "flex-start",
            height: 26,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            paddingHorizontal: 8,
            borderRadius: 6,
            borderWidth: 1,
            borderColor: T.border,
            backgroundColor: T.elev,
            cursor: "pointer",
          }}
          hoverStyle={{ backgroundColor: T.hover, borderColor: T.borderStrong }}
          focusVisibleStyle={focusRing}
          accessibilityLabel={`${summary()}${run().failed > 0 ? `, ${run().failed} failed` : ""}`}
          accessibilityHint={open() ? "Hides the steps" : "Shows the steps"}
        >
          <Icon name={open() ? "chevron-down" : "chevron-right"} size={11} opacity={0.6} />
          <If when={active()}>
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: T.accent }} />
          </If>
          <Text
            style={{
              color: active() ? T.fg : T.muted,
              fontSize: M.tiny,
              fontWeight: active() ? "600" : "400",
              fontFamily: T.ui,
            }}
          >
            {summary()}
          </Text>
          <If when={run().failed > 0}>
            <Text style={{ color: T.danger, fontSize: M.tiny, fontFamily: T.mono }}>
              {`· ${run().failed} failed`}
            </Text>
          </If>
        </Button>
        <If when={open()}>
          <View style={{ marginTop: 4, flexDirection: "row", alignItems: "stretch" }}>
            <Button
              onPress={() => toggle(key())}
              accessibilityLabel={`Collapse ${summary()}`}
              style={{
                width: 14,
                alignSelf: "stretch",
                marginLeft: -4,
                marginRight: 2,
                flexDirection: "column",
                alignItems: "center",
                borderRadius: 4,
                cursor: "pointer",
              }}
              hoverStyle={{ backgroundColor: T.hover }}
              focusVisibleStyle={focusRing}
            >
              <View style={{ width: 2, flex: 1, borderRadius: 1, backgroundColor: T.border }} />
            </Button>
            <View style={{ flex: 1, minWidth: 0, paddingVertical: 2, gap: 2 }}>
              <Each of={props.entries().map((entry, offset) => ({ entry, index: run().start + offset }))} key={(item) => String(item.index)}>
                {(item) => (
                  <EntryRow
                    task={props.task}
                    entry={() => item().entry}
                    index={() => item().index}
                    onCollapseGroup={() => toggle(key())}
                  />
                )}
              </Each>
              <If when={props.entries().length >= 2}>
                <Button
                  onPress={() => toggle(key())}
                  accessibilityLabel={`Collapse ${summary()}`}
                  style={{
                    alignSelf: "flex-start",
                    height: 24,
                    marginTop: 4,
                    paddingHorizontal: 8,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 5,
                    borderRadius: 6,
                    borderWidth: 1,
                    borderColor: T.border,
                    backgroundColor: T.elev,
                    cursor: "pointer",
                  }}
                  hoverStyle={{ backgroundColor: T.hover, borderColor: T.borderStrong }}
                  focusVisibleStyle={focusRing}
                >
                  <Icon name="collapse-all" size={11} opacity={0.65} />
                  <Text style={{ color: T.subtle, fontSize: M.tiny, fontFamily: T.ui }}>
                    Collapse
                  </Text>
                </Button>
              </If>
            </View>
          </View>
        </If>
      </View>
    </View>
  );
}

function subagentStatusLabel(status: string): string {
  switch (status) {
    case "needsInput":
      return "Needs input";
    case "running":
      return "Running";
    case "done":
      return "Done";
    case "cancelled":
      return "Cancelled";
    case "failed":
      return "Failed";
    default:
      return status;
  }
}

type TurnReplyMeta = {
  duration: string;
  clock: string;
  files: number;
  added: number;
  removed: number;
  tokens: string;
};

function formatElapsed(ms: number): string {
  const safe = Math.max(0, ms);
  if (safe < 10_000) return `${Math.max(0.1, Math.round(safe / 100) / 10).toFixed(1)}s`;
  if (safe < 60_000) return `${Math.round(safe / 1000)}s`;
  const totalSec = Math.round(safe / 1000);
  if (totalSec < 3600) {
    const mins = Math.floor(totalSec / 60);
    const secs = totalSec % 60;
    return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
  }
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.round((totalSec % 3600) / 60);
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

/** Real completion metrics for the final assistant reply of a finished turn. */
function turnReplyMeta(entries: AgentEntry[], index: number, task: AgentTask | undefined): TurnReplyMeta | null {
  const current = entries[index];
  if (!current || current.type !== "agent" || isSessionContext(current.text)) return null;

  let turnEnd = entries.length;
  for (let i = index + 1; i < entries.length; i++) {
    const entry = entries[i];
    if (entry.type === "user" && !entry.steered) {
      turnEnd = i;
      break;
    }
    if (entry.type === "agent" && !isSessionContext(entry.text)) return null;
  }

  const isLatestTurn = turnEnd === entries.length;
  if (isLatestTurn && task && isAgentBusy(task)) return null;

  let turnStart = -1;
  for (let i = index - 1; i >= 0; i--) {
    const entry = entries[i];
    if (entry.type === "user" && !entry.steered) {
      turnStart = i;
      break;
    }
  }

  const startEntry = turnStart >= 0 ? entries[turnStart] : undefined;
  const sentMs = startEntry?.type === "user" ? startEntry.sentMs ?? null : null;
  const doneMs = startEntry?.type === "user" ? startEntry.doneMs ?? null : null;

  let maxEndedMs: number | null = null;
  const editedFiles = new Set<string>();
  let added = 0;
  let removed = 0;
  for (let i = turnStart + 1; i < turnEnd; i++) {
    const entry = entries[i];
    if (entry.type === "tool") {
      if (entry.endedMs != null && (maxEndedMs == null || entry.endedMs > maxEndedMs)) {
        maxEndedMs = entry.endedMs;
      }
      for (const diff of entry.diffs ?? []) {
        editedFiles.add(diff.path);
        added += diff.added;
        removed += diff.removed;
      }
    }
  }

  const elapsedMs =
    sentMs != null && doneMs != null && doneMs >= sentMs
      ? doneMs - sentMs
      : sentMs != null && maxEndedMs != null && maxEndedMs > sentMs
        ? maxEndedMs - sentMs
        : null;
  const duration = elapsedMs != null ? formatElapsed(elapsedMs) : "";
  const clock = doneMs != null ? formatClock(doneMs) : "";
  const outTokens = isLatestTurn ? task?.stats?.tokens?.output ?? 0 : 0;
  const tokens = outTokens > 0 ? `${formatTokens(outTokens)} tok` : "";

  if (!duration && !clock && editedFiles.size === 0 && !tokens) return null;
  return {
    duration,
    clock,
    files: editedFiles.size,
    added,
    removed,
    tokens,
  };
}

function ReplyCopyButton(props: { text: () => string; size?: number; compact?: boolean }) {
  const copied = signal(false);
  let timer: ReturnType<typeof setTimeout> | null = null;
  return (
    <IconButton
      icon={copied() ? "check" : "copy"}
      label={copied() ? "Copied" : "Copy the reply"}
      size={props.size ?? 13}
      style={{
        width: props.compact ? 26 : 22,
        height: props.compact ? 26 : 22,
        opacity: copied() ? 1 : 0.72,
      }}
      onPress={() => {
        copy(props.text());
        copied.set(true);
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => copied.set(false), 1400);
      }}
    />
  );
}

function EntryRow(props: { task: string; entry: () => AgentEntry; index: () => number; onCollapseGroup?: () => void }) {
  const entry = () => props.entry();
  const key = () => `${props.task}:${props.index()}`;
  const replyHover = signal(false);
  const compact = () => windowSize().width < 760;
  const replyMeta = () => {
    if (entry().type !== "agent") return null;
    return turnReplyMeta(agentEntries()[props.task] ?? [], props.index(), agentTasks()[props.task]);
  };
  effect(() => {
    key();
    replyHover.set(false);
  });
  return (
    <View style={{ width: "100%", alignItems: "center" }}>
    <View style={{ width: "100%", maxWidth: CONVERSATION_MAX_WIDTH, paddingTop: entry().type === "user" && !(entry() as { steered?: boolean }).steered ? 3 : 0 }}>
      <If when={entry().type === "user"}>
        <View style={{ width: "100%", flexDirection: "row", justifyContent: "flex-end", alignItems: "flex-end", gap: 8, paddingVertical: 2 }}>
          <If when={!!(entry() as Extract<AgentEntry, { type: "user" }>).sentMs}>
            <Text style={{ color: T.faint, fontSize: fs(10), fontFamily: T.mono, paddingBottom: 4, flexShrink: 0 }}>
              {formatClock((entry() as Extract<AgentEntry, { type: "user" }>).sentMs ?? 0)}
            </Text>
          </If>
          <View
            style={{
              maxWidth: "82%",
              paddingHorizontal: 14,
              paddingVertical: 9,
              gap: 4,
              borderRadius: 16,
              borderBottomRightRadius: 4,
              borderWidth: 1,
              borderColor: T.userBubbleBorder,
              backgroundColor: T.userBubbleBg,
            }}
          >
            <If when={(entry() as Extract<AgentEntry, { type: "user" }>).steered}>
              <Text style={{ color: T.accent, fontSize: fs(10), fontWeight: "600", fontFamily: T.ui }}>
                Sent into turn
              </Text>
            </If>
            <Lines text={() => (entry() as Extract<AgentEntry, { type: "user" }>).text} />
            <If when={((entry() as Extract<AgentEntry, { type: "user" }>).images ?? []).length > 0}>
              <EntryImages
                task={props.task}
                index={() => props.index()}
                images={() => (entry() as Extract<AgentEntry, { type: "user" }>).images ?? []}
              />
            </If>
            <If when={((entry() as Extract<AgentEntry, { type: "user" }>).attachments ?? []).length > 0}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
                <Each of={(entry() as Extract<AgentEntry, { type: "user" }>).attachments} key={(path) => path}>
                  {(path) => (
                    <Button
                      onPress={() => void openPath(path())}
                      accessibilityLabel={`Open ${relativePath(path())}`}
                      style={{
                        maxWidth: "100%",
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 5,
                        paddingHorizontal: 7,
                        height: 22,
                        borderRadius: 6,
                        borderWidth: 1,
                        borderColor: T.border,
                        backgroundColor: T.island,
                        cursor: "pointer",
                      }}
                      hoverStyle={{ backgroundColor: T.hover }}
                      focusVisibleStyle={focusRing}
                    >
                      <Icon name="file-text" size={11} opacity={0.7} />
                      <Text style={{ maxWidth: 240, color: T.muted, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 1 }}>
                        {relativePath(path())}
                      </Text>
                    </Button>
                  )}
                </Each>
              </View>
            </If>
          </View>
        </View>
      </If>
      <If when={entry().type === "agent"}>
        <View style={{ paddingVertical: 1, gap: 1 }}>
          <If when={isSessionContext((entry() as Extract<AgentEntry, { type: "agent" }>).text)}>
            <Button
              onPress={() => toggle(`${key()}:context`)}
              style={{ minHeight: 22, paddingHorizontal: 4, borderRadius: 5, flexDirection: "row", alignItems: "center", gap: 6, cursor: "pointer" }}
              hoverStyle={{ backgroundColor: T.hover }}
              focusVisibleStyle={focusRing}
              accessibilityLabel="Session context"
              accessibilityHint={isOpen(`${key()}:context`) ? "Hides the context" : "Shows the context"}
            >
              <Icon name="tw-agents" size={12} opacity={0.65} />
              <Text style={{ color: T.subtle, fontSize: M.tiny, fontWeight: "600", fontFamily: T.ui }}>
                SESSION CONTEXT
              </Text>
              <If when={!isOpen(`${key()}:context`)}>
                <Text style={{ flex: 1, minWidth: 0, color: T.faint, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
                  {contextSummary((entry() as Extract<AgentEntry, { type: "agent" }>).text)}
                </Text>
              </If>
              <View style={{ flex: 1 }} />
              <Icon name={isOpen(`${key()}:context`) ? "chevron-down" : "chevron-right"} size={12} opacity={0.55} />
            </Button>
            <If when={isOpen(`${key()}:context`)}>
              <View
                onPress={collapseOnTap(() => toggle(`${key()}:context`))}
                style={{ cursor: "pointer" }}
                accessibilityHint="Tap to collapse session context"
              >
                <MessageBody text={() => (entry() as Extract<AgentEntry, { type: "agent" }>).text} />
              </View>
              <View style={{ flexDirection: "row", justifyContent: "flex-end", marginTop: 2 }}>
                <IconButton
                  icon="copy"
                  label="Copy the reply"
                  size={12}
                  style={{ width: 22, height: 22 }}
                  onPress={() => copy((entry() as Extract<AgentEntry, { type: "agent" }>).text)}
                />
              </View>
            </If>
          </If>
          <If when={!isSessionContext((entry() as Extract<AgentEntry, { type: "agent" }>).text)}>
            <View
              style={{ position: "relative", width: "100%" }}
              onMouseEnter={() => replyHover.set(true)}
              onMouseLeave={() => replyHover.set(false)}
            >
              <MessageBody text={() => (entry() as Extract<AgentEntry, { type: "agent" }>).text} />
              <If when={!compact() && !replyMeta() && replyHover()}>
                <View
                  style={{
                    position: "absolute",
                    top: 0,
                    right: 0,
                    paddingLeft: 6,
                    backgroundColor: T.island,
                    borderRadius: M.controlRadius,
                  }}
                >
                  <ReplyCopyButton text={() => (entry() as Extract<AgentEntry, { type: "agent" }>).text} size={12} />
                </View>
              </If>
              <If when={!!replyMeta() || compact()}>
                <View
                  style={{
                    minHeight: 26,
                    marginTop: 4,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                    <If when={!!replyMeta()?.duration}>
                      <Text style={{ color: T.subtle, fontSize: M.tiny, fontFamily: T.mono }}>
                        {replyMeta()?.duration ?? ""}
                      </Text>
                    </If>
                    <If when={(replyMeta()?.files ?? 0) > 0}>
                      <If when={!!replyMeta()?.duration}>
                        <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>·</Text>
                      </If>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                        <Text style={{ color: T.subtle, fontSize: M.tiny, fontFamily: T.mono }}>
                          {`${replyMeta()!.files} file${replyMeta()!.files === 1 ? "" : "s"}`}
                        </Text>
                        <If when={replyMeta()!.added > 0}>
                          <Text style={{ color: T.success, fontSize: M.tiny, fontFamily: T.mono }}>
                            {`+${replyMeta()!.added}`}
                          </Text>
                        </If>
                        <If when={replyMeta()!.removed > 0}>
                          <Text style={{ color: T.danger, fontSize: M.tiny, fontFamily: T.mono }}>
                            {`-${replyMeta()!.removed}`}
                          </Text>
                        </If>
                      </View>
                    </If>
                    <If when={!!replyMeta()?.tokens}>
                      <If when={!!replyMeta()?.duration || (replyMeta()?.files ?? 0) > 0}>
                        <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>·</Text>
                      </If>
                      <Text style={{ color: T.subtle, fontSize: M.tiny, fontFamily: T.mono }}>
                        {replyMeta()?.tokens ?? ""}
                      </Text>
                    </If>
                    <If when={!!replyMeta()?.clock}>
                      <If when={!!replyMeta()?.duration || (replyMeta()?.files ?? 0) > 0 || !!replyMeta()?.tokens}>
                        <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>·</Text>
                      </If>
                      <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.mono }}>
                        {replyMeta()?.clock ?? ""}
                      </Text>
                    </If>
                  </View>
                  <ReplyCopyButton
                    text={() => (entry() as Extract<AgentEntry, { type: "agent" }>).text}
                    size={compact() ? 13 : 12}
                    compact={compact()}
                  />
                </View>
              </If>
            </View>
          </If>
        </View>
      </If>
      <If when={entry().type === "thought"}>
        <View>
          <Button
            onPress={() => toggle(`${key()}:thought`)}
            style={{ minHeight: 22, paddingHorizontal: 4, borderRadius: 5, flexDirection: "row", alignItems: "center", gap: 6, cursor: "pointer" }}
            hoverStyle={{ backgroundColor: T.hover }}
            focusVisibleStyle={focusRing}
            accessibilityLabel="The agent's reasoning"
            accessibilityHint="Shows or hides it"
          >
            <Icon name="intention-bulb" size={12} opacity={0.65} />
            <If when={!isOpen(`${key()}:thought`)}>
              <Text
                style={{
                  flex: 1,
                  minWidth: 0,
                  color: T.faint,
                  fontSize: M.tiny,
                  fontFamily: T.ui,
                  numberOfLines: 1,
                }}
              >
                {firstLine((entry() as Extract<AgentEntry, { type: "thought" }>).text)}
              </Text>
            </If>
          </Button>
          <If when={isOpen(`${key()}:thought`)}>
            <View
              onPress={collapseOnTap(() => toggle(`${key()}:thought`))}
              style={{
                paddingLeft: 8,
                paddingVertical: 2,
                borderLeftWidth: 2,
                borderLeftColor: T.borderStrong,
                borderRadius: 4,
                cursor: "pointer",
              }}
              hoverStyle={{ backgroundColor: T.hover }}
              accessibilityHint="Tap to collapse reasoning"
            >
              <Lines text={() => (entry() as Extract<AgentEntry, { type: "thought" }>).text} color={T.subtle} italic />
            </View>
          </If>
        </View>
      </If>
      <If when={entry().type === "tool"}>
        <ToolRow
          entry={() => entry() as Extract<AgentEntry, { type: "tool" }>}
          entryKey={`${key()}:tool`}
          task={props.task}
          index={() => props.index()}
          onCollapseGroup={props.onCollapseGroup}
        />
      </If>
      <If when={entry().type === "question"}>
        <QuestionCard task={props.task} entry={() => entry() as Extract<AgentEntry, { type: "question" }>} />
      </If>
      <If when={entry().type === "permission"}>
        <PermissionCard task={props.task} entry={() => entry() as Extract<AgentEntry, { type: "permission" }>} />
      </If>
      <If when={entry().type === "plan"}>
        <View
          style={{
            paddingHorizontal: 10,
            paddingVertical: 8,
            gap: 5,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: T.border,
            backgroundColor: T.elev,
          }}
        >
          <Text style={{ color: T.subtle, fontSize: fs(10), fontWeight: "700", fontFamily: T.ui }}>PLAN</Text>
          <Each of={(entry() as Extract<AgentEntry, { type: "plan" }>).items} key="index">
            {(item) => (
              <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
                <Text
                  style={{
                    width: 12,
                    color:
                      item().status === "completed" ? T.success : item().status === "in_progress" ? T.accent : T.faint,
                    fontSize: M.small,
                    lineHeight: fs(19),
                    fontFamily: T.mono,
                  }}
                >
                  {item().status === "completed" ? "✓" : item().status === "in_progress" ? "•" : "○"}
                </Text>
                <Text
                  style={{
                    flex: 1,
                    minWidth: 0,
                    color: item().status === "completed" ? T.subtle : T.fg,
                    fontSize: M.small,
                    lineHeight: fs(19),
                    fontFamily: T.ui,
                  }}
                >
                  {item().content}
                </Text>
              </View>
            )}
          </Each>
        </View>
      </If>
      <If when={entry().type === "subagent"}>
        <View
          style={{
            minHeight: 30,
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            paddingHorizontal: 8,
            paddingVertical: 4,
            borderRadius: 7,
            borderWidth: 1,
            borderColor: T.border,
            backgroundColor: T.elev,
          }}
        >
          <Text style={{ color: T.accent, fontSize: M.small, fontFamily: T.mono }}>◆</Text>
          <Text
            style={{ flexShrink: 1, minWidth: 0, color: T.fg, fontSize: M.small, fontWeight: "600", fontFamily: T.ui, numberOfLines: 1 }}
          >
            {(entry() as Extract<AgentEntry, { type: "subagent" }>).title ?? "Subagent"}
          </Text>
          <If when={!!(entry() as Extract<AgentEntry, { type: "subagent" }>).activity}>
            <Text
              style={{ flex: 1, minWidth: 0, color: T.faint, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}
            >
              {(entry() as Extract<AgentEntry, { type: "subagent" }>).activity ?? ""}
            </Text>
          </If>
          <View style={{ flex: 1 }} />
          <If when={(entry() as Extract<AgentEntry, { type: "subagent" }>).tools > 0}>
            <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.mono }}>
              {`${(entry() as Extract<AgentEntry, { type: "subagent" }>).tools} tool${(entry() as Extract<AgentEntry, { type: "subagent" }>).tools === 1 ? "" : "s"}`}
            </Text>
          </If>
          <View
            style={{
              height: 18,
              paddingHorizontal: 6,
              borderRadius: 5,
              backgroundColor: T.island,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text
              style={{
                color:
                  (entry() as Extract<AgentEntry, { type: "subagent" }>).status === "failed"
                    ? T.danger
                    : (entry() as Extract<AgentEntry, { type: "subagent" }>).status === "running"
                      ? T.accent
                      : (entry() as Extract<AgentEntry, { type: "subagent" }>).status === "needsInput"
                        ? T.warning
                        : (entry() as Extract<AgentEntry, { type: "subagent" }>).status === "done"
                          ? T.success
                          : T.faint,
                fontSize: fs(10),
                fontWeight: "600",
                fontFamily: T.ui,
              }}
            >
              {subagentStatusLabel((entry() as Extract<AgentEntry, { type: "subagent" }>).status)}
            </Text>
          </View>
        </View>
      </If>
      <If when={entry().type === "error"}>
        <View
          style={{
            paddingHorizontal: 8,
            paddingVertical: 6,
            borderRadius: 6,
            borderWidth: 1,
            borderColor: T.dangerBorder,
            backgroundColor: T.dangerSurface,
          }}
        >
          <Text style={{ color: T.danger, fontSize: M.small, lineHeight: fs(18), fontFamily: T.ui }}>
            {(entry() as Extract<AgentEntry, { type: "error" }>).message}
          </Text>
        </View>
      </If>
    </View>
    </View>
  );
}

function formatTokens(tokens: number): string {
  if (tokens >= 1_000_000) return `${Math.round(tokens / 100_000) / 10}M`;
  if (tokens >= 1000) return `${Math.round(tokens / 1000)}k`;
  return String(tokens);
}

function costLabel(cost: AgentCost): string {
  const amount = cost.amount.toFixed(cost.amount === 0 || cost.amount >= 0.01 ? 2 : 4);
  return cost.currency.toUpperCase() === "USD" ? `$${amount}` : `${amount} ${cost.currency}`;
}

function interruptionMessage(reason: string): string {
  switch (reason) {
    case "windowClose":
      return "The window was closed before the turn finished.";
    case "quit":
      return "Atoll quit before the turn finished.";
    case "restart":
      return "Atoll restarted before the turn finished.";
    case "backendUpgrade":
      return "The host server restarted before the turn finished.";
    case "backendStop":
      return "The host server stopped before the turn finished.";
    case "unexpectedExit":
      return "The agent process exited before the turn finished.";
    case "networkTimeout":
      return "The network did not come back before the retry window ended.";
    case "cursorCapacity":
      return "Cursor was at capacity when the turn ran.";
    default:
      return "The turn was interrupted.";
  }
}

function durationLeft(ms: number): string {
  const left = Math.max(0, ms);
  if (left < 60_000) return `${Math.max(1, Math.ceil(left / 1000))}s`;
  if (left < 3_600_000) return `${Math.ceil(left / 60_000)}m`;
  const hours = Math.floor(left / 3_600_000);
  const mins = Math.round((left % 3_600_000) / 60_000);
  return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
}

/** The session's live state above the conversation: a retry in progress, an
 *  interrupted turn to resume, or a usage limit with its reset time. */
function TaskNotice(props: { task: () => AgentTask | undefined; taskId: () => string; mobile?: boolean }) {
  const task = () => props.task();
  const now = signal(Date.now());
  effect(() => {
    const current = task();
    const retry = current?.retry;
    const resets = current?.status === "limited" ? current.resetsMs : null;
    if (!retry && resets == null) return;
    now.set(Date.now());
    const timer = setInterval(() => now.set(Date.now()), 1000);
    return () => clearInterval(timer);
  });
  const retry = () => task()?.retry ?? null;
  const interrupted = () => task()?.interrupted ?? null;
  const limited = () => task()?.status === "limited";
  const retryLine = () => {
    const r = retry();
    if (!r) return "";
    const attempts = r.maxRetries ? `${r.attempt}/${r.maxRetries}` : `${r.attempt}`;
    const wait = durationLeft(r.retryAtMs - now());
    return `${r.deadlineMs != null ? "Waiting for network" : "Retrying"} · attempt ${attempts} · next try in ${wait}`;
  };
  const tone = () => (limited() ? T.danger : T.warning);
  return (
    <If when={!!retry() || !!interrupted() || limited()}>
      <View style={{ flexShrink: 0, width: "100%", alignItems: "center", paddingHorizontal: conversationPadX(props.mobile), paddingTop: 10 }}>
      <View
        style={{
          width: "100%",
          maxWidth: CONVERSATION_MAX_WIDTH,
          paddingHorizontal: 12,
          paddingVertical: 9,
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: T.borderStrong,
          backgroundColor: T.elev,
        }}
      >
        <View style={{ width: 3, alignSelf: "stretch", borderRadius: 2, backgroundColor: tone() }} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <If when={!!retry()}>
            <Text style={{ color: T.warning, fontSize: M.tiny, fontWeight: "600", fontFamily: T.ui }}>
              {retryLine()}
            </Text>
            <If when={!!retry()?.error}>
              <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 2 }}>
                {retry()?.error ?? ""}
              </Text>
            </If>
          </If>
          <If when={!!interrupted()}>
            <Text style={{ color: T.warning, fontSize: M.tiny, fontWeight: "600", fontFamily: T.ui }}>
              Turn interrupted
            </Text>
            <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.ui }}>
              {`${interruptionMessage(interrupted()?.reason ?? "")}${
                interrupted()?.wasWaitingForInput ? " It was waiting for your answer." : ""
              }`}
            </Text>
          </If>
          <If when={limited()}>
            <Text style={{ color: T.danger, fontSize: M.tiny, fontWeight: "600", fontFamily: T.ui }}>
              Usage limit reached
            </Text>
            <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.ui }}>
              {task()?.resetsMs != null
                ? `Resets at ${formatDateTime(task()?.resetsMs ?? null)} · in ${durationLeft((task()?.resetsMs ?? 0) - now())}`
                : "The account's usage limit was reached; try again later or switch model."}
            </Text>
          </If>
        </View>
        <If when={!!retry() || !!interrupted()}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <If when={!!retry() && retry()?.deadlineMs != null}>
              <IconButton
                icon="refresh"
                label="Retry now"
                size={13}
                style={{ width: 26, height: 26, borderRadius: 6, borderWidth: 1, borderColor: T.border, backgroundColor: T.island }}
                onPress={() => void resumeAgentTask(props.taskId())}
              />
            </If>
            <If when={!!interrupted()}>
              <IconButton
                icon="refresh"
                label="Resume the turn"
                size={13}
                style={{ width: 26, height: 26, borderRadius: 6, borderWidth: 1, borderColor: T.border, backgroundColor: T.island }}
                onPress={() => void resumeAgentTask(props.taskId())}
              />
              <IconButton
                icon="close"
                label="Dismiss interruption"
                size={13}
                style={{ width: 26, height: 26, borderRadius: 6, borderWidth: 1, borderColor: T.border, backgroundColor: T.island }}
                onPress={() => void dismissAgentInterrupted(props.taskId())}
              />
            </If>
          </View>
        </If>
      </View>
      </View>
    </If>
  );
}

/** Whether the composer already renders a model selector for this session. */
function hasComposerModel(task: AgentTask | undefined): boolean {
  return sessionConfigs(task).some((option) => option.category === "model" && option.values.length > 0);
}

/** Whether the session's status needs a visible label in the header.
 *  Idle Ready needs none, and states already shown in TaskNotice (interrupted,
 *  retrying, usage-limited) do not repeat themselves above the banner. */
function activeHeaderStatus(task: AgentTask | undefined): string {
  if (!task) return "";
  if (task.status === "ready" && !isAgentInterrupted(task)) return "";
  if (task.interrupted || task.retry || task.status === "limited") return "";
  return agentGroupLabel(task);
}

/** Concise, non-redundant subtitle for the mobile conversation top bar. */
export function agentHeaderSubtitle(task: AgentTask | undefined): string {
  if (!task) return "";
  const status = activeHeaderStatus(task);
  const provider = agentProviderName(task.provider);
  const model = !hasComposerModel(task) ? agentModel(task) ?? "" : "";
  return [status, provider, model].filter(Boolean).join(" · ");
}

/** Compact live metrics (streaming speed and non-zero context usage). */
export function AgentHeaderMetrics(props: { task: () => AgentTask | undefined; compact?: boolean }) {
  const task = () => props.task();
  const narrow = () => props.compact || windowSize().width < 560;
  const usage = () => {
    const u = task()?.usage;
    if (!u || !u.size) return null;
    if (u.used <= 0 && !u.cost) return null;
    return u;
  };
  const pct = () => {
    const u = usage();
    if (!u || !u.size) return 0;
    return Math.max(0, Math.min(100, Math.round((u.used / u.size) * 100)));
  };
  const usageColor = () => (pct() >= 95 ? T.danger : pct() >= 80 ? T.warning : T.accent);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 0 }}>
      <TokenSpeedChip task={task} />
      <If when={!!usage()}>
        <View
          accessibilityLabel={`Context: ${formatTokens(usage()!.used)} of ${formatTokens(usage()!.size)} tokens`}
          style={{
            flexShrink: 0,
            height: 22,
            paddingHorizontal: 7,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            borderRadius: 6,
            borderWidth: 1,
            borderColor: T.border,
            backgroundColor: T.elev,
          }}
        >
          <If when={!narrow()}>
            <View style={{ width: 44, height: 4, borderRadius: 2, backgroundColor: T.border, overflow: "hidden" }}>
              <View style={{ width: `${pct()}%`, height: 4, borderRadius: 2, backgroundColor: usageColor() }} />
            </View>
          </If>
          <Text style={{ color: T.subtle, fontSize: M.tiny, fontFamily: T.mono }}>
            {`${formatTokens(usage()!.used)}/${formatTokens(usage()!.size)}`}
          </Text>
          <If when={!!usage()!.cost}>
            <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.mono }}>
              {costLabel(usage()!.cost!)}
            </Text>
          </If>
        </View>
      </If>
    </View>
  );
}

/** The model's live output speed for this session, hidden while nothing streams. */
function TokenSpeedChip(props: { task: () => AgentTask | undefined }) {
  const speed = () => agentTokenSpeeds()[props.task()?.id ?? ""] ?? 0;
  return (
    <If when={speed() > 0}>
      <View
        accessibilityLabel={`Token output speed: ${speed()} tokens per second`}
        style={{
          flexShrink: 0,
          height: 22,
          paddingHorizontal: 7,
          flexDirection: "row",
          alignItems: "center",
          gap: 5,
          borderRadius: 6,
          borderWidth: 1,
          borderColor: T.border,
          backgroundColor: T.elev,
        }}
      >
        <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: T.accent }} />
        <Text style={{ color: T.subtle, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 1 }}>
          {`${speed()} tok/s`}
        </Text>
      </View>
    </If>
  );
}

/** Above the conversation (desktop): non-redundant session context and live metrics. */
function TaskHeader(props: { task: () => AgentTask | undefined }) {
  const task = () => props.task();
  const narrow = () => windowSize().width < 560;
  const statusLabel = () => activeHeaderStatus(task());
  const fallbackModel = () => (task() && !hasComposerModel(task()) ? agentModel(task()!) ?? "" : "");
  return (
    <View
      style={{
        height: 36,
        flexShrink: 0,
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        paddingHorizontal: 12,
        borderBottomWidth: 1,
        borderBottomColor: T.border,
        backgroundColor: T.island,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 7, flexShrink: 1, minWidth: 0 }}>
        <View
          style={{
            width: 7,
            height: 7,
            borderRadius: 4,
            backgroundColor: task() ? agentStatusColor(task()!) : T.faint,
            opacity: statusLabel() ? 1 : 0.72,
            flexShrink: 0,
          }}
        />
        <If when={!!statusLabel()}>
          <Text
            style={{
              flexShrink: 0,
              color: T.fgStrong,
              fontSize: M.small,
              fontWeight: "600",
              fontFamily: T.ui,
              numberOfLines: 1,
            }}
          >
            {statusLabel()}
          </Text>
        </If>
        <If when={!!task()}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1, minWidth: 0 }}>
            <If when={!!statusLabel()}>
              <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>·</Text>
            </If>
            <Text style={{ flexShrink: 0, color: T.muted, fontSize: M.small, fontFamily: T.ui, numberOfLines: 1 }}>
              {agentProviderName(task()!.provider)}
            </Text>
            <If when={!!fallbackModel()}>
              <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>·</Text>
              <Text style={{ flexShrink: 1, minWidth: 0, color: T.subtle, fontSize: M.small, fontFamily: T.ui, numberOfLines: 1 }}>
                {fallbackModel()}
              </Text>
            </If>
            <If when={!!task()!.branch && !narrow()}>
              <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>·</Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 1, minWidth: 0 }}>
                <Icon name="branch" size={11} opacity={0.65} />
                <Text style={{ flexShrink: 1, minWidth: 0, color: T.subtle, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 1 }}>
                  {task()!.branch ?? ""}
                </Text>
              </View>
            </If>
          </View>
        </If>
      </View>
      <View style={{ flex: 1, minWidth: 4 }} />
      <AgentHeaderMetrics task={task} />
    </View>
  );
}

/** ACP agents sometimes publish the same choices as both `mode` and
 *  `thought_level` (pi reports "Thinking: off" twice). Keep one of them; a
 *  mode with different choices remains a separate control. */
function sessionConfigs(task: AgentTask | undefined): AgentTask["config"] {
  const config = task?.config ?? [];
  const thought = config.find((option) => option.category === "thought_level");
  if (!thought) return config;
  return config.filter((option) => {
    if (option.category !== "mode" || option.values.length !== thought.values.length) return true;
    return !option.values.every((value, index) => {
      const other = thought.values[index];
      return other && value.value === other.value && value.name === other.name;
    });
  });
}

function configIcon(option: AgentTask["config"][number]): string {
  if (option.category === "model") return "tw-agents";
  if (option.category === "thought_level") return "intention-bulb";
  return "settings";
}

function configValueDetail(value: AgentConfigValue): string {
  return [value.costCategory, value.usageMultiplier, value.description].filter(Boolean).join(" · ");
}

function ConfigChip(props: { task: string; option: () => AgentTask["config"][number] }) {
  const option = () => props.option();
  const current = () => option().values.find((value) => value.value === option().current)?.name ?? option().current ?? option().name;
  const shown = () => {
    const value = current();
    const prefix = `${option().name}: `;
    return value.startsWith(prefix) ? value.slice(prefix.length) : value;
  };
  return (
    <Menu
      offset={4}
      placement="top"
      align="start"
      popupStyle={{ minWidth: 220, padding: 4, borderRadius: M.islandRadius, borderWidth: 1, borderColor: T.borderStrong, backgroundColor: T.popup, boxShadow: T.shadowMenu }}
      trigger={
        <Button
          style={{
            height: 26,
            paddingHorizontal: 8,
            borderRadius: 6,
            backgroundColor: "transparent",
            flexDirection: "row",
            alignItems: "center",
            gap: 5,
            cursor: "pointer",
          }}
          hoverStyle={{ backgroundColor: T.hover }}
          focusVisibleStyle={focusRing}
          accessibilityLabel={`${option().name}: ${shown()}`}
        >
          <Icon name={configIcon(option())} size={12} opacity={0.75} />
          <Text style={{ maxWidth: 160, color: T.muted, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>{shown()}</Text>
          <Icon name="chevron-down" size={10} opacity={0.5} />
        </Button>
      }
    >
      <Each of={option().values} key={(value) => value.value}>
        {(value) => {
          const detail = () => configValueDetail(value());
          return (
            <MenuItem
              onSelect={() => void setAgentConfig(props.task, option().id, value().value)}
              checked={value().value === option().current}
              style={{ paddingHorizontal: 8, paddingVertical: 5, borderRadius: M.controlRadius, cursor: "pointer" }}
              hoverStyle={{ backgroundColor: T.hover }}
              focusStyle={{ backgroundColor: T.hover }}
            >
              <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                <Text style={{ color: T.fg, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>{value().name}</Text>
                <If when={!!detail()}>
                  <Text style={{ color: T.faint, fontSize: fs(10), fontFamily: T.ui, numberOfLines: 1 }}>{detail()}</Text>
                </If>
              </View>
              <If when={value().value === option().current}>
                <Text style={{ color: T.accent, fontSize: M.tiny, fontFamily: T.ui }}>✓</Text>
              </If>
            </MenuItem>
          );
        }}
      </Each>
      <If when={!!option().defaultValue && option().current !== option().defaultValue}>
        <MenuItem
          onSelect={() => void setAgentConfig(props.task, option().id, option().defaultValue ?? "")}
          style={{ height: 28, paddingHorizontal: 8, borderRadius: M.controlRadius, cursor: "pointer" }}
          hoverStyle={{ backgroundColor: T.hover }}
          focusStyle={{ backgroundColor: T.hover }}
        >
          <Text style={{ flex: 1, color: T.subtle, fontSize: M.tiny, fontFamily: T.ui }}>Reset to default</Text>
        </MenuItem>
      </If>
    </Menu>
  );
}

/** The message being typed for this session, Send, and Stop while it works. */
function Composer(props: { task: () => AgentTask | undefined; onSent: () => void; mobile?: boolean }) {
  const id = () => props.task()?.id ?? "";
  const draft = () => agentDrafts()[id()] ?? "";
  const attachments = () => agentAttachments()[id()] ?? [];
  const busy = () => (props.task() ? isAgentBusy(props.task()!) : false);
  const sending = () => !!agentSending()[id()];
  const canSend = () => !!id() && (!!draft().trim() || attachments().length > 0) && !sending();
  const send = (now = false) => {
    if (!canSend()) return;
    void sendAgentPrompt(id(), draft(), attachments(), now);
    props.onSent();
  };
  const attachContext = () => {
    const task = id();
    if (!task || sending()) return;
    void openPathPicker({
      title: "Attach context",
      mode: "both",
      multiple: true,
      initial: project()?.root,
      source: "agent",
    }).then((paths) => {
      if (paths?.length) addAgentAttachments(task, paths);
    });
  };
  const commands = () => props.task()?.commands ?? [];
  const slashQuery = () => {
    const text = draft();
    if (!text.startsWith("/") || text.includes("\n") || text.includes(" ")) return null;
    return text.slice(1).toLowerCase();
  };
  const slashItems = () => {
    const query = slashQuery();
    if (query === null) return [];
    return commands().filter((command) => command.name.toLowerCase().includes(query)).slice(0, 7);
  };
  /** Choices (ACP `input.choices`) of the command being given its argument. */
  const slashChoices = () => {
    const text = draft();
    if (!text.startsWith("/") || text.includes("\n")) return null;
    const space = text.indexOf(" ");
    if (space < 0) return null;
    const command = commands().find((item) => item.name === text.slice(1, space));
    if (!command || !command.choices?.length) return null;
    const query = text.slice(space + 1).toLowerCase();
    if (query.includes(" ")) return null;
    const matches = command.choices.filter((choice) => choice.name.toLowerCase().startsWith(query)).slice(0, 7);
    return matches.length ? { command, matches } : null;
  };
  const onChange = (value: string) => {
    const task = id();
    if (!task) return;
    // @ at a word boundary opens the shared file/folder picker.
    if (value.endsWith("@") && (value.length === 1 || /\s@$/.test(value))) {
      setAgentDraft(task, value.slice(0, -1));
      attachContext();
      return;
    }
    setAgentDraft(task, value);
  };
  return (
    <View
      style={{
        flexShrink: 0,
        alignItems: "center",
        paddingHorizontal: conversationPadX(props.mobile),
        paddingVertical: 10,
        gap: 6,
        borderTopWidth: 1,
        borderTopColor: T.border,
      }}
    >
      <View style={{ width: "100%", maxWidth: CONVERSATION_MAX_WIDTH, gap: 6 }}>
      <If when={slashItems().length > 0}>
        <View
          style={{
            width: "100%",
            maxWidth: "100%",
            padding: 4,
            gap: 2,
            borderRadius: M.controlRadius,
            borderWidth: 1,
            borderColor: T.borderStrong,
            backgroundColor: T.popup,
            boxShadow: T.shadowMenu,
            overflow: "hidden",
          }}
        >
          <Each of={slashItems()} key={(command) => command.name}>
            {(command) => (
              <Button
                onPress={() => setAgentDraft(id(), `/${command().name} `)}
                style={{
                  minHeight: 30,
                  paddingHorizontal: 7,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 7,
                  borderRadius: M.controlRadius,
                  cursor: "pointer",
                }}
                hoverStyle={{ backgroundColor: T.hover }}
                focusVisibleStyle={focusRing}
                accessibilityLabel={`Use ${command().name}`}
              >
                <Icon name={command().source === "command" ? "tw-terminal" : "intention-bulb"} size={13} opacity={0.75} />
                <Text style={{ flex: 1, minWidth: 0, color: T.fg, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 1 }}>
                  {`/${command().name}${command().hint ? ` ${command().hint}` : ""}`}
                </Text>
                <Text
                  style={{
                    flexShrink: 1,
                    maxWidth: 160,
                    color: T.faint,
                    fontSize: M.tiny,
                    fontFamily: T.ui,
                    numberOfLines: 1,
                  }}
                >
                  {command().description}
                </Text>
              </Button>
            )}
          </Each>
        </View>
      </If>
      <If when={!!slashChoices()}>
        <View
          style={{
            width: "100%",
            maxWidth: "100%",
            padding: 4,
            gap: 2,
            borderRadius: M.controlRadius,
            borderWidth: 1,
            borderColor: T.borderStrong,
            backgroundColor: T.popup,
            boxShadow: T.shadowMenu,
            overflow: "hidden",
          }}
        >
          <Each of={slashChoices()?.matches ?? []} key={(choice) => choice.name}>
            {(choice) => (
              <Button
                onPress={() => {
                  const active = slashChoices();
                  if (active) setAgentDraft(id(), `/${active.command.name} ${choice().name} `);
                }}
                style={{
                  minHeight: 30,
                  paddingHorizontal: 7,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 7,
                  borderRadius: M.controlRadius,
                  cursor: "pointer",
                }}
                hoverStyle={{ backgroundColor: T.hover }}
                focusVisibleStyle={focusRing}
                accessibilityLabel={`Use ${choice().name}`}
              >
                <Icon name="chevron-right" size={12} opacity={0.6} />
                <Text style={{ color: T.fg, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 1 }}>
                  {choice().name}
                </Text>
                <Text
                  style={{
                    flex: 1,
                    minWidth: 0,
                    color: T.faint,
                    fontSize: M.tiny,
                    fontFamily: T.ui,
                    numberOfLines: 1,
                  }}
                >
                  {choice().description}
                </Text>
              </Button>
            )}
          </Each>
        </View>
      </If>
      <If when={(props.task()?.queue?.length ?? 0) > 0}>
        <View style={{ gap: 4 }}>
          <Text style={{ color: T.muted, fontSize: M.tiny, fontWeight: "500", fontFamily: T.ui }}>
            {`Queued · ${props.task()!.queue!.length}`}
          </Text>
          <Each of={props.task()!.queue!} key={(queued) => queued.id}>
            {(queued) => (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 6,
                  paddingHorizontal: 8,
                  paddingVertical: 5,
                  borderRadius: M.controlRadius,
                  borderWidth: 1,
                  borderColor: T.border,
                  backgroundColor: T.elev,
                }}
              >
                <Button
                  onPress={() => void withdrawAgentPrompt(id(), queued().id)}
                  accessibilityLabel="Edit queued prompt"
                  style={{
                    flex: 1,
                    minWidth: 0,
                    height: 22,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 4,
                    paddingHorizontal: 2,
                    borderRadius: 4,
                    cursor: "pointer",
                  }}
                  hoverStyle={{ backgroundColor: T.hover }}
                  focusVisibleStyle={focusRing}
                >
                  <Icon name="editor" size={11} opacity={0.6} />
                  <Text style={{ flex: 1, minWidth: 0, color: T.muted, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
                    {queued().prompt.text || "Attached context"}
                  </Text>
                </Button>
                <IconButton
                  icon="close"
                  label="Remove queued prompt"
                  size={11}
                  style={{ width: 22, height: 22, borderRadius: 4, cursor: "pointer" }}
                  onPress={() => void unqueueAgentPrompt(id(), queued().id)}
                />
              </View>
            )}
          </Each>
        </View>
      </If>
      <If when={attachments().length > 0}>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
          <Each of={attachments()} key={(path) => path}>
            {(path) => (
              <View
                style={{
                  maxWidth: 300,
                  height: 22,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 4,
                  paddingLeft: 8,
                  paddingRight: 2,
                  borderRadius: 11,
                  borderWidth: 1,
                  borderColor: T.borderStrong,
                  backgroundColor: T.elev,
                }}
              >
                <Text
                  style={{
                    flex: 1,
                    minWidth: 0,
                    color: T.muted,
                    fontSize: M.tiny,
                    fontFamily: T.mono,
                    numberOfLines: 1,
                  }}
                  accessibilityLabel={path()}
                >
                  {relativePath(path())}
                </Text>
                <Button
                  onPress={() => removeAgentAttachment(id(), path())}
                  style={{ width: 22, height: 22, borderRadius: 11, alignItems: "center", cursor: "pointer" }}
                  hoverStyle={{ backgroundColor: T.hover }}
                  focusVisibleStyle={focusRing}
                  accessibilityLabel={`Remove ${relativePath(path())}`}
                >
                  <Text style={{ color: T.faint, fontSize: 13, fontFamily: T.ui }}>×</Text>
                </Button>
              </View>
            )}
          </Each>
        </View>
      </If>
      <View
        style={{
          borderWidth: 1,
          borderColor: T.borderStrong,
          borderRadius: 16,
          backgroundColor: T.elev,
          boxShadow: T.shadowPopup,
          overflow: "hidden",
        }}
      >
        <Input autoCorrect={false}
          multiline
          submitBehavior="submit"
          value={draft()}
          onChange={({ value }) => onChange(value)}
          onSubmit={() => send(false)}
          accessibilityLabel={busy() ? "Queue a follow-up message" : "Message the agent"}
          placeholder={busy() ? "Queue a follow-up… · @ context · / skills" : "Message the agent · @ context · / skills"}
          autoComplete="off"
          style={{
            minHeight: 52,
            maxHeight: 220,
            paddingHorizontal: 12,
            paddingVertical: 10,
            borderWidth: 0,
            backgroundColor: "transparent",
            color: T.fgStrong,
            fontSize: M.ui,
            lineHeight: fs(19),
            fontFamily: T.ui,
            placeholderColor: T.subtle,
          }}
        />
        <View
          style={{
            minHeight: 38,
            paddingHorizontal: 8,
            paddingVertical: 4,
            flexDirection: "row",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 4,
            borderTopWidth: 1,
            borderTopColor: T.border,
          }}
        >
          <IconButton
            icon="add"
            label="Attach context (@)"
            size={14}
            disabled={sending()}
            style={{ width: 26, height: 26, borderRadius: 6 }}
            onPress={attachContext}
          />
          <Each of={sessionConfigs(props.task()).filter((option) => option.values.length > 0)} key={(option) => option.id}>
            {(option) => <ConfigChip task={id()} option={option} />}
          </Each>
          <View style={{ flex: 1, minWidth: 8 }} />
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 0 }}>
            <If when={busy()}>
              <IconButton
                icon="stop"
                label="Stop the agent"
                size={14}
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: T.borderStrong,
                  backgroundColor: T.island,
                  cursor: "pointer",
                }}
                onPress={() => void stopAgentTask(id())}
              />
            </If>
            <If when={busy()}>
              <IconButton
                icon="steer"
                label="Steer the running turn"
                size={15}
                disabled={!canSend()}
                style={{ width: 30, height: 30, borderRadius: 8, backgroundColor: T.accent, cursor: "pointer" }}
                onAccent
                onPress={() => send(true)}
              />
              <IconButton
                icon="queue"
                label="Queue follow-up"
                size={15}
                disabled={!canSend()}
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: T.borderStrong,
                  backgroundColor: T.island,
                  cursor: "pointer",
                }}
                onPress={() => send(false)}
              />
            </If>
            <If when={!busy()}>
              <IconButton
                icon="send"
                label="Send the message"
                size={15}
                disabled={!canSend()}
                style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: T.accent, cursor: "pointer" }}
                onAccent
                onPress={() => send(false)}
              />
            </If>
          </View>
        </View>
      </View>
      </View>
      <PathPickerHost />
    </View>
  );
}

export function AgentConversation(props: { task: () => string; mobile?: boolean }) {
  const task = () => agentTasks()[props.task()];
  const entries = () => agentEntries()[props.task()] ?? [];
  // Long sessions open with their latest rows; earlier ones stay unloaded until "Show earlier".
  // Paging counts displayed rows, so a run of thought/tool entries is one row, not many.
  const shown = signal(INITIAL_ROWS);
  let shownTask = "";
  effect(() => {
    const id = props.task();
    if (id !== shownTask) {
      shownTask = id;
      shown.set(INITIAL_ROWS);
    }
  });
  const rows = () => {
    const all = conversationRows(entries());
    const start = Math.max(0, all.length - shown());
    const list = all.slice(start);
    if (start > 0) list.unshift({ kind: "earlier", remaining: start });
    return list;
  };
  const state = () => agentEntryState()[props.task()];
  // A long reply can run past the viewport while the user reads further up: the
  // list then offers a way back instead of pulling the view around.
  const atEnd = signal(true);
  let list: ListRef | null = null;
  // A session open in the editor is read: clear its unread mark (the host keeps
  // it for the other windows until it is told).
  effect(() => {
    const id = props.task();
    if (!id) return;
    if (agentEntries()[id] === undefined && agentEntryState()[id] === undefined) void loadAgentEntries(id);
    if (agentUnread()[id]) void markAgentRead(id);
  });
  const working = () => !!task() && isAgentBusy(task()!);
  return (
    <View style={{ flex: 1, minHeight: 0, flexDirection: "column", backgroundColor: T.island }}>
      <If when={!props.mobile}>
        <TaskHeader task={task} />
      </If>
      <TaskNotice task={task} taskId={() => props.task()} mobile={props.mobile} />
      <View style={{ flex: 1, minHeight: 0 }}>
        <List
          each={rows()}
          keyExtractor={(row) => (row.kind === "earlier" ? "earlier" : row.kind === "run" ? `run:${row.start}` : `entry:${row.index}`)}
          estimatedItemSize={72}
          initialScrollAtEnd
          alignment="bottom"
          scrollbar={!props.mobile}
          maintainVisibleContentPosition={{ autoscrollToBottomThreshold: 96 }}
          contentStyle={{ paddingHorizontal: conversationPadX(props.mobile), paddingVertical: 12, gap: 8 }}
          style={{ flex: 1, minHeight: 0 }}
          ref={(ref) => {
            list = ref;
          }}
          onScroll={(event) => {
            const distance = event.contentSize.height - (event.offset.y + event.size.height);
            atEnd.set(distance < 48);
          }}
          loadMoreAtStartThreshold={1}
          onLoadMoreAtStart={() => shown.set(shown() + INITIAL_ROWS)}
          footer={
            <If when={working()}>
              <View style={{ width: "100%", paddingTop: 2, paddingBottom: 4, flexDirection: "row", justifyContent: "center" }}>
                <View
                  style={{
                    height: 26,
                    paddingHorizontal: 10,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    borderRadius: 13,
                    borderWidth: 1,
                    borderColor: T.border,
                    backgroundColor: T.elev,
                  }}
                >
                  <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: T.accent }} />
                  <Text style={{ color: T.subtle, fontSize: M.tiny, fontFamily: T.ui }}>Working…</Text>
                </View>
              </View>
            </If>
          }
          empty={<ConversationEmpty task={task} state={state} onRetry={() => void loadAgentEntries(props.task())} />}
        >
          {(row) => (
            <If
              when={row().kind === "earlier"}
              else={
                <If
                  when={row().kind === "run"}
                  else={
                    <EntryRow
                      task={props.task()}
                      entry={() => (row() as Extract<ConversationRow, { kind: "entry" }>).entry}
                      index={() => (row() as Extract<ConversationRow, { kind: "entry" }>).index}
                    />
                  }
                >
                  <RunGroup
                    task={props.task()}
                    run={() => row() as Extract<ConversationRow, { kind: "run" }>}
                    entries={() => {
                      const run = row() as Extract<ConversationRow, { kind: "run" }>;
                      return entries().slice(run.start, run.start + run.count);
                    }}
                  />
                </If>
              }
            >
              <EarlierRow
                remaining={() => (row() as Extract<ConversationRow, { kind: "earlier" }>).remaining}
                onLoad={() => shown.set(shown() + INITIAL_ROWS)}
              />
            </If>
          )}
        </List>
        <If when={!atEnd()}>
          <View style={{ position: "absolute", right: 16, bottom: 12 }}>
            <Button
              onPress={() => list?.scrollToEnd({ animated: true })}
              style={{
                height: 28,
                paddingHorizontal: 10,
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: T.borderStrong,
                backgroundColor: T.popup,
                cursor: "pointer",
                boxShadow: T.shadowPopup,
              }}
              hoverStyle={{ backgroundColor: T.hover }}
              focusVisibleStyle={focusRing}
              accessibilityLabel="Jump to the latest message"
            >
              <Icon name="chevron-down" size={11} opacity={0.7} />
              <Text style={{ color: T.fg, fontSize: M.tiny, fontWeight: "600", fontFamily: T.ui }}>
                Jump to latest
              </Text>
            </Button>
          </View>
        </If>
      </View>
      <Composer task={task} mobile={props.mobile} onSent={() => list?.scrollToEnd({ animated: true })} />
    </View>
  );
}

/** What the conversation shows before it has messages: loading, a failure, or
 *  an empty session. */
function ConversationEmpty(props: {
  task: () => AgentTask | undefined;
  state: () => "loading" | "ready" | "failed" | undefined;
  onRetry: () => void;
}) {
  return (
    <View
      style={{
        width: "100%",
        maxWidth: 460,
        paddingVertical: 40,
        paddingHorizontal: 16,
        alignItems: "center",
        gap: 10,
      }}
    >
      <View
        style={{
          width: 46,
          height: 46,
          borderRadius: 23,
          backgroundColor: T.elev,
          borderWidth: 1,
          borderColor: T.border,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon name="tw-agents" size={20} opacity={0.65} />
      </View>
      <If when={!props.task()}>
        <Text style={{ color: T.fgStrong, fontSize: M.small, fontWeight: "600", fontFamily: T.ui, textAlign: "center" }}>
          Session unavailable
        </Text>
        <Text style={{ color: T.muted, fontSize: M.small, lineHeight: fs(18), fontFamily: T.ui, textAlign: "center" }}>
          This session is not in the project's list any more.
        </Text>
      </If>
      <If when={!!props.task() && props.state() === "failed"}>
        <Text style={{ color: T.danger, fontSize: M.small, fontWeight: "600", fontFamily: T.ui, textAlign: "center" }}>
          Cannot load this conversation
        </Text>
        <Choice label="Retry" onPress={props.onRetry} />
      </If>
      <If when={!!props.task() && props.state() !== "failed"}>
        <Text style={{ color: T.fgStrong, fontSize: M.small, fontWeight: "600", fontFamily: T.ui, textAlign: "center" }}>
          {props.state() === "ready" ? "No messages yet" : "Loading conversation…"}
        </Text>
        <If when={props.state() === "ready"}>
          <Text style={{ color: T.muted, fontSize: M.small, lineHeight: fs(18), fontFamily: T.ui, textAlign: "center" }}>
            Say what you want done in the box below.
          </Text>
        </If>
      </If>
    </View>
  );
}

/** The agents the New Task page offers: pi, plus the three CLIs most projects
 *  already have. Other installed agents join them; the rest are installed from
 *  Settings › Agents, so this page stays four rows long. */
const FEATURED_AGENT_IDS = [PI_AGENT_ID, "claude", "codex", "antigravity"];
/** Featured agents installed from the ACP Registry instead of an npm CLI. */
const REGISTRY_INSTALLABLE_IDS = [PI_AGENT_ID, "antigravity"];

type AgentChoice = {
  id: string;
  name: string;
  installed: boolean;
  installable: boolean;
  installCommand: string | null;
};

function agentChoices(): AgentChoice[] {
  const providers = agentProviders();
  const byId = new Map(providers.map((provider) => [provider.id, provider]));
  const rows: AgentChoice[] = [];
  for (const id of FEATURED_AGENT_IDS) {
    const provider = byId.get(id);
    if (provider) {
      const installable = !provider.installed && (!!provider.cliInstallCommand || REGISTRY_INSTALLABLE_IDS.includes(id));
      rows.push({
        id,
        name: provider.name,
        installed: provider.installed,
        installable,
        installCommand: provider.cliInstallCommand ?? null,
      });
    } else if (id === PI_AGENT_ID) {
      rows.push({ id, name: "pi", installed: false, installable: true, installCommand: null });
    }
  }
  for (const provider of providers) {
    if (!FEATURED_AGENT_IDS.includes(provider.id) && provider.installed) {
      rows.push({ id: provider.id, name: provider.name, installed: true, installable: false, installCommand: null });
    }
  }
  return rows;
}

function AgentRow(props: { choice: () => AgentChoice; compact?: boolean }) {
  const choice = () => props.choice();
  const selected = () => agentHomeProvider() === choice().id;
  const installing = () => agentInstalling()?.id === choice().id;
  const install = () => {
    if (choice().installCommand) void installCliAgent(choice().id, choice().installCommand!);
    else void installAgent(choice().id);
  };
  const pick = () => {
    if (choice().installed) agentHomeProvider.set(choice().id);
    else if (choice().installable) install();
  };
  const enabled = () => choice().installed || choice().installable;
  return (
    <View style={{ width: props.compact ? "100%" : "48.8%", gap: 3 }}>
      <Button
        onPress={pick}
        disabled={!enabled() || installing()}
        style={{
          height: props.compact ? 46 : 40,
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          paddingHorizontal: props.compact ? 14 : 12,
          borderRadius: props.compact ? 10 : M.widgetRadius,
          borderWidth: 1,
          borderColor: selected() ? T.accent : T.border,
          backgroundColor: selected() ? T.userBubbleBg : T.elev,
          cursor: enabled() ? "pointer" : "default",
        }}
        hoverStyle={{ backgroundColor: selected() ? T.userBubbleBg : T.hover, borderColor: selected() ? T.accent : T.borderStrong }}
        disabledStyle={choice().installed || choice().installable ? disabled : undefined}
        focusVisibleStyle={focusRing}
        accessibilityLabel={
          choice().installed
            ? `Start with ${choice().name}`
            : choice().installable
              ? `Install ${choice().name}`
              : `${choice().name} is not installed`
        }
      >
        <View
          style={{
            width: 7,
            height: 7,
            borderRadius: 4,
            flexShrink: 0,
            backgroundColor: selected() ? T.accent : choice().installed ? T.success : T.faint,
            opacity: choice().installed ? 1 : 0.45,
          }}
        />
        <Text
          style={{
            flex: 1,
            minWidth: 0,
            color: selected() ? T.fgStrong : choice().installed ? T.fg : T.subtle,
            fontSize: M.ui,
            fontWeight: selected() ? "600" : "500",
            fontFamily: T.ui,
            numberOfLines: 1,
          }}
        >
          {choice().name}
        </Text>
        <If when={selected()}>
          <Icon name="check" size={13} />
        </If>
        <If when={!choice().installed}>
          <Text
            style={{
              color: choice().installable ? T.link : T.faint,
              fontSize: M.tiny,
              fontWeight: choice().installable ? "600" : "400",
              fontFamily: T.ui,
            }}
          >
            {installing() ? "Installing…" : choice().installable ? "Install" : "Not installed"}
          </Text>
        </If>
      </Button>
      <If when={installing()}>
        <Text style={{ paddingLeft: 2, color: T.faint, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 2 }}>
          {agentInstalling()?.text ?? ""}
        </Text>
      </If>
    </View>
  );
}

function IsolationChoice(props: { value: "local" | "worktree"; label: string; hint: string }) {
  const selected = () => agentHomeIsolation() === props.value;
  return (
    <Button
      onPress={() => agentHomeIsolation.set(props.value)}
      style={{
        flex: 1,
        minWidth: 0,
        flexDirection: "column",
        alignItems: "stretch",
        paddingHorizontal: 12,
        paddingVertical: 11,
        gap: 3,
        borderRadius: M.widgetRadius,
        borderWidth: 1,
        borderColor: selected() ? T.accent : T.border,
        backgroundColor: selected() ? T.userBubbleBg : T.elev,
        cursor: "pointer",
      }}
      hoverStyle={{ backgroundColor: selected() ? T.userBubbleBg : T.hover, borderColor: selected() ? T.accent : T.borderStrong }}
      focusVisibleStyle={focusRing}
      accessibilityLabel={props.label}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Text
          style={{ flex: 1, color: selected() ? T.fgStrong : T.fg, fontSize: M.ui, fontWeight: "600", fontFamily: T.ui }}
        >
          {props.label}
        </Text>
        <If when={selected()}>
          <Icon name="check" size={13} />
        </If>
      </View>
      <Text style={{ color: selected() ? T.muted : T.subtle, fontSize: M.small, lineHeight: fs(17), fontFamily: T.ui }}>
        {props.hint}
      </Text>
    </Button>
  );
}

/** The New Task page: which agent, where it works, and the first message. */
export function AgentHome(props: { hideHeader?: boolean; mobile?: boolean } = {}) {
  const canStart = () => !!agentHomeProvider() && !!agentHomeText().trim() && !agentHomeStarting();
  const submit = () => {
    if (canStart()) void startAgentTask();
  };
  return (
    <View style={{ flex: 1, minHeight: 0, flexDirection: "column", backgroundColor: T.island }}>
      <Scroll
        style={{ flex: 1, minHeight: 0 }}
        keyboardDismissMode="interactive"
        contentStyle={{
          padding: props.mobile ? 14 : 28,
          paddingBottom: props.mobile ? 24 : 28,
          alignItems: props.mobile ? "stretch" : "center",
        }}
      >
        <View style={{ width: "100%", maxWidth: 680, gap: props.mobile ? 18 : 20 }}>
          <If when={!props.hideHeader}>
            <View style={{ gap: 5 }}>
              <Text style={{ color: T.fgStrong, fontSize: fs(20), fontWeight: "600", fontFamily: T.ui }}>
                New agent task
              </Text>
              <Text style={{ color: T.muted, fontSize: M.ui, lineHeight: fs(20), fontFamily: T.ui }}>
                Starts a session in {projectName()} and opens it in a tab.
              </Text>
            </View>
          </If>
          <View style={{ gap: 8 }}>
            <Text style={{ color: T.muted, fontSize: M.small, fontWeight: "500", fontFamily: T.ui }}>Agent</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              <Each of={agentChoices()} key={(choice) => choice.id}>
                {(choice) => <AgentRow choice={choice} compact={props.mobile} />}
              </Each>
            </View>
          </View>
          <If when={!!project()?.isGit}>
            <View style={{ gap: 8 }}>
              <Text style={{ color: T.muted, fontSize: M.small, fontWeight: "500", fontFamily: T.ui }}>
                Workspace
              </Text>
              <View style={{ flexDirection: props.mobile ? "column" : "row", gap: 8 }}>
                <IsolationChoice
                  value="local"
                  label="Local checkout"
                  hint="Edits this working tree directly; you commit the result."
                />
                <IsolationChoice
                  value="worktree"
                  label="New worktree"
                  hint="Isolates changes in its own branch and folder for review."
                />
              </View>
            </View>
          </If>
          <View style={{ gap: 8 }}>
            <Text style={{ color: T.muted, fontSize: M.small, fontWeight: "500", fontFamily: T.ui }}>
              Task
            </Text>
            <Input autoCorrect={false}
              multiline
              submitBehavior="submit"
              value={agentHomeText()}
              onChange={({ value }) => agentHomeText.set(value)}
              onSubmit={submit}
              accessibilityLabel="First message to the agent"
              placeholder="Describe what to build, fix, or investigate…"
              autoComplete="off"
              style={{
                minHeight: 112,
                maxHeight: 360,
                padding: 12,
                borderRadius: M.widgetRadius,
                borderWidth: 1,
                borderColor: T.borderStrong,
                backgroundColor: T.elev,
                color: T.fgStrong,
                fontSize: M.ui,
                lineHeight: fs(20),
                fontFamily: T.ui,
                placeholderColor: T.faint,
              }}
              focusStyle={{ borderColor: T.accent }}
            />
          </View>
          <View style={{ flexDirection: props.mobile ? "column" : "row", alignItems: props.mobile ? "stretch" : "center", gap: 12 }}>
            <Button
              onPress={submit}
              disabled={!canStart()}
              style={{
                height: props.mobile ? 44 : 34,
                paddingHorizontal: 18,
                borderRadius: props.mobile ? 10 : M.widgetRadius,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: T.accent,
                cursor: "pointer",
              }}
              hoverStyle={{ filter: "brightness(1.08)" }}
              disabledStyle={disabled}
              focusVisibleStyle={focusRing}
              accessibilityLabel="Start the task"
            >
              <Text style={{ color: T.onAccent, fontSize: props.mobile ? fs(14) : M.small, fontWeight: "600", fontFamily: T.ui }}>
                {agentHomeStarting() ? "Starting…" : "Start Task"}
              </Text>
            </Button>
            <If when={!props.mobile}>
              <Text style={{ flex: 1, color: T.subtle, fontSize: M.tiny, lineHeight: fs(16), fontFamily: T.ui }}>
                Enter to start · Shift+Enter for a new line.
              </Text>
            </If>
          </View>
        </View>
      </Scroll>
    </View>
  );
}
