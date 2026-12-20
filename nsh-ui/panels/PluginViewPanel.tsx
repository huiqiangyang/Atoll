import { Scroll, Text, View, WebView, effect, signal } from "nsh";
import { ContextMenu, Input, Menu } from "nsh/base";
import { Button } from "../ui-button";
import { MenuItem } from "../ui-menu-item";
import { M, T, focusRing } from "../theme";
import { Icon, IconButton } from "../ui";
import {
  activePluginView,
  onPluginViewMessage,
  pluginSnapshot,
  pluginViewDoc,
  pluginViewItemMenus,
  pluginViewVersion,
  pluginViews,
  renderPluginView,
  runPluginCommand,
  sendPluginViewEvent,
  type PluginView,
  type PluginViewBody,
  type PluginViewEvent,
  type PluginViewField,
  type PluginViewTable,
} from "../plugins";

const loading = signal(false);
const error = signal("");
const current = signal<PluginView | null>(null);
const selectedKey = signal("");
const editingCell = signal<string | null>(null);
const cellDraft = signal("");

let fixedView: { pluginId: string; view: string } | null = null;

function active() {
  const item = fixedView ?? activePluginView();
  if (!item) return null;
  return (
    pluginViews().find((view) => view.pluginId === item.pluginId && view.id === item.view) ?? {
      pluginId: item.pluginId,
      id: item.view,
      title: fixedView ? "Plugin View" : "Plugin Editor",
      icon: null,
      location: null,
      web: null,
    }
  );
}

function viewDoc(): number | null {
  return fixedView ? null : pluginViewDoc();
}

async function load(): Promise<void> {
  const view = active();
  if (!view) {
    current.set(null);
    return;
  }
  loading.set(true);
  error.set("");
  const next = await renderPluginView(view.pluginId, view.id, viewDoc(), { firstRow: 0, rows: 200 });
  current.set(next);
  if (!next) error.set("This plugin view could not be rendered.");
  loading.set(false);
}

async function fire(event: PluginViewEvent): Promise<void> {
  const view = active();
  if (!view) return;
  await sendPluginViewEvent(view.pluginId, view.id, event, viewDoc());
  await load();
}

function ViewItemMenu(props: { itemKey: string; children: any }) {
  const entries = () => {
    const view = active();
    return view ? pluginViewItemMenus(view.pluginId, view.id, props.itemKey) : [];
  };
  return (
    <ContextMenu
      disabled={entries().length === 0}
      trigger={props.children}
      popupStyle={{
        minWidth: 190,
        padding: 4,
        borderRadius: M.islandRadius,
        borderWidth: 1,
        borderColor: T.borderStrong,
        backgroundColor: T.popup,
        boxShadow: T.shadowMenu,
      }}
    >
      <Each of={entries()} key={(item) => `${item.pluginId}:${item.command}`}>
        {(item) => (
          <MenuItem
            onSelect={() => void runPluginCommand(item().pluginId, item().command, item().arg)}
            style={{ height: 26, paddingHorizontal: 8, borderRadius: M.controlRadius, cursor: "pointer" }}
            hoverStyle={{ backgroundColor: T.hover }}
            focusStyle={{ backgroundColor: T.hover }}
            accessibilityLabel={item().label}
          >
            <Text style={{ color: T.fg, fontSize: M.small, fontFamily: T.ui, numberOfLines: 1 }}>
              {item().label}
            </Text>
          </MenuItem>
        )}
      </Each>
    </ContextMenu>
  );
}

function ToolbarButton(props: { button: { id: string; label: string; icon?: string | null; enabled: boolean } }) {
  return (
    <Button
      onPress={() => void fire({ kind: "button", id: props.button.id })}
      disabled={!props.button.enabled}
      style={{ height: 22, paddingHorizontal: 7, borderRadius: M.controlRadius, borderWidth: 1, borderColor: T.border, cursor: "pointer" }}
      hoverStyle={{ backgroundColor: T.hover }}
      focusVisibleStyle={focusRing}
      accessibilityLabel={props.button.label}
    >
      <Text style={{ color: props.button.enabled ? T.fg : T.faint, fontSize: M.tiny, fontFamily: T.ui }}>{props.button.label}</Text>
    </Button>
  );
}

