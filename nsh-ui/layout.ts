// Workbench panel sizes. The tool windows keep the original UI's defaults until
// the user drags their divider; sizes are persisted per device.
import { Storage, signal, windowSize } from "nsh";
import { M } from "./theme";

export const DEFAULT_LEFT = 240;
export const DEFAULT_RIGHT = 300;
export const DEFAULT_BOTTOM = 280;

const MIN_LEFT = 180;
const MIN_RIGHT = 220;
const MIN_BOTTOM = 120;
const MAX_LEFT = 480;
const MAX_RIGHT = 600;
const MAX_BOTTOM = 560;
const MIN_EDITOR_WIDTH = 240;
const MIN_EDITOR_HEIGHT = 220;

const STORAGE_KEY = "atoll.nsh.layout.v1";

export const leftWidth = signal(DEFAULT_LEFT);
export const rightWidth = signal(DEFAULT_RIGHT);
export const bottomHeight = signal(DEFAULT_BOTTOM);

export const DEFAULT_COMMIT_DETAILS = 216;
export const DEFAULT_COMMIT_FILES = 0.44;
export const DEFAULT_DIFF_RATIO = 0.5;
export const commitDetailsHeight = signal(DEFAULT_COMMIT_DETAILS);
export const commitFilesRatio = signal(DEFAULT_COMMIT_FILES);
export const diffPaneRatio = signal(DEFAULT_DIFF_RATIO);
// Editor split (right/down) ratio; persisted like the other splits so a
// resized split survives a reload.
export const DEFAULT_SPLIT_RATIO = 0.5;
export const splitRatio = signal(DEFAULT_SPLIT_RATIO);
export type ResizeSide = "left" | "right" | "bottom";
export const resizing = signal<ResizeSide | null>(null);

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Math.round(value)));
}

/** Clamp a ratio without rounding it to an integer. */
function clampRatio(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** The largest useful size at the current window size: a panel may not eat
 *  the editor (about 36% of the width; bottom leaves 220 px of editor). */
export function maxLeft(): number {
  return Math.max(MIN_LEFT, Math.min(MAX_LEFT, Math.round(windowSize().width * 0.32)));
}

export function maxRight(): number {
  return Math.max(MIN_RIGHT, Math.min(MAX_RIGHT, Math.round(windowSize().width * 0.32)));
}

export function maxBottom(): number {
  const room = windowSize().height - M.titlebar - M.statusbar - M.islandGap - MIN_EDITOR_HEIGHT;
  return Math.max(MIN_BOTTOM, Math.min(MAX_BOTTOM, Math.round(room)));
}

export function leftSize(): number {
  return clamp(leftWidth(), MIN_LEFT, Math.max(MIN_LEFT, Math.min(maxLeft(), windowSize().width - MIN_EDITOR_WIDTH)));
}

export function rightSize(): number {
  return clamp(rightWidth(), MIN_RIGHT, Math.max(MIN_RIGHT, Math.min(maxRight(), windowSize().width - MIN_EDITOR_WIDTH)));
}

export function bottomSize(): number {
  return clamp(bottomHeight(), MIN_BOTTOM, maxBottom());
}

type Drag = {
  side: ResizeSide;
  startX: number;
  startY: number;
  startSize: number;
};

let drag: Drag | null = null;

export function beginResize(side: ResizeSide, page: { x: number; y: number }): void {
  const startSize = side === "left" ? leftSize() : side === "right" ? rightSize() : bottomSize();
  drag = { side, startX: page.x, startY: page.y, startSize };
  resizing.set(side);
}

export function moveResize(page: { x: number; y: number }): void {
  if (!drag) return;
  if (drag.side === "left") {
    leftWidth.set(clamp(drag.startSize + page.x - drag.startX, MIN_LEFT, maxLeft()));
    return;
  }
  if (drag.side === "right") {
    rightWidth.set(clamp(drag.startSize + drag.startX - page.x, MIN_RIGHT, maxRight()));
    return;
  }
  bottomHeight.set(clamp(drag.startSize + drag.startY - page.y, MIN_BOTTOM, maxBottom()));
}

export function endResize(): void {
  if (!drag) return;
  drag = null;
  resizing.set(null);
  void saveLayout();
}

export function resetSize(side: ResizeSide): void {
  if (side === "left") leftWidth.set(DEFAULT_LEFT);
  else if (side === "right") rightWidth.set(DEFAULT_RIGHT);
  else bottomHeight.set(DEFAULT_BOTTOM);
  void saveLayout();
}

export async function saveLayout(): Promise<void> {
  try {
    await Storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        left: leftSize(),
        right: rightSize(),
        bottom: bottomSize(),
        commitDetails: commitDetailsHeight(),
        commitFiles: commitFilesRatio(),
        diffRatio: diffPaneRatio(),
        splitRatio: splitRatio(),
      }),
    );
  } catch {
    // Layout is a preference; a read-only storage must not break the workbench.
  }
}

let loaded = false;

export async function loadLayout(): Promise<void> {
  if (loaded) return;
  loaded = true;
  try {
    const raw = await Storage.getItem(STORAGE_KEY);
    if (!raw) return;
    const value = JSON.parse(raw) as {
      left?: unknown;
      right?: unknown;
      bottom?: unknown;
      commitDetails?: unknown;
      commitFiles?: unknown;
      diffRatio?: unknown;
      splitRatio?: unknown;
    };
    if (typeof value.left === "number" && Number.isFinite(value.left)) leftWidth.set(value.left);
    if (typeof value.right === "number" && Number.isFinite(value.right)) rightWidth.set(value.right);
    if (typeof value.bottom === "number" && Number.isFinite(value.bottom)) bottomHeight.set(value.bottom);
    if (typeof value.commitDetails === "number" && Number.isFinite(value.commitDetails)) {
      commitDetailsHeight.set(clamp(value.commitDetails, 140, 560));
    }
    if (typeof value.commitFiles === "number" && Number.isFinite(value.commitFiles)) {
      commitFilesRatio.set(clampRatio(value.commitFiles, 0.24, 0.68));
    }
    if (typeof value.diffRatio === "number" && Number.isFinite(value.diffRatio)) {
      diffPaneRatio.set(clampRatio(value.diffRatio, 0.25, 0.75));
    }
    if (typeof value.splitRatio === "number" && Number.isFinite(value.splitRatio)) {
      splitRatio.set(clampRatio(value.splitRatio, 0.25, 0.75));
    }
  } catch {
    // Ignore missing or malformed layout preferences.
  }
}
