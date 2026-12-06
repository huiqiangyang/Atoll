// Core editor commands bound only while the editor has the focus. They take
// precedence over the editor's own defaults so the workbench follows IDEA.
import type { EditorCommand } from "nsh/base";
import { editorRuntime } from "./workbench";

export type EditingBinding = {
  label: string;
  command: EditorCommand;
  key: string;
  alternate?: string;
  macKey?: string;
  macAlternate?: string;
};

export const EDITING_BINDINGS: EditingBinding[] = [
  { label: "Duplicate Line or Selection", command: "duplicateLinesDown", key: "mod+d" },
  { label: "Delete Line", command: "deleteLine", key: "mod+y", macKey: "mod+backspace" },
  { label: "Comment / Uncomment", command: "toggleComment", key: "mod+/" },
  { label: "Expand Selection", command: "expandSelection", key: "mod+w", macKey: "alt+up" },
  { label: "Shrink Selection", command: "shrinkSelection", key: "mod+shift+w", macKey: "alt+down" },
  { label: "Move Line Up", command: "moveLinesUp", key: "alt+shift+up" },
  { label: "Move Line Down", command: "moveLinesDown", key: "alt+shift+down" },
  { label: "Next Occurrence", command: "selectNextOccurrence", key: "alt+j", macKey: "ctrl+g" },
  { label: "Previous Occurrence", command: "selectPreviousOccurrence", key: "alt+shift+j", macKey: "ctrl+shift+g" },
  { label: "Select All Occurrences", command: "selectAllOccurrences", key: "mod+alt+shift+j", macKey: "ctrl+mod+g" },
];

export function runEditing(command: EditorCommand): void {
  editorRuntime.ref?.run(command);
}