function TreeBody(props: { body: Extract<PluginViewBody, { kind: "tree" }> }) {
  const rows = () => {
    const items = props.body.value;
    const out: Array<{ key: string; label: string; icon?: string | null; detail?: string | null; depth: number; expandable: boolean; expanded: boolean }> = [];
    const byParent = new Map<string | null, typeof items>();
    for (const item of items) {
      const parent = item.parent ?? null;
      const list = byParent.get(parent) ?? [];
      list.push(item);
      byParent.set(parent, list);
    }
    const walk = (parent: string | null, depth: number) => {
      for (const item of byParent.get(parent) ?? []) {
        out.push({ ...item, depth, expandable: item.expandable, expanded: item.expanded });
        if (item.expanded) walk(item.key, depth + 1);
      }
    };
    walk(null, 0);
    return out;
  };
  return (
    <View style={{ gap: 1 }}>
      <Each of={rows()} key={(row) => row.key}>
        {(row) => (
          <ViewItemMenu itemKey={row().key}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 5, minHeight: 24 }}>
              <View style={{ width: 14, alignItems: "center" }}>
                <If when={row().expandable}>
                  <Button
                    onPress={() => void fire({ kind: row().expanded ? "collapse" : "expand", key: row().key })}
                    style={{ width: 14, height: 22, alignItems: "center", justifyContent: "center", cursor: "pointer", borderRadius: 3 }}
                    hoverStyle={{ backgroundColor: T.hover }}
                    focusVisibleStyle={focusRing}
                    accessibilityLabel={row().expanded ? "Collapse" : "Expand"}
                  >
                    <Icon name={row().expanded ? "chevron-down" : "chevron-right"} size={10} />
                  </Button>
                </If>
              </View>
              <Button
                onPress={() => {
                  selectedKey.set(row().key);
                  void fire({ kind: "select", key: row().key });
                  void fire({ kind: "activate", key: row().key });
                }}
                style={{
                  flex: 1,
                  minWidth: 0,
                  height: 24,
                  paddingHorizontal: 4,
                  paddingLeft: 4 + row().depth * 14,
                  borderRadius: 3,
                  backgroundColor: selectedKey() === row().key ? T.selected : "transparent",
                  cursor: "pointer",
                }}
                hoverStyle={{ backgroundColor: T.hover }}
                focusVisibleStyle={focusRing}
                accessibilityLabel={row().label}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                  <If when={row().icon}>
                    <Icon name={row().icon!} size={13} />
                  </If>
                  <Text style={{ flex: 1, color: T.fg, fontSize: M.small, fontFamily: T.ui, numberOfLines: 1 }}>{row().label}</Text>
                  <If when={row().detail}>
                    <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>{row().detail}</Text>
                  </If>
                </View>
              </Button>
            </View>
          </ViewItemMenu>
        )}
      </Each>
    </View>
  );
}

function ListBody(props: { body: Extract<PluginViewBody, { kind: "list" }> }) {
  return (
    <View style={{ gap: 1 }}>
      <Each of={props.body.value} key={(item) => item.key}>
        {(item) => (
          <ViewItemMenu itemKey={item().key}>
            <Button
              onPress={() => {
                selectedKey.set(item().key);
                void fire({ kind: "select", key: item().key });
                void fire({ kind: "activate", key: item().key });
              }}
              style={{
                minHeight: 26,
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                paddingHorizontal: 5,
                borderRadius: 3,
                backgroundColor: selectedKey() === item().key ? T.selected : "transparent",
                cursor: "pointer",
              }}
              hoverStyle={{ backgroundColor: T.hover }}
              focusVisibleStyle={focusRing}
              accessibilityLabel={item().label}
            >
              <If when={item().icon}>
                <Icon name={item().icon!} size={13} />
              </If>
              <Text style={{ flex: 1, color: T.fg, fontSize: M.small, fontFamily: T.ui, numberOfLines: 1 }}>{item().label}</Text>
              <If when={item().detail}>
                <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>{item().detail}</Text>
              </If>
            </Button>
          </ViewItemMenu>
        )}
      </Each>
    </View>
  );
}

