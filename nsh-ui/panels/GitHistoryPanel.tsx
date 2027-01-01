import { Scroll, Text, View, effect, safeArea, signal, windowSize } from "nsh";
import { ContextMenu, Dialog, Input, Menu, MenuSeparator, Sheet } from "nsh/base";
import { MenuItem } from "../ui-menu-item";
import { Button } from "../ui-button";
import { M, T, disabled, focusRing, fs } from "../theme";
import { Icon, IconButton } from "../ui";
import { MOBILE, MobileEmpty, MobilePill } from "../mobile-ui";
import { MobileHistoryControls } from "../mobile-history-controls";
import { formatDate } from "../format";
import { branch, project, relativePath } from "../workbench";
import { commitViewOpen } from "../commit-view-state";
import { GRAPH_LANE, buildGraphRows, maxGraphWidth, type GraphRow } from "../git-graph";
import { GraphCanvas } from "../graph-canvas";
import {
  clearHistoryFilters,
  clearHistoryPath,
  branchBusy,
  cherryPickCommit,
  closeCommitDetails,
  commitDetails,
  commitDetailsLoading,
  copyCommitHash,
  createBranch,
  createTagAt,
  hasHistoryFilters,
  historyAuthor,
  historyBranch,
  historyLoading,
  historyPath,
  historyPathInput,
  historySince,
  historySummary,
  historyText,
  loadBranches,
  loadHistory,
  localBranches,
  openCommitDetails,
  openCommitDiff,
  recentCommits,
  resetToCommit,
  revertCommit,
  setHistoryAuthor,
  setHistoryBranch,
  setHistoryPathInput,
  setHistorySince,
  setHistoryText,
  type BranchRow,
  type CommitFile,
  type CommitRow,
} from "../git";
type LogAction = { kind: "branch" | "tag" | "reset"; commit: CommitRow };
const logAction = signal<LogAction | null>(null);
const logDraft = signal("");
const resetMode = signal<"soft" | "mixed" | "hard">("mixed");
const mobileFiltersOpen = signal(false);

function refLabel(commit: CommitRow): string {
  const refs = commit.refs.filter((ref) => !ref.startsWith("origin/"));
  return refs.slice(0, 2).join(" · ");
}

function filterInput() {
  return {
  height: 24,
  paddingHorizontal: 7,
  borderRadius: M.controlRadius,
  borderWidth: 1,
  get borderColor() {
    return T.borderStrong;
  },
  get backgroundColor() {
    return T.island;
  },
  get color() {
    return T.fg;
  },
  fontSize: M.tiny,
  fontFamily: T.ui,
  get placeholderColor() {
    return T.faint;
  },
  };
}

function dateFilterLabel(): string {
  const since = historySince();
  if (since === null) return "All time";
  const days = Math.round((Date.now() - since) / 86_400_000);
  return days <= 1 ? "Last day" : `Last ${days}d`;
}

