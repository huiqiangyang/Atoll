// Generic projection kernel for declarative plugin contributions.
//
// The host validates every `[[contributes.*]]` declaration and sends the
// resulting items in `plugin_list`. This module turns that snapshot into typed
// point items, projects the ones that register something (commands, keymaps…),
// disposes registrations that disappear or change, and evaluates the shared
// `when` grammar. Point definitions live in `plugin-contributions.ts`; adding a
// point does not change this kernel.

import { signal } from "nsh";

/** Bumped whenever the projected contributions change; menus and other plain
 *  lookups read it so their callers re-render after an async plugin snapshot. */
export const pluginPointRevision = signal(0);

export type PluginUiContribution = {
  pluginId?: string;
  plugin_id?: string;
  point: string;
  key: string;
  decl: unknown;
};

export type PluginIdentity = { id: string; name: string };

export type PluginContextValue = string | number | boolean | null | undefined;
export type PluginContextValues = Record<string, PluginContextValue>;

/** One validated declaration, normalised by its point definition. */
export type PluginUiItem<T = unknown> = {
  pluginId: string;
  point: string;
  key: string;
  decl: T;
  plugin: PluginIdentity;
  /** Position among this plugin's declarations of this point. */
  index: number;
};

export type PluginPointDefinition<TDecl = unknown, TValue = TDecl> = {
  point: string;
  /** Re-project when the item's position changes, not only its declaration. */
  orderSensitive?: boolean;
  /** Validate/normalise one declaration. Returning null skips the item. */
  parse?: (decl: unknown, item: PluginUiItem<unknown>) => TDecl | null | undefined;
  /** Make one item take effect and return its projected value. */
  project?: (item: PluginUiItem<TDecl>) => TValue | null | void;
  /** Release the projected value (or a returned disposer) on removal/change. */
  dispose?: (value: TValue) => void;
  /** Called whenever this point's projected items change. */
  onChange?: (items: PluginUiItem<TDecl>[], values: TValue[]) => void;
};

type PendingEntry = {
  item: PluginUiItem<unknown>;
  signature: string;
  definition: PluginPointDefinition<unknown, unknown>;
};

type LiveEntry = PendingEntry & {
  value: unknown;
  dispose: (() => void) | null;
};

const definitions = new Map<string, PluginPointDefinition<unknown, unknown>>();
const live = new Map<string, LiveEntry>();
let current = new Map<string, PendingEntry>();
let lastContributions: readonly PluginUiContribution[] = [];
let lastPlugins: readonly PluginIdentity[] = [];

const itemKey = (item: Pick<PluginUiItem, "pluginId" | "point" | "key">) =>
  `${item.pluginId}\u0000${item.point}\u0000${item.key}`;

function signature(definition: PluginPointDefinition<unknown, unknown>, decl: unknown, index: number): string {
  const value = definition.orderSensitive ? [decl, index] : decl;
  return JSON.stringify(value) ?? "null";
}

function safeDispose(entry: LiveEntry): void {
  try {
    entry.dispose?.();
  } catch (error) {
    console.error(`disposing plugin contribution ${entry.item.point} "${entry.item.key}" failed`, error);
  }
}

function projectEntry(key: string, pending: PendingEntry): void {
  const { definition, item } = pending;
  let value: unknown = item.decl;
  let dispose: (() => void) | null = null;
  if (definition.project) {
    try {
      const projected = definition.project(item);
      if (projected !== undefined && projected !== null) value = projected;
      else value = undefined;
    } catch (error) {
      // The host validated the declaration: a failing projection is a defect.
      console.error(`projecting ${item.point} "${item.key}" of plugin ${item.pluginId} failed`, error);
      value = undefined;
    }
  }
  if (definition.dispose && value !== undefined) {
    const projected = value;
    dispose = () => definition.dispose!(projected);
  } else if (typeof value === "function") {
    dispose = value as () => void;
  }
  live.set(key, { ...pending, value, dispose });
}

function publishPoint(point: string): void {
  const definition = definitions.get(point);
  if (!definition?.onChange) return;
  const entries = [...current.values()].filter((entry) => entry.item.point === point);
  const items = entries.map((entry) => entry.item);
  const values: unknown[] = [];
  for (const entry of entries) {
    const value = live.get(itemKey(entry.item))?.value;
    if (value !== undefined) values.push(value);
  }
  try {
    definition.onChange(items, values);
  } catch (error) {
    console.error(`publishing plugin point ${point} failed`, error);
  }
}

