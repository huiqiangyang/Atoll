// Tool-window registry and docking. Tools are registered by id, so built-ins
// and plugin-contributed views use the same slots, stripe buttons and persistence.
import { Storage, signal, windowSize } from "nsh";
import { bottomHeight, bottomSize, endResize } from "./layout";
import { focusTerminal, terminalStarted } from "./workbench";
import { focusTool } from "./focus-region";

export type ToolId = string;
export type Slot = "left" | "right" | "bottom";

export type ToolMeta = {
  label: string;
  icon: string;
  defaultSlot: Slot;
  /** A stripe button (built-ins like Project/Git/Agents); inner views do not. */
  stripe?: boolean;
};

const BUILTINS: Record<ToolId, ToolMeta> = {
  project: { label: "Project", icon: "tw-project", defaultSlot: "left" },
  git: { label: "Git", icon: "tw-vcs", defaultSlot: "left" },
  terminal: { label: "Terminal", icon: "tw-terminal", defaultSlot: "bottom" },
  problems: { label: "Problems", icon: "tw-problems", defaultSlot: "bottom" },
  history: { label: "Git History", icon: "history", defaultSlot: "bottom", stripe: false },
  usages: { label: "Usages", icon: "tw-find", defaultSlot: "bottom", stripe: false },
  callHierarchy: { label: "Hierarchy", icon: "tw-structure", defaultSlot: "bottom", stripe: false },
  pluginView: { label: "Plugin Views", icon: "tw-structure", defaultSlot: "bottom", stripe: false },
  agents: { label: "Agents", icon: "tw-agents", defaultSlot: "right" },
};

export const toolRegistry = signal<Record<ToolId, ToolMeta>>({ ...BUILTINS });

export function toolOrder(): ToolId[] {
  return Object.keys(toolRegistry());
}

export function toolMeta(tool: ToolId): ToolMeta {
  return toolRegistry()[tool] ?? { label: tool, icon: "tw-structure", defaultSlot: "bottom", stripe: false };
}

const builtinSlots = (): Record<ToolId, Slot> =>
  Object.fromEntries(Object.entries(BUILTINS).map(([id, meta]) => [id, meta.defaultSlot]));

const STORAGE_KEY = "atoll.nsh.tools.v1";

export const toolSlots = signal<Record<ToolId, Slot>>(builtinSlots());
export const activeTool = signal<Record<Slot, ToolId | null>>({
  left: "project",
  right: "agents",
  bottom: "terminal",
});
export const slotVisible = signal<Record<Slot, boolean>>({
  left: true,
  right: false,
  bottom: false,
});

export function registerTool(tool: ToolId, meta: ToolMeta): void {
  if (toolRegistry()[tool]) return;
  toolRegistry.set({ ...toolRegistry(), [tool]: meta });
  if (!toolSlots()[tool]) {
    toolSlots.set({ ...toolSlots(), [tool]: meta.defaultSlot });
    if (!activeTool()[meta.defaultSlot] && meta.defaultSlot === "bottom") {
      // Keep the familiar terminal/default active where one exists.
      activeTool.set({ ...activeTool(), [meta.defaultSlot]: tool });
    }
  }
}

export function unregisterTool(tool: ToolId): void {
  if (!toolRegistry()[tool] || BUILTINS[tool]) return;
  const registry = { ...toolRegistry() };
  delete registry[tool];
  toolRegistry.set(registry);
  const slots = { ...toolSlots() };
  const slot = slots[tool];
  delete slots[tool];
  toolSlots.set(slots);
  if (slot && activeTool()[slot] === tool) {
    activeTool.set({
      ...activeTool(),
      [slot]: toolOrder().find((candidate) => slots[candidate] === slot && candidate !== "usages") ?? null,
    });
    if (!activeTool()[slot]) slotVisible.set({ ...slotVisible(), [slot]: false });
  }
}

export function toolsFor(slot: Slot): ToolId[] {
  return toolOrder().filter((tool) => toolSlots()[tool] === slot);
}

export function activeFor(slot: Slot): ToolId | null {
  const current = activeTool()[slot];
  if (current && toolSlots()[current] === slot) return current;
  return toolsFor(slot)[0] ?? null;
}

export function toolActive(tool: ToolId): boolean {
  const slot = toolSlots()[tool];
  return !!slot && slotVisible()[slot] && activeFor(slot) === tool;
}

/** Left stripe top group: every left tool, Git included. */
export function leftTopTools(): ToolId[] {
  return toolsFor("left").filter((tool) => tool !== "history");
}

/** Left stripe bottom group: the bottom tools. Inner views (History, Usages,
 *  the aggregate Plugin Views) use their owner's header. */
export function leftBottomTools(): ToolId[] {
  return toolsFor("bottom").filter((tool) => toolMeta(tool).stripe !== false);
}

/** Tools that get their own stripe button. */
export function stripeTools(slot: Slot): ToolId[] {
  return toolsFor(slot).filter((tool) => toolMeta(tool).stripe !== false);
}

export function showTool(tool: ToolId): void {
  const slot = toolSlots()[tool];
  if (!slot) return;
  activeTool.set({ ...activeTool(), [slot]: tool });
  slotVisible.set({ ...slotVisible(), [slot]: true });
  focusTool(slot);
  if (tool === "terminal") {
    terminalStarted.set(true);
    focusTerminal();
  }
  if (tool === "history" && bottomSize() > 240) bottomHeight.set(220);
  void saveToolLayout();
}

export function hideSlot(slot: Slot): void {
  slotVisible.set({ ...slotVisible(), [slot]: false });
  void saveToolLayout();
}

export function toggleTool(tool: ToolId): void {
  if (toolActive(tool)) {
    hideSlot(toolSlots()[tool]!);
    return;
  }
  showTool(tool);
}

