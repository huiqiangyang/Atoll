// Which surface the keyboard belongs to. A tool window can own Mod+W just like
// the editor; the close-surface chain uses this shared state instead of each
// panel guessing from its own controls.
import { signal } from "nsh";

export type FocusRegion = "editor" | "tool";
export const focusRegion = signal<FocusRegion>("editor");
export const focusedToolSlot = signal<"left" | "right" | "bottom" | null>(null);

export function focusEditor(): void {
  focusRegion.set("editor");
  focusedToolSlot.set(null);
}

export function focusTool(slot: "left" | "right" | "bottom"): void {
  focusRegion.set("tool");
  focusedToolSlot.set(slot);
}
