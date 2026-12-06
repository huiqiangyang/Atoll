// The commit workspace replaces the editor island while a commit is selected
// in the bottom Git History list.
import { signal } from "nsh";
import { diffPaneRatio } from "./layout";

export const commitViewOpen = signal(false);

export function openCommitView(): void {
  diffPaneRatio.set(0.5);
  commitViewOpen.set(true);
}

export function closeCommitView(): void {
  commitViewOpen.set(false);
}