function FormBody(props: { body: Extract<PluginViewBody, { kind: "form" }> }) {
  return (
    <View style={{ gap: 7 }}>
      <Each of={props.body.value} key={(field) => field.key}>
        {(field) => <FormField field={field()} />}
      </Each>
    </View>
  );
}

function FormField(props: { field: PluginViewField }) {
  const field = () => props.field;
  const send = (value: string) => void fire({ kind: "field", key: field().key, value });
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
      <Text style={{ width: 130, color: T.muted, fontSize: M.tiny, fontFamily: T.ui, paddingTop: 4 }}>{field().label}</Text>
      <View style={{ flex: 1, minWidth: 0 }}>
        <If when={field().value.kind === "label" || field().value.kind === "readonlyText"} else={
          <If when={field().value.kind === "checkbox"} else={
            <If when={field().value.kind === "choice"} else={
              <Input
                value={
                  field().value.kind === "text" || field().value.kind === "multiline"
                    ? (field().value.value as string)
                    : ""
                }
                multiline={field().value.kind === "multiline"}
                onChange={({ value }) => {
                  if (field().value.kind === "text" || field().value.kind === "multiline") send(value);
                }}
                style={{
                  minHeight: field().value.kind === "multiline" ? 60 : 26,
                  paddingHorizontal: 6,
                  borderRadius: 3,
                  borderWidth: 1,
                  borderColor: T.borderStrong,
                  color: T.fg,
                  fontSize: M.tiny,
                  fontFamily: T.ui,
                  backgroundColor: T.island,
                }}
                focusStyle={{ borderColor: T.accent }}
                accessibilityLabel={field().label}
              />
            }>
              {(() => {
                const value = field().value;
                if (value.kind !== "choice") return null;
                return (
                  <Menu
                    offset={3}
                    placement="bottom"
                    align="start"
                    popupStyle={{ minWidth: 160, padding: 4, borderRadius: M.islandRadius, borderWidth: 1, borderColor: T.borderStrong, backgroundColor: T.popup }}
                    trigger={
                      <Button
                        style={{ height: 26, paddingHorizontal: 7, borderRadius: 3, borderWidth: 1, borderColor: T.borderStrong, cursor: "pointer" }}
                        hoverStyle={{ backgroundColor: T.hover }}
                        focusVisibleStyle={focusRing}
                        accessibilityLabel={`${field().label}: ${value.value.selected}`}
                      >
                        <Text style={{ color: T.fg, fontSize: M.tiny, fontFamily: T.ui }}>{value.value.selected}</Text>
                      </Button>
                    }
                  >
                    <Each of={value.value.options} key={(option) => option}>
                      {(option) => (
                        <MenuItem onSelect={() => send(option())} accessibilityLabel={option()} style={{ height: 26, paddingHorizontal: 7, borderRadius: 3, cursor: "pointer" }} hoverStyle={{ backgroundColor: T.hover }} focusStyle={{ backgroundColor: T.hover }}>
                          <Text style={{ color: T.fg, fontSize: M.tiny, fontFamily: T.ui }}>{option()}</Text>
                        </MenuItem>
                      )}
                    </Each>
                  </Menu>
                );
              })()}
            </If>
          }>
            <Button
              onPress={() => {
                const value = field().value;
                if (value.kind === "checkbox") send(value.value ? "false" : "true");
              }}
              style={{ width: 22, height: 22, borderRadius: 3, borderWidth: 1, borderColor: T.borderStrong, alignItems: "center", justifyContent: "center", cursor: "pointer" }}
              hoverStyle={{ backgroundColor: T.hover }}
              focusVisibleStyle={focusRing}
              accessibilityLabel={field().label}
            >
              <If when={field().value.kind === "checkbox" && field().value.value}>
                <Icon name="check" size={11} />
              </If>
            </Button>
          </If>
        }>
          {(() => {
            const value = field().value;
            if (value.kind === "label") return <Text style={{ color: T.fg, fontSize: M.small, fontFamily: T.ui }}>{value.value}</Text>;
            if (value.kind === "readonlyText") return <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.mono }}>{value.value.text}</Text>;
            return null;
          })()}
        </If>
      </View>
    </View>
  );
}