/** Registers the client side of one contribution point. */
export function definePluginPoint<TDecl = unknown, TValue = TDecl>(
  definition: PluginPointDefinition<TDecl, TValue>,
): () => void {
  if (definitions.has(definition.point)) {
    throw new Error(`plugin point "${definition.point}" is already defined`);
  }
  definitions.set(definition.point, definition as PluginPointDefinition<unknown, unknown>);
  // Definitions may arrive after the first snapshot (lazy features, tests).
  if (lastContributions.length > 0) syncPluginContributions(lastContributions, lastPlugins);
  return () => {
    for (const [key, entry] of live) {
      if (entry.item.point !== definition.point) continue;
      safeDispose(entry);
      live.delete(key);
    }
    for (const [key, entry] of current) {
      if (entry.item.point === definition.point) current.delete(key);
    }
    publishPoint(definition.point);
    definitions.delete(definition.point);
  };
}

/**
 * Reconciles the projected registrations with the host snapshot: removed or
 * changed items are disposed, new or changed ones projected, unchanged ones
 * left alone.
 */
export function syncPluginContributions(
  contributions: readonly PluginUiContribution[],
  plugins: readonly PluginIdentity[],
): void {
  lastContributions = contributions;
  lastPlugins = plugins;
  const byId = new Map(plugins.map((plugin) => [plugin.id, plugin]));
  const next = new Map<string, PendingEntry>();
  const indices = new Map<string, number>();

  for (const contribution of contributions) {
    const definition = definitions.get(contribution.point);
    // The host exposes many server-only points; this client projects the ones
    // it has a definition for and ignores the rest.
    if (!definition) continue;
    const pluginId = contribution.pluginId ?? contribution.plugin_id ?? "";
    const plugin = byId.get(pluginId);
    if (!plugin) continue;
    const scope = `${pluginId}\u0000${contribution.point}`;
    const index = indices.get(scope) ?? 0;
    indices.set(scope, index + 1);
    const rawItem: PluginUiItem<unknown> = {
      pluginId,
      point: contribution.point,
      key: contribution.key,
      decl: contribution.decl,
      plugin,
      index,
    };
    let decl: unknown = contribution.decl;
    if (definition.parse) {
      try {
        decl = definition.parse(contribution.decl, rawItem);
      } catch (error) {
        console.error(`reading ${contribution.point} "${contribution.key}" of plugin ${pluginId} failed`, error);
        decl = null;
      }
      if (decl === null || decl === undefined) continue;
    }
    const item: PluginUiItem<unknown> = { ...rawItem, decl };
    next.set(itemKey(item), {
      item,
      signature: signature(definition, decl, index),
      definition,
    });
  }

  const touched = new Set<string>();
  for (const [key, entry] of live) {
    const candidate = next.get(key);
    if (candidate && candidate.signature === entry.signature) continue;
    safeDispose(entry);
    live.delete(key);
    touched.add(entry.item.point);
  }

  for (const [key, pending] of next) {
    if (live.has(key)) continue;
    projectEntry(key, pending);
    touched.add(pending.item.point);
  }

  current = next;
  pluginPointRevision.set(pluginPointRevision() + 1);
  // Publish every defined point: a change in global order (plugin insertion)
  // can leave each item's own signature unchanged.
  for (const point of new Set([...touched, ...definitions.keys()])) publishPoint(point);
}

/** Re-projects one point in place, e.g. after the platform keymap changes. */
export function refreshPluginPoint(point: string): void {
  for (const [key, entry] of live) {
    if (entry.item.point !== point) continue;
    safeDispose(entry);
    live.delete(key);
  }
  for (const [key, pending] of current) {
    if (pending.item.point === point) projectEntry(key, pending);
  }
  publishPoint(point);
}

/** Disposes every projected contribution (shutdown, tests). */
export function clearPluginContributions(): void {
  for (const entry of live.values()) safeDispose(entry);
  live.clear();
  current = new Map();
  lastContributions = [];
  lastPlugins = [];
  for (const point of definitions.keys()) publishPoint(point);
}

/** Normalised items of one point, in declaration order. */
export function pluginPointItems<T = unknown>(point: string): PluginUiItem<T>[] {
  return [...current.values()]
    .filter((entry) => entry.item.point === point)
    .map((entry) => entry.item as PluginUiItem<T>);
}