/** Moves a tool window to another slot. If its old slot becomes empty it is
 *  hidden; the target slot opens with the moved tool active. */
export function dockTool(tool: ToolId, slot: Slot): void {
  const previous = toolSlots()[tool];
  if (!previous) return;
  if (previous === slot) {
    showTool(tool);
    return;
  }
  const wasActive = activeFor(previous) === tool;
  const next = { ...toolSlots(), [tool]: slot };
  toolSlots.set(next);

  if (wasActive) {
    const remaining = toolOrder().filter((candidate) => next[candidate] === previous);
    if (remaining.length === 0) {
      activeTool.set({ ...activeTool(), [previous]: null });
      slotVisible.set({ ...slotVisible(), [previous]: false });
    } else {
      activeTool.set({ ...activeTool(), [previous]: remaining[0] });
    }
  }

  activeTool.set({ ...activeTool(), [slot]: tool });
  slotVisible.set({ ...slotVisible(), [slot]: true });
  focusTool(slot);
  if (tool === "terminal") {
    terminalStarted.set(true);
    focusTerminal();
  }
  if (tool === "history" && bottomSize() > 240) bottomHeight.set(220);
  void saveToolLayout();
}

// ---------------------------------------------------------------------------
// Drag a tool-window header to a slot
// ---------------------------------------------------------------------------

export type DockDrag = {
  tool: ToolId;
  startX: number;
  startY: number;
  active: boolean;
  target: Slot | null;
};

export const dockingDrag = signal<DockDrag | null>(null);

export function beginDockDrag(tool: ToolId, page: { x: number; y: number }): void {
  endResize();
  dockingDrag.set({ tool, startX: page.x, startY: page.y, active: false, target: null });
}

/** The dock drop zones, shared by `DockZones` (what is highlighted) and
 *  `targetAt` (where a drop lands). Side zones sit below the top inset; the
 *  bottom zone only spans the middle of the window. */
export const DOCK_GEOMETRY = {
  inset: 8,
  sideTop: 48,
  sideWidth: 0.17,
  sideHeight: 0.72,
  bottomHeight: 0.18,
  bottomSide: 0.18,
};

function targetAt(page: { x: number; y: number }): Slot | null {
  const size = windowSize();
  if (size.width <= 0 || size.height <= 0) return null;
  const { inset, sideTop, sideWidth, sideHeight, bottomHeight, bottomSide } = DOCK_GEOMETRY;
  const bottomTop = size.height - inset - size.height * bottomHeight;
  if (
    page.y >= bottomTop &&
    page.y <= size.height - inset &&
    page.x >= size.width * bottomSide &&
    page.x <= size.width * (1 - bottomSide)
  ) {
    return "bottom";
  }
  const sideBottom = Math.min(sideTop + size.height * sideHeight, size.height - inset);
  if (page.y >= sideTop && page.y <= sideBottom) {
    if (page.x >= inset && page.x <= inset + size.width * sideWidth) return "left";
    if (page.x <= size.width - inset && page.x >= size.width - inset - size.width * sideWidth) return "right";
  }
  return null;
}

export function moveDockDrag(page: { x: number; y: number }): void {
  const drag = dockingDrag();
  if (!drag) return;
  const moved = Math.hypot(page.x - drag.startX, page.y - drag.startY) > 8;
  const active = drag.active || moved;
  dockingDrag.set({ ...drag, active, target: active ? targetAt(page) : null });
}

export function cancelDockDrag(): void {
  dockingDrag.set(null);
}

export function endDockDrag(): void {
  const drag = dockingDrag();
  dockingDrag.set(null);
  if (drag?.active && drag.target) dockTool(drag.tool, drag.target);
}

// ---------------------------------------------------------------------------
// Persistence
// ---------------------------------------------------------------------------

export async function saveToolLayout(): Promise<void> {
  try {
    await Storage.setItem(
      STORAGE_KEY,
      JSON.stringify({ slots: toolSlots(), active: activeTool(), visible: slotVisible() }),
    );
  } catch {
    // A read-only storage must not break docking.
  }
}

let loaded = false;

export async function loadToolLayout(): Promise<void> {
  if (loaded) return;
  loaded = true;
  try {
    const raw = await Storage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        slots?: Record<string, unknown>;
        active?: Record<string, unknown>;
        visible?: Record<string, unknown>;
      };
      const next = builtinSlots();
      for (const tool of toolOrder()) {
        const slot = parsed.slots?.[tool];
        if (slot === "left" || slot === "right" || slot === "bottom") next[tool] = slot;
      }
      toolSlots.set(next);
      const nextActive = { ...activeTool() };
      for (const slot of ["left", "right", "bottom"] as Slot[]) {
        const tool = parsed.active?.[slot];
        if (typeof tool === "string" && toolOrder().includes(tool) && next[tool] === slot) {
          nextActive[slot] = tool;
        }
      }
      activeTool.set(nextActive);
      const nextVisible = { ...slotVisible() };
      for (const slot of ["left", "right", "bottom"] as Slot[]) {
        const visible = parsed.visible?.[slot];
        if (typeof visible === "boolean") nextVisible[slot] = visible;
      }
      slotVisible.set(nextVisible);
    }
  } catch {
    // Keep the defaults on malformed storage.
  }

  const slots = toolSlots();
  const nextActive = { ...activeTool() };
  for (const slot of ["left", "right", "bottom"] as Slot[]) {
    const current = nextActive[slot];
    if (!current || slots[current] !== slot || current === "usages") {
      nextActive[slot] = toolOrder().find((tool) => slots[tool] === slot && tool !== "usages") ?? null;
    }
  }
  activeTool.set(nextActive);
}