function LogMenuItem(props: { label: string; onSelect: () => void; danger?: boolean }) {
  return (
    <MenuItem
      onSelect={props.onSelect}
      destructive={props.danger}
      style={{
        height: 26,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: 9,
        borderRadius: M.controlRadius,
        cursor: "pointer",
      }}
      hoverStyle={{ backgroundColor: T.hover }}
      focusStyle={{ backgroundColor: T.hover }}
      accessibilityLabel={props.label}
    >
      <Text style={{ color: props.danger ? T.danger : T.fg, fontSize: M.small, fontFamily: T.ui, numberOfLines: 1 }}>
        {props.label}
      </Text>
    </MenuItem>
  );
}
function LogActionDialog() {
  const action = () => logAction();
  const close = () => {
    if (!branchBusy()) logAction.set(null);
  };
  const submit = async () => {
    const current = action();
    if (!current) return;
    let ok = false;
    if (current.kind === "branch") ok = await createBranch(logDraft(), current.commit.id);
    else if (current.kind === "tag") ok = await createTagAt(logDraft(), current.commit);
    else ok = await resetToCommit(current.commit, resetMode());
    if (ok) logAction.set(null);
  };
  const title = () => {
    const current = action();
    if (!current) return "";
    if (current.kind === "branch") return "New Branch Here";
    if (current.kind === "tag") return "New Tag Here";
    return "Reset Current Branch";
  };
  const primaryLabel = () => {
    const current = action();
    if (!current) return "";
    if (current.kind === "branch") return "Create Branch";
    if (current.kind === "tag") return "Create Tag";
    return "Reset";
  };
  const needsDraft = () => action()?.kind !== "reset";
  return (
    <Dialog
      open={action() !== null}
      animation="fade"
      accessibilityLabel={title()}
      onOpenChange={(event) => {
        if (!event.open) close();
      }}
      backdropStyle={{ backgroundColor: T.scrim }}
      style={{
        width: 440,
        maxWidth: "92%",
        margin: "auto",
        borderRadius: M.islandRadius,
        borderWidth: 1,
        borderColor: T.borderStrong,
        backgroundColor: T.popup,
        overflow: "hidden",
        boxShadow: T.shadowDialog,
      }}
    >
      <View style={{ padding: 20, gap: 10 }}>
        <Text style={{ color: T.fgStrong, fontSize: fs(15), fontWeight: "600", fontFamily: T.ui }}>
          {title()}
        </Text>
        <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>
          {`At ${action()?.commit.shortId ?? ""} · ${action()?.commit.summary ?? ""}`}
        </Text>
        <If when={needsDraft()}>
          <Input autoCorrect={false}
            value={logDraft()}
            onChange={({ value }) => logDraft.set(value)}
            onSubmit={() => void submit()}
            accessibilityLabel={action()?.kind === "tag" ? "Tag name" : "Branch name"}
            placeholder={action()?.kind === "tag" ? "v1.0.0" : "feature/my-change"}
            autoFocus
            autoComplete="off"
            autoCapitalize="none"
            style={{
              height: 30,
              paddingHorizontal: 9,
              borderRadius: M.controlRadius,
              borderWidth: 1,
              borderColor: T.borderStrong,
              backgroundColor: T.island,
              color: T.fg,
              fontSize: M.ui,
              fontFamily: T.ui,
              placeholderColor: T.faint,
            }}
            focusStyle={{ borderColor: T.accent }}
          />
        </If>
        <If when={action()?.kind === "reset"}>
          <View style={{ gap: 4 }}>
            <Text style={{ color: T.muted, fontSize: M.tiny, fontFamily: T.ui }}>
              Reset moves the current branch to this commit.
            </Text>
            <View style={{ flexDirection: "row", gap: 4 }}>
              <Each of={["soft", "mixed", "hard"] as const} key={(mode: string) => mode}>
                {(mode) => (
                  <Button
                    onPress={() => resetMode.set(mode() as "soft" | "mixed" | "hard")}
                    selected={resetMode() === mode()}
                    style={[
                      { height: 24, paddingHorizontal: 9, borderRadius: M.controlRadius, cursor: "pointer", borderWidth: 1, borderColor: T.borderStrong },
                      resetMode() === mode() && { backgroundColor: T.selected, borderColor: T.selectedStrong },
                    ]}
                    hoverStyle={{ backgroundColor: T.hover }}
                    focusVisibleStyle={focusRing}
                    accessibilityLabel={`Reset mode ${mode()}`}
                  >
                    <Text style={{ color: T.fg, fontSize: M.tiny, fontFamily: T.mono }}>
                      {mode()}
                    </Text>
                  </Button>
                )}
              </Each>
            </View>
            <Text style={{ color: resetMode() === "hard" ? T.danger : T.faint, fontSize: M.tiny, fontFamily: T.ui }}>
              {resetMode() === "hard"
                ? "Hard reset discards working-tree changes."
                : resetMode() === "mixed"
                  ? "Mixed reset keeps working-tree changes."
                  : "Soft reset keeps the index and working tree."}
            </Text>
          </View>
        </If>
        <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 2 }}>
          <Button
            onPress={close}
            disabled={branchBusy()}
            style={{ height: 28, paddingHorizontal: 12, borderRadius: M.controlRadius, cursor: "pointer" }}
            hoverStyle={{ backgroundColor: T.hover }}
            disabledStyle={disabled}
            focusVisibleStyle={focusRing}
            accessibilityLabel="Cancel log action"
          >
            <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Cancel</Text>
          </Button>
          <Button
            onPress={() => void submit()}
            disabled={branchBusy() || (needsDraft() && !logDraft().trim())}
            style={{
              height: 28,
              paddingHorizontal: 14,
              borderRadius: M.controlRadius,
              backgroundColor: resetMode() === "hard" && action()?.kind === "reset" ? T.danger : T.accent,
              cursor: "pointer",
            }}
            hoverStyle={{ filter: "brightness(1.08)" }}
            disabledStyle={disabled}
            focusVisibleStyle={focusRing}
            accessibilityLabel={primaryLabel()}
          >
            <Text style={{ color: action()?.kind === "reset" && resetMode() === "hard" ? T.onDanger : T.onAccent, fontSize: M.small, fontWeight: "600", fontFamily: T.ui }}>
              {branchBusy() ? "Working…" : primaryLabel()}
            </Text>
          </Button>
        </View>
      </View>
    </Dialog>
  );
}
export function GitHistoryPanel(props: { mobile?: boolean } = {}) {
  const roomy = () => windowSize().width >= 1100;
  const graph = () => buildGraphRows(recentCommits());
  const graphWidth = () => Math.max(1, maxGraphWidth(graph()));
  const rowHeight = () => (props.mobile ? 60 : 26);
  effect(() => {
    if (project()?.isGit) {
      void loadHistory();
      void loadBranches();
    }
  });
  return (
    <View style={{ flex: 1, minHeight: 0, flexDirection: "column" }}>
      <If when={props.mobile}>
        <MobileHistoryControls />
      </If>
      <If when={!props.mobile}>
      <View
        style={{
          minHeight: 34,
          flexShrink: 0,
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "center",
          gap: 6,
          paddingHorizontal: 8,
          paddingVertical: 5,
          borderBottomWidth: 1,
          borderBottomColor: T.border,
        }}
      >
        <Icon name="tw-vcs" size={14} opacity={0.8} />
        <Text style={{ flexShrink: 0, maxWidth: 120, color: T.fgStrong, fontSize: M.small, fontWeight: "600", fontFamily: T.ui, numberOfLines: 1 }}>
          {project()?.isGit ? branch()?.head ?? "Git History" : "Git History"}
        </Text>
        <Text style={{ flexShrink: 0, color: T.faint, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 1 }}>
          {historySummary()}
        </Text>
        <Input autoCorrect={false}
          value={historyText()}
          onChange={({ value }) => setHistoryText(value)}
          onSubmit={() => void loadHistory()}
          placeholder="Message or hash"
          autoComplete="off"
          style={{ ...filterInput(), flex: 1, minWidth: 130, height: 24 }}
          focusStyle={{ borderColor: T.accent }}
          accessibilityLabel="Filter history by text"
        />
        <Input autoCorrect={false}
          value={historyAuthor()}
          onChange={({ value }) => setHistoryAuthor(value)}
          onSubmit={() => void loadHistory()}
          placeholder="Author"
          autoComplete="off"
          style={{ ...filterInput(), width: 96, height: 24 }}
          focusStyle={{ borderColor: T.accent }}
          accessibilityLabel="Filter history by author"
        />
        <Menu
          offset={4}
          placement="bottom"
          align="start"
          popupStyle={{
            minWidth: 170,
            padding: 4,
            borderRadius: M.islandRadius,
            borderWidth: 1,
            borderColor: T.borderStrong,
            backgroundColor: T.popup,
            boxShadow: T.shadowMenu,
          }}
          trigger={
            <Button
              style={{
                height: 24,
                width: 102,
                paddingHorizontal: 7,
                borderRadius: M.controlRadius,
                borderWidth: 1,
                borderColor: T.borderStrong,
                backgroundColor: T.island,
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                cursor: "pointer",
              }}
              hoverStyle={{ backgroundColor: T.hover }}
              focusVisibleStyle={focusRing}
              accessibilityLabel={`Branch filter, ${historyBranch() ?? "all branches"}`}
            >
              <Text style={{ flex: 1, minWidth: 0, color: T.fg, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
                {historyBranch() ?? "All branches"}
              </Text>
              <Icon name="chevron-down" size={11} opacity={0.7} />
            </Button>
          }
        >
          <MenuItem
            onSelect={() => setHistoryBranch(null)}
            checked={historyBranch() === null}
            style={{ height: 26, paddingHorizontal: 8, borderRadius: M.controlRadius, cursor: "pointer" }}
            hoverStyle={{ backgroundColor: T.hover }}
          >
            <Text style={{ color: T.fg, fontSize: M.small, fontFamily: T.ui }}>All branches</Text>
          </MenuItem>
          <Each of={localBranches()} key={(item: BranchRow) => item.name}>
            {(item) => (
              <MenuItem
                onSelect={() => setHistoryBranch(item().name)}
                checked={historyBranch() === item().name}
                style={{ height: 26, paddingHorizontal: 8, borderRadius: M.controlRadius, cursor: "pointer" }}
                hoverStyle={{ backgroundColor: T.hover }}
              >
                <Text style={{ color: T.fg, fontSize: M.small, fontFamily: T.ui, numberOfLines: 1 }}>
                  {item().name}
                </Text>
              </MenuItem>
            )}
          </Each>
        </Menu>
        <Menu
          offset={4}
          placement="bottom"
          align="start"
          popupStyle={{
            minWidth: 150,
            padding: 4,
            borderRadius: M.islandRadius,
            borderWidth: 1,
            borderColor: T.borderStrong,
            backgroundColor: T.popup,
            boxShadow: T.shadowMenu,
          }}
          trigger={
            <Button
              style={{
                height: 24,
                width: 90,
                paddingHorizontal: 7,
                borderRadius: M.controlRadius,
                borderWidth: 1,
                borderColor: T.borderStrong,
                backgroundColor: T.island,
                flexDirection: "row",
                alignItems: "center",
                gap: 4,
                cursor: "pointer",
              }}
              hoverStyle={{ backgroundColor: T.hover }}
              focusVisibleStyle={focusRing}
              accessibilityLabel="Date filter"
            >
              <Text style={{ flex: 1, minWidth: 0, color: T.fg, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
                {dateFilterLabel()}
              </Text>
              <Icon name="chevron-down" size={11} opacity={0.7} />
            </Button>
          }
        >
          <MenuItem
            onSelect={() => setHistorySince(null)}
            checked={historySince() === null}
            style={{ height: 26, paddingHorizontal: 8, borderRadius: M.controlRadius, cursor: "pointer" }}
            hoverStyle={{ backgroundColor: T.hover }}
          >
            <Text style={{ color: T.fg, fontSize: M.small, fontFamily: T.ui }}>All time</Text>
          </MenuItem>
          <Each of={[7, 30, 90, 365]} key={(days: number) => String(days)}>
            {(days) => (
              <MenuItem
                onSelect={() => setHistorySince(Date.now() - days() * 86_400_000)}
                checked={
                  historySince() !== null &&
                  Math.round((Date.now() - (historySince() ?? 0)) / 86_400_000) === days()
                }
                style={{ height: 26, paddingHorizontal: 8, borderRadius: M.controlRadius, cursor: "pointer" }}
                hoverStyle={{ backgroundColor: T.hover }}
              >
                <Text style={{ color: T.fg, fontSize: M.small, fontFamily: T.ui }}>{`Last ${days()} days`}</Text>
              </MenuItem>
            )}
          </Each>
        </Menu>
        <Input autoCorrect={false}
          value={historyPathInput()}
          onChange={({ value }) => setHistoryPathInput(value)}
          placeholder="Path"
          autoComplete="off"
          style={{ ...filterInput(), width: 110, minWidth: 80 }}
          focusStyle={{ borderColor: T.accent }}
          accessibilityLabel="Filter history by path"
        />
        <IconButton icon="refresh" label="Refresh history" size={12} disabled={historyLoading()} style={{ width: 24, height: 24 }} onPress={() => void loadHistory()} />
        <If when={hasHistoryFilters()}>
          <IconButton icon="close" label="Clear history filters" size={12} style={{ width: 24, height: 24 }} onPress={clearHistoryFilters} />
        </If>
      </View>
      <If when={historyPath()}>
        <View
          style={{
            height: 26,
            flexShrink: 0,
            flexDirection: "row",
            alignItems: "center",
            paddingHorizontal: 8,
            borderBottomWidth: 1,
            borderBottomColor: T.border,
          }}
        >
          <View
            style={{
              maxWidth: "100%",
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
              height: 20,
              paddingLeft: 7,
              paddingRight: 3,
              borderRadius: 999,
              backgroundColor: T.chipBg,
            }}
          >
            <Icon name="history" size={11} />
            <Text style={{ color: T.subtle, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>
              {`History: ${relativePath(historyPath() ?? "")}`}
            </Text>
            <Button
              onPress={clearHistoryPath}
              style={{
                width: 20,
                height: 20,
                borderRadius: 10,
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
              }}
              hoverStyle={{ backgroundColor: T.hover }}
              focusVisibleStyle={focusRing}
              accessibilityLabel="Clear file history filter"
            >
              <Icon name="close" size={9} />
            </Button>
          </View>
        </View>
      </If>
      </If>
      <If
        when={recentCommits().length > 0}
        else={
          props.mobile ? (
            <MobileEmpty
              icon="history"
              title={hasHistoryFilters() ? "No matching commits" : "No commits"}
              body={
              !project()?.isGit
                ? "Open a Git project to see its history."
                : hasHistoryFilters()
                  ? "Try clearing the history filters."
                  : "Commits appear here once the project has history."
            }
            />
          ) : (
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 16 }}>
              <Text style={{ color: T.faint, fontSize: M.small, fontFamily: T.ui }}>
                {project()?.isGit
                  ? hasHistoryFilters()
                    ? "No commits match these filters."
                    : "No commits yet."
                  : "Open a Git project to see its history."}
              </Text>
            </View>
          )
        }
      >
        <Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ paddingHorizontal: props.mobile ? 8 : 6, paddingBottom: 6 }} scrollbar={!props.mobile}>
          <Each of={graph()} key={(row: GraphRow) => row.commit.id}>
            {(row) => (
              <ContextMenu
                popupStyle={{
                  minWidth: 190,
                  padding: 4,
                  borderRadius: M.islandRadius,
                  borderWidth: 1,
                  borderColor: T.borderStrong,
                  backgroundColor: T.popup,
                  boxShadow: T.shadowMenu,
                }}
                trigger={
                  <Button
                    onPress={() => void openCommitDetails(row().commit)}
                    accessibilityLabel={`Open commit ${row().commit.shortId} ${row().commit.summary}`}
                    style={{
                      height: rowHeight(),
                      flexDirection: "row",
                      alignItems: "center",
                      gap: props.mobile ? 10 : 8,
                      paddingLeft: props.mobile ? 10 : 4,
                      paddingRight: props.mobile ? 12 : 10,
                      borderRadius: M.rowRadius,
                      backgroundColor:
                        commitViewOpen() && commitDetails()?.commit.id === row().commit.id
                          ? T.selected
                          : "transparent",
                      cursor: "pointer",
                    }}
                    hoverStyle={{ backgroundColor: T.hover }}
                    focusVisibleStyle={focusRing}
                  >
                    <GraphCanvas row={row()} width={graphWidth()} height={rowHeight()} />
                    <If when={props.mobile} else={
                      <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <Text style={{ width: 62, color: T.link, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 1 }}>{row().commit.shortId}</Text>
                        <If when={roomy() && !!refLabel(row().commit)}>
                          <View
                            style={{
                              maxWidth: 120,
                              height: 18,
                              paddingHorizontal: 6,
                              borderRadius: 4,
                              backgroundColor: T.chipBg,
                              justifyContent: "center",
                              flexShrink: 0,
                            }}
                          >
                            <Text style={{ color: T.link, fontSize: fs(10), fontWeight: "500", fontFamily: T.mono, numberOfLines: 1 }}>
                              {refLabel(row().commit)}
                            </Text>
                          </View>
                        </If>
                        <Text style={{ flex: 1, minWidth: 0, color: T.fg, fontSize: M.small, fontFamily: T.ui, numberOfLines: 1 }}>{row().commit.summary}</Text>
                        <If when={roomy()}>
                          <Text style={{ width: 110, color: T.muted, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>{row().commit.author}</Text>
                        </If>
                        <Text style={{ width: 76, color: T.faint, fontSize: M.tiny, fontFamily: T.mono, numberOfLines: 1 }}>{formatDate(row().commit.timeMs)}</Text>
                      </View>
                    }>
                      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                          <Text style={{ flex: 1, minWidth: 0, color: T.fg, fontSize: MOBILE.row, fontWeight: "500", fontFamily: T.ui, numberOfLines: 1 }}>{row().commit.summary}</Text>
                          <If when={!!refLabel(row().commit)}>
                            <MobilePill label={refLabel(row().commit)} tone="accent" mono />
                          </If>
                        </View>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                          <Text style={{ flexShrink: 0, color: T.link, fontSize: MOBILE.micro, fontFamily: T.mono }}>
                            {row().commit.shortId}
                          </Text>
                          <Text style={{ flexShrink: 0, color: T.faint, fontSize: MOBILE.micro, fontFamily: T.ui }}>·</Text>
                          <Text style={{ flex: 1, minWidth: 0, color: T.subtle, fontSize: MOBILE.micro, fontFamily: T.ui, numberOfLines: 1 }}>
                            {`${row().commit.author} · ${formatDate(row().commit.timeMs)}`}
                          </Text>
                        </View>
                      </View>
                    </If>
                  </Button>
                }
              >
                <LogMenuItem label="Copy Hash" onSelect={() => void copyCommitHash(row().commit)} />
                <LogMenuItem label="Cherry-pick" onSelect={() => void cherryPickCommit(row().commit)} />
                <LogMenuItem label="Revert" onSelect={() => void revertCommit(row().commit)} />
                <MenuSeparator style={{ height: 1, marginVertical: 3, backgroundColor: T.border }} />
                <LogMenuItem
                  label="Create Branch Here…"
                  onSelect={() => {
                    logDraft.set("");
                    logAction.set({ kind: "branch", commit: row().commit });
                  }}
                />
                <LogMenuItem
                  label="Create Tag Here…"
                  onSelect={() => {
                    logDraft.set("");
                    logAction.set({ kind: "tag", commit: row().commit });
                  }}
                />
                <MenuSeparator style={{ height: 1, marginVertical: 3, backgroundColor: T.border }} />
                <LogMenuItem
                  label="Reset Current Branch…"
                  danger
                  onSelect={() => {
                    resetMode.set("mixed");
                    logAction.set({ kind: "reset", commit: row().commit });
                  }}
                />
              </ContextMenu>
            )}
          </Each>
        </Scroll>
      </If>
      <LogActionDialog />
    </View>
  );
}
