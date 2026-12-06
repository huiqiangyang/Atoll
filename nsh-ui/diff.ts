// A focused review view for Git changes: both the index and the working tree,
// as aligned text pairs rendered by the shared DiffRows component. It replaces
// the editor island while open; the tabs stay alive underneath so closing the
// diff returns to the editor.
import { signal } from "nsh";
import { errorText, rpc } from "./rpc";
import { relativePath, vcsFileStatus } from "./workbench";
import { closeDiffState, diffView } from "./diff-state";
import { closeCommitView } from "./commit-view-state";
import { diffPaneRatio } from "./layout";

export type { DiffViewState } from "./diff-state";

export type DiffSection = "unstaged" | "staged";
export type DiffMode = "inline" | "side";

export type DiffSide = {
  label: string;
  oldLabel: string;
  newLabel: string;
  oldText: string;
  newText: string;
  oldExists: boolean;
  newExists: boolean;
  binary: boolean;
  available: boolean;
};

export type DiffSides = {
  path: string;
  unstaged: DiffSide;
  staged: DiffSide;
};

export const diffMode = signal<DiffMode>("side");
export const diffSection = signal<DiffSection>("unstaged");
export const diffSides = signal<DiffSides | null>(null);

let requestSeq = 0;

function section(label: string, text: string): string {
  const body = text.trimEnd();
  return body ? `=== ${label} ===\n${body}` : "";
}

function isBinaryText(text: string | null): boolean {
  return typeof text === "string" && text.includes("\0");
}

function statusHas(path: string, section: DiffSection): boolean {
  const status = vcsFileStatus()[path];
  if (!status) return false;
  const kind = section === "staged" ? status.staged : status.unstaged;
  return kind !== null && kind !== "ignored";
}

export function activeSide(): DiffSide | null {
  const sides = diffSides();
  if (!sides) return null;
  return diffSection() === "staged" ? sides.staged : sides.unstaged;
}

export function bothSections(): boolean {
  const sides = diffSides();
  return !!sides && sides.staged.available && sides.unstaged.available;
}

/** Loads staged and unstaged unified diffs (and the two text pairs for the
 *  side-by-side view) for `path`; `staged` orders the section the row came
 *  from first and is kept for refreshes. */
export async function openDiff(
  path: string,
  staged = false,
  options: { preserveSection?: boolean } = {},
): Promise<void> {
  const seq = ++requestSeq;
  closeCommitView();
  const previous = diffView();
  const preserved = !!options.preserveSection && previous?.path === path;
  if (previous?.path !== path) diffPaneRatio.set(0.5);
  if (!preserved) diffSection.set(staged ? "staged" : "unstaged");
  diffView.set({
    path,
    title: relativePath(path),
    text: "",
    staged,
    loading: true,
    error: "",
  });
  diffSides.set(null);
  try {
    const [unstaged, stagedText, indexText, workingText, headText, stagedInfo] = await Promise.all([
      rpc.invoke<string>("vcs_diff_text", { path, staged: false }).catch(() => ""),
      rpc.invoke<string>("vcs_diff_text", { path, staged: true }).catch(() => ""),
      rpc.invoke<string | null>("vcs_file_at", { path, rev: ":0" }).catch(() => null),
      rpc.invoke<string>("fs_read_text", { path }).catch(() => null),
      rpc.invoke<string | null>("vcs_file_at", { path, rev: "HEAD" }).catch(() => null),
      rpc
        .invoke<{ text: string; version: string } | null>("vcs_staged_text", { path })
        .catch(() => null),
    ]);
    if (seq !== requestSeq) return;

    const indexValue = indexText ?? "";
    const workingValue = workingText ?? "";
    const headValue = headText ?? "";
    const stagedValue = stagedInfo?.text ?? "";
    const unstagedBinary = isBinaryText(indexText) || isBinaryText(workingText);
    const stagedBinary = isBinaryText(headText) || isBinaryText(stagedInfo?.text ?? null);
    const unstagedChanged = indexValue !== workingValue;
    const stagedChanged = headValue !== stagedValue;

    const unstagedSide: DiffSide = {
      label: "Unstaged",
      oldLabel: "Index",
      newLabel: "Working tree",
      oldText: indexValue,
      newText: workingValue,
      oldExists: indexText !== null,
      newExists: workingText !== null,
      binary: unstagedBinary,
      available:
        statusHas(path, "unstaged") ||
        !!unstaged.trim() ||
        unstagedChanged ||
        unstagedBinary,
    };
    const stagedSide: DiffSide = {
      label: "Staged",
      oldLabel: "HEAD",
      newLabel: "Index",
      oldText: headValue,
      newText: stagedValue,
      oldExists: headText !== null,
      newExists: stagedInfo !== null,
      binary: stagedBinary,
      available:
        statusHas(path, "staged") ||
        !!stagedText.trim() ||
        stagedChanged ||
        stagedBinary,
    };

    let selected: DiffSection = preserved
      ? diffSection()
      : staged
        ? "staged"
        : "unstaged";
    if (selected === "staged" && !stagedSide.available && unstagedSide.available) selected = "unstaged";
    if (selected === "unstaged" && !unstagedSide.available && stagedSide.available) selected = "staged";
    diffSection.set(selected);

    const stagedSection = section("Staged", stagedText);
    const unstagedSection = section("Unstaged", unstaged);
    const parts =
      selected === "staged"
        ? [stagedSection, unstagedSection]
        : [unstagedSection, stagedSection];
    let text = parts.filter(Boolean).join("\n\n");
    if (!text) {
      text =
        unstagedBinary || stagedBinary
          ? "No textual diff for this binary file."
          : "No textual changes for this file.";
    }

    diffSides.set({ path, unstaged: unstagedSide, staged: stagedSide });
    diffView.set({
      path,
      title: relativePath(path),
      text,
      staged: selected === "staged",
      loading: false,
      error: "",
    });
  } catch (error) {
    if (seq !== requestSeq) return;
    diffView.set({
      path,
      title: relativePath(path),
      text: "",
      staged,
      loading: false,
      error: errorText(error),
    });
  }
}

export function closeDiff(): void {
  requestSeq++;
  diffSides.set(null);
  closeDiffState();
}

/** Re-loads the open diff after a stage/unstage/commit so the review stays in
 *  step with the change lists. No-op when the editor is not showing a diff. */
export function refreshDiff(): void {
  const current = diffView();
  if (current) void openDiff(current.path, current.staged, { preserveSection: true });
}