/** Projected values of one point, in declaration order. */
export function pluginPointValues<T = unknown>(point: string): T[] {
  return [...current.values()].flatMap((entry) => {
    if (entry.item.point !== point) return [];
    const value = live.get(itemKey(entry.item))?.value;
    return value === undefined ? [] : [value as T];
  });
}

/** Items of one point that belong to one plugin. */
export function pluginPointItemsFor<T = unknown>(point: string, pluginId: string): PluginUiItem<T>[] {
  return pluginPointItems<T>(point).filter((item) => item.pluginId === pluginId);
}

// --- `when` clauses ---------------------------------------------------------

type Token = { kind: "id" | "string" | "operator"; value: string };

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let index = 0;
  while (index < source.length) {
    const char = source[index]!;
    if (/\s/.test(char)) {
      index++;
    } else if (source.startsWith("&&", index) || source.startsWith("||", index) || source.startsWith("==", index) || source.startsWith("!=", index)) {
      tokens.push({ kind: "operator", value: source.slice(index, index + 2) });
      index += 2;
    } else if (char === "!" || char === "(" || char === ")") {
      tokens.push({ kind: "operator", value: char });
      index++;
    } else if (char === "'" || char === '"') {
      const end = source.indexOf(char, index + 1);
      if (end < 0) throw new Error(`unterminated string in when clause: ${source}`);
      tokens.push({ kind: "string", value: source.slice(index + 1, end) });
      index = end + 1;
    } else {
      const match = /^[\w.\-:/]+/.exec(source.slice(index));
      if (!match) throw new Error(`unexpected '${char}' in when clause: ${source}`);
      tokens.push({ kind: "id", value: match[0] });
      index += match[0].length;
    }
  }
  return tokens;
}

type Predicate = (context: PluginContextValues) => boolean;

const whenCache = new Map<string, Predicate>();
const always: Predicate = () => true;
const never: Predicate = () => false;

/** Compiles (and caches) the shared `when` grammar into a predicate. */
export function compileWhen(expression: string | null | undefined): Predicate {
  if (!expression?.trim()) return always;
  const cached = whenCache.get(expression);
  if (cached) return cached;
  try {
    const tokens = tokenize(expression);
    let position = 0;
    const peek = () => tokens[position];
    const eat = (value: string): boolean => {
      if (peek()?.value !== value) return false;
      position++;
      return true;
    };
    const parseOr = (): Predicate => {
      let left = parseAnd();
      while (eat("||")) {
        const first = left;
        const second = parseAnd();
        left = (context) => first(context) || second(context);
      }
      return left;
    };
    const parseAnd = (): Predicate => {
      let left = parseUnary();
      while (eat("&&")) {
        const first = left;
        const second = parseUnary();
        left = (context) => first(context) && second(context);
      }
      return left;
    };
    const parseUnary = (): Predicate => {
      if (eat("!")) {
        const inner = parseUnary();
        return (context) => !inner(context);
      }
      if (eat("(")) {
        const inner = parseOr();
        if (!eat(")")) throw new Error(`missing ')' in when clause: ${expression}`);
        return inner;
      }
      const token = tokens[position++];
      if (!token || token.kind === "operator") throw new Error(`expected a context key in when clause: ${expression}`);
      const key = token.value;
      if (peek()?.value === "==" || peek()?.value === "!=") {
        const negate = tokens[position++]!.value === "!=";
        const valueToken = tokens[position++];
        if (!valueToken || valueToken.kind === "operator") {
          throw new Error(`expected a value in when clause: ${expression}`);
        }
        const raw = valueToken.value;
        const literal: PluginContextValue =
          valueToken.kind === "string"
            ? raw
            : raw === "true"
              ? true
              : raw === "false"
                ? false
                : Number.isFinite(Number(raw))
                  ? Number(raw)
                  : raw;
        return (context) => (context[key] === literal) !== negate;
      }
      return (context) => !!context[key];
    };
    const predicate = parseOr();
    if (position !== tokens.length) throw new Error(`unexpected trailing tokens in when clause: ${expression}`);
    whenCache.set(expression, predicate);
    return predicate;
  } catch (error) {
    // The host validates clauses before they reach us; stay conservative if a
    // future host version sends something this client does not understand.
    console.warn(`ignoring invalid plugin when clause: ${expression}`, error);
    whenCache.set(expression, never);
    return never;
  }
}

export function evaluateWhen(
  expression: string | null | undefined,
  context: PluginContextValues = {},
): boolean {
  return compileWhen(expression)(context);
}