function TableBody(props: { body: Extract<PluginViewBody, { kind: "table" }> }) {
  const table = () => props.body.value;
  const cellKey = (row: number, column: number) => `${row}:${column}`;
  return (
    <View style={{ gap: 5 }}>
      <Scroll horizontal>
        <View style={{ minWidth: 480 }}>
          <View style={{ flexDirection: "row", borderBottomWidth: 1, borderBottomColor: T.borderStrong }}>
            <Text style={{ width: 38, color: T.faint, fontSize: M.tiny, fontFamily: T.mono, padding: 5 }}>#</Text>
            <Each of={table().columns} key="index">
              {(column) => (
                <Button
                  onPress={() => {
                    if (table().sortable) void fire({ kind: "sort", column: indexOf(table().columns, column()), descending: table().sort?.column === indexOf(table().columns, column()) ? !table().sort?.descending : false });
                  }}
                  style={{ flex: 1, minWidth: 80, height: 26, paddingHorizontal: 5, justifyContent: "center", cursor: "pointer" }}
                  hoverStyle={{ backgroundColor: T.hover }}
                  focusVisibleStyle={focusRing}
                  accessibilityLabel={column()}
                >
                  <Text style={{ color: T.fgStrong, fontSize: M.tiny, fontWeight: "600", fontFamily: T.ui }}>{column()}</Text>
                </Button>
              )}
            </Each>
          </View>
          <Each of={table().rows} key="index">
            {(row, rowIndex) => (
              <View style={{ flexDirection: "row", borderBottomWidth: 1, borderBottomColor: T.border }}>
                <Text style={{ width: 38, color: T.faint, fontSize: M.tiny, fontFamily: T.mono, padding: 5 }}>{(table().firstRow + rowIndex()) + 1}</Text>
                <Each of={row()} key="index">
                  {(cell, column) => {
                    const key = cellKey(rowIndex(), column());
                    return (
                      <View style={{ flex: 1, minWidth: 80 }}>
                        <If when={editingCell() === key} else={
                          <Button
                            onPress={() => {
                              if (table().editable) {
                                editingCell.set(key);
                                cellDraft.set(cell());
                              } else {
                                void fire({ kind: "tableSelect", row: table().firstRow + rowIndex() });
                              }
                            }}
                            style={{ height: 26, paddingHorizontal: 5, justifyContent: "center", cursor: "pointer", backgroundColor: selectedKey() === rowIndex().toString() ? T.selected : "transparent" }}
                            hoverStyle={{ backgroundColor: T.hover }}
                            focusVisibleStyle={focusRing}
                            accessibilityLabel={cell()}
                          >
                            <Text style={{ color: T.fg, fontSize: M.tiny, fontFamily: T.ui, numberOfLines: 1 }}>{cell()}</Text>
                          </Button>
                        }>
                          <Input
                            value={cellDraft()}
                            onChange={({ value }) => cellDraft.set(value)}
                            onSubmit={() => {
                              void fire({ kind: "cell", row: table().firstRow + rowIndex(), column: column(), value: cellDraft() });
                              editingCell.set(null);
                            }}
                            autoFocus
                            style={{ height: 26, paddingHorizontal: 4, borderWidth: 1, borderColor: T.accent, backgroundColor: T.island, color: T.fg, fontSize: M.tiny, fontFamily: T.ui }}
                            focusStyle={{ borderColor: T.accent }}
                            accessibilityLabel="Cell value"
                          />
                        </If>
                      </View>
                    );
                  }}
                </Each>
              </View>
            )}
          </Each>
        </View>
      </Scroll>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>
          {table().firstRow + 1}–{table().firstRow + table().rows.length} of {table().totalRows}
        </Text>
        <If when={table().editable}>
          <Button onPress={() => void fire({ kind: "insertRow", before: table().firstRow + table().rows.length })} style={{ height: 20, paddingHorizontal: 5, cursor: "pointer" }} hoverStyle={{ backgroundColor: T.hover }} focusVisibleStyle={focusRing} accessibilityLabel="Insert row">
            <Text style={{ color: T.link, fontSize: M.tiny, fontFamily: T.ui }}>Add row</Text>
          </Button>
        </If>
      </View>
    </View>
  );
}

