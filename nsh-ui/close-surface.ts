// Command+W closes the current surface, not only an editor tab: an open dialog
// or palette first, then diff/commit review, then the focused tab or split.
import {
  activeIndex,
  activePane,
  activeTab,
  cancelPaletteRequest,
  closeTabAt,
  newEntryOpen,
  paletteOpen,
  pendingClose,
  splitMode,
  unsplitEditor,
  welcome,
} from "./workbench";
import { requestCloseSettings, settingsOpen } from "./settings";
import { closeTaskCenter, taskCenterOpen } from "./task-center";
import { closeReplaceInFiles, replaceOpen } from "./replace";
import { blame, cancelDiscard, closeBlame, discardTarget } from "./git";
import { closeDiff } from "./diff";
import { diffView } from "./diff-state";
import { commitViewOpen } from "./commit-view-state";
import { closeCommitDetails } from "./git";
import { cancelRename, closeCodeActions, codeActionMenu, renamePreview, renameState } from "./lsp-refactor";
import { closeUsages, usagesState } from "./usages";
import { hideSlot, slotVisible, toolSlots } from "./tools";
import { focusEditor, focusedToolSlot, focusRegion } from "./focus-region";
import { dismissMissingServer, missingServerPrompt } from "./lsp-tools";

export function closeSurface(): void {
  if (pendingClose()) {
    pendingClose.set(null);
    return;
  }
  if (missingServerPrompt()) {
    dismissMissingServer();
    return;
  }
  if (codeActionMenu()) {
    closeCodeActions();
    return;
  }
  if (renameState() || renamePreview()) {
    cancelRename();
    return;
  }
  if (usagesState()) {
    closeUsages();
    hideSlot(toolSlots().usages);
    return;
  }
  if (paletteOpen()) {
    paletteOpen.set(false);
    cancelPaletteRequest();
    return;
  }
  if (taskCenterOpen()) {
    closeTaskCenter();
    return;
  }
  if (settingsOpen()) {
    requestCloseSettings();
    return;
  }
  if (replaceOpen()) {
    closeReplaceInFiles();
    return;
  }
  if (newEntryOpen()) {
    newEntryOpen.set(false);
    return;
  }
  if (welcome()) {
    welcome.set(false);
    return;
  }
  if (discardTarget()) {
    cancelDiscard();
    return;
  }
  if (blame()) {
    closeBlame();
    return;
  }
  if (commitViewOpen()) {
    closeCommitDetails();
    return;
  }
  if (diffView()) {
    closeDiff();
    return;
  }
  // A focused tool window owns Mod+W before the editor tab beneath it does.
  if (focusRegion() === "tool") {
    const slot = focusedToolSlot();
    if (slot && slotVisible()[slot]) {
      hideSlot(slot);
      focusEditor();
      return;
    }
  }
  if (activeTab()) {
    void closeTabAt(activeIndex(), false, splitMode() !== "none" ? activePane() : undefined);
    return;
  }
  if (splitMode() !== "none") unsplitEditor();
}
