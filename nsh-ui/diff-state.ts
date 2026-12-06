// The diff viewer's mounted state. Kept separate from diff.ts so the
// workbench can dismiss a diff when a document is opened without importing
// the diff loader (which itself reads the workbench's project state).
import { signal } from "nsh";

export type DiffViewState = {
  path: string;
  title: string;
  text: string;
  staged: boolean;
  loading: boolean;
  error: string;
};

export const diffView = signal<DiffViewState | null>(null);

export function closeDiffState(): void {
  diffView.set(null);
}