function indexOf(values: string[], value: string): number {
  return Math.max(0, values.indexOf(value));
}

function messageText(body: PluginViewBody): string {
  return body.kind === "message" ? body.value : "";
}

function htmlDocument(html: string): string {
  const style = [
    "--openidea-fg:" + T.fg,
    "--openidea-fg-strong:" + T.fgStrong,
    "--openidea-fg-muted:" + T.muted,
    "--openidea-fg-on-accent:" + T.onAccent,
    "--openidea-bg:" + T.island,
    "--openidea-bg-elevated:" + T.elev,
    "--openidea-bg-input:" + T.island,
    "--openidea-bg-hover:" + T.hover,
    "--openidea-bg-selected:" + T.selected,
    "--openidea-border:" + T.borderStrong,
    "--openidea-accent:" + T.accent,
    "--openidea-link:" + T.link,
    "--openidea-danger:" + T.danger,
    "--openidea-info:" + T.link,
    "font-family:" + T.ui,
    "color:" + T.fg,
    "background:" + T.island,
  ].join(";");
  const bridge = `<script>
  (() => {
    const handlers = [];
    const post = (text) => window.nsh && window.nsh.postMessage(JSON.stringify({ atoll: String(text) }));
    window.atoll = {
      postMessage: post,
      onMessage: (fn) => { handlers.push(fn); return () => { const i = handlers.indexOf(fn); if (i >= 0) handlers.splice(i, 1); }; },
      theme: {},
    };
    window.addEventListener("message", (event) => {
      let data = event.data;
      try { data = typeof data === "string" ? JSON.parse(data) : data; } catch {}
      if (data && typeof data.text === "string") for (const fn of handlers) fn(data.text);
    });
  })();
  </script>`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;${style}}*{box-sizing:border-box}</style>${bridge}</head><body>${html}</body></html>`;
}

function HtmlBody(props: { body: Extract<PluginViewBody, { kind: "html" }> }) {
  let web: { postMessage(data: string): void } | null = null;
  effect(() => {
    const view = active();
    if (!view) return;
    return onPluginViewMessage(view.pluginId, view.id, (text) => {
      web?.postMessage(JSON.stringify({ text }));
    });
  });
  return (
    <View style={{ height: 360, minHeight: 240, flex: 1 }}>
      <WebView
        ref={(ref) => { web = ref; }}
        html={htmlDocument(props.body.value)}
        style={{ flex: 1, minHeight: 0 }}
        onMessage={({ data }) => {
          try {
            const parsed = JSON.parse(data) as { atoll?: string; openidea?: string };
            void fire({ kind: "message", text: parsed.atoll ?? parsed.openidea ?? "" });
          } catch {
            void fire({ kind: "message", text: data });
          }
        }}
        onError={({ message }) => error.set(message)}
      />
    </View>
  );
}

function Body(props: { body: PluginViewBody }) {
  const body = () => props.body;
  return (
    <If when={body().kind === "message"} else={
      <If when={body().kind === "tree"} else={
        <If when={body().kind === "list"} else={
          <If when={body().kind === "form"} else={
            <If when={body().kind === "table"} else={
              <If when={body().kind === "html"}>
                <HtmlBody body={body() as Extract<PluginViewBody, { kind: "html" }>} />
              </If>
            }>
              <TableBody body={body() as Extract<PluginViewBody, { kind: "table" }>} />
            </If>
          }>
            <FormBody body={body() as Extract<PluginViewBody, { kind: "form" }>} />
          </If>
        }>
          <ListBody body={body() as Extract<PluginViewBody, { kind: "list" }>} />
        </If>
      }>
        <TreeBody body={body() as Extract<PluginViewBody, { kind: "tree" }>} />
      </If>
    }>
      <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>{messageText(body())}</Text>
    </If>
  );
}

function headerTitle(): string {
  return active()?.title ?? "Plugin Views";
}

export function PluginViewPanel(props: { fixed?: { pluginId: string; view: string } } = {}) {
  fixedView = props.fixed ?? null;
  effect(() => {
    const views = pluginViews();
    const current = activePluginView();
    if (!fixedView && pluginViewDoc() === null && (!current || !views.some((view) => view.pluginId === current.pluginId && view.id === current.view)) && views[0]) {
      activePluginView.set({ pluginId: views[0].pluginId, view: views[0].id });
    }
  });
  effect(() => {
    pluginSnapshot();
    activePluginView();
    pluginViewDoc();
    pluginViewVersion();
    void load();
  });
  const views = () => pluginViews();
  const selected = () => activePluginView();
  return (
    <View style={{ flex: 1, minHeight: 0, flexDirection: "column" }}>
      <View style={{ height: 30, flexShrink: 0, flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 7, borderBottomWidth: 1, borderBottomColor: T.border }}>
        <If when={!fixedView} else={
          <View style={{ height: 22, flexDirection: "row", alignItems: "center", gap: 5 }}>
            <Icon name="tw-structure" size={13} />
            <Text style={{ color: T.fgStrong, fontSize: M.small, fontFamily: T.ui }}>{headerTitle()}</Text>
          </View>
        }>
          <Menu
            offset={3}
            placement="bottom"
            align="start"
            popupStyle={{ minWidth: 220, padding: 4, borderRadius: M.islandRadius, borderWidth: 1, borderColor: T.borderStrong, backgroundColor: T.popup }}
            trigger={
              <Button style={{ height: 22, paddingHorizontal: 5, borderRadius: 3, cursor: "pointer" }} hoverStyle={{ backgroundColor: T.hover }} focusVisibleStyle={focusRing} accessibilityLabel="Select plugin view">
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                  <Icon name="tw-structure" size={13} />
                  <Text style={{ color: T.fgStrong, fontSize: M.small, fontFamily: T.ui }}>{headerTitle()}</Text>
                  <Icon name="chevron-down" size={10} opacity={0.6} />
                </View>
              </Button>
            }
          >
            <Each of={views()} key={(view) => `${view.pluginId}:${view.id}`}>
              {(view) => (
                <MenuItem
                  onSelect={() => activePluginView.set({ pluginId: view().pluginId, view: view().id })}
                  checked={selected()?.pluginId === view().pluginId && selected()?.view === view().id}
                  style={{ height: 26, paddingHorizontal: 7, borderRadius: 3, cursor: "pointer" }}
                  hoverStyle={{ backgroundColor: T.hover }}
                  focusStyle={{ backgroundColor: T.hover }}
                >
                  <Text style={{ flex: 1, color: T.fg, fontSize: M.tiny, fontFamily: T.ui }}>{view().title}</Text>
                  <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.mono }}>{view().pluginId}</Text>
                </MenuItem>
              )}
            </Each>
          </Menu>
        </If>
        <View style={{ flex: 1 }} />
        <IconButton icon="refresh" label="Refresh plugin view" size={13} onPress={() => void load()} />
      </View>
      <Scroll style={{ flex: 1, minHeight: 0 }} contentStyle={{ padding: 8 }}>
        <If when={loading()}>
          <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>Loading plugin view…</Text>
        </If>
        <If when={error()}>
          <Text style={{ color: T.warning, fontSize: M.small, fontFamily: T.ui }}>{error()}</Text>
        </If>
        <If when={!loading() && !error() && views().length === 0}>
          <Text style={{ color: T.muted, fontSize: M.small, fontFamily: T.ui }}>
            No plugin views are installed. Install a plugin from Settings › Plugins.
          </Text>
        </If>
        <If when={current()}>
          {(view) => (
            <View style={{ gap: 7 }}>
              <If when={active()?.web}>
                <Text style={{ color: T.warning, fontSize: M.small, fontFamily: T.ui }}>
                  This view is a plugin web page; web views are not available in this client yet.
                </Text>
              </If>
              <If when={view().toolbar.length > 0}>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
                  <Each of={view().toolbar} key={(button) => button.id}>
                    {(button) => <ToolbarButton button={button()} />}
                  </Each>
                </View>
              </If>
              <Body body={view().body} />
              <If when={view().status}>
                <Text style={{ color: T.faint, fontSize: M.tiny, fontFamily: T.ui }}>{view().status}</Text>
              </If>
            </View>
          )}
        </If>
      </Scroll>
    </View>
  );
}

