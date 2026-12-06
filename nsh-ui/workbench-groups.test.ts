import { test, expect } from "nsh/test";
import {
  activeIndex,
  activePane,
  closeTabAt,
  editorGroups,
  moveTabToPane,
  openAgentTab,
  openInOppositePane,
  paneIndex,
  selectPaneTab,
  splitEditor,
  splitMode,
  tabs,
  unsplitEditor,
  type Tab,
} from "./workbench";

function docTab(doc: number): Tab {
  return {
    kind: "doc",
    doc,
    path: `/tmp/doc-${doc}.ts`,
    name: `doc-${doc}.ts`,
    text: "",
    sentText: "",
    savedText: "",
    version: 0,
    language: "typescript",
    encoding: "UTF-8",
    lineEnding: "LF",
    readOnly: false,
    dirty: false,
    task: null,
  };
}

function reset(count = 2): void {
  unsplitEditor();
  tabs.set(Array.from({ length: count }, (_, index) => docTab(index + 1)));
  selectPaneTab("primary", 0);
}

test("splitting clones the active tab and keeps independent active tabs", () => {
  reset();
  selectPaneTab("primary", 1);
  splitEditor("right");
  expect(splitMode()).toBe("right");
  expect(editorGroups().primary.keys).toEqual(["doc:1", "doc:2"]);
  expect(editorGroups().primary.activeKey).toBe("doc:2");
  expect(editorGroups().secondary.keys).toEqual(["doc:2"]);
  expect(editorGroups().secondary.activeKey).toBe("doc:2");
  expect(activePane()).toBe("secondary");
  expect(activeIndex()).toBe(1);

  selectPaneTab("primary", 0);
  expect(editorGroups().primary.activeKey).toBe("doc:1");
  expect(editorGroups().secondary.activeKey).toBe("doc:2");
  expect(activeIndex()).toBe(0);
  expect(paneIndex("secondary")).toBe(1);

  selectPaneTab("secondary", 1);
  expect(activeIndex()).toBe(1);
  expect(editorGroups().primary.activeKey).toBe("doc:1");
});

test("closing a duplicated tab leaves the other group's copy open", async () => {
  reset();
  selectPaneTab("primary", 0);
  splitEditor("right");
  openInOppositePane(1, "primary");
  expect(editorGroups().secondary.keys).toEqual(["doc:1", "doc:2"]);
  expect(editorGroups().secondary.activeKey).toBe("doc:2");
  await closeTabAt(0, false, "secondary");
  expect(tabs().length).toBe(2);
  expect(editorGroups().primary.keys).toEqual(["doc:1", "doc:2"]);
  expect(editorGroups().secondary.keys).toEqual(["doc:2"]);
  expect(tabs()[0].doc).toBe(1);
});

test("unsplit merges both groups and keeps the focused tab", () => {
  reset();
  selectPaneTab("primary", 0);
  splitEditor("right");
  openInOppositePane(1, "primary");
  selectPaneTab("secondary", 1);
  unsplitEditor();
  expect(splitMode()).toBe("none");
  expect(activePane()).toBe("primary");
  expect(editorGroups().primary.keys).toEqual(["doc:1", "doc:2"]);
  expect(editorGroups().secondary.keys).toEqual([]);
  expect(editorGroups().secondary.activeKey).toBeNull();
  expect(editorGroups().primary.activeKey).toBe("doc:2");
  expect(activeIndex()).toBe(1);
});

test("moving without a split leaves the other tab in the primary group", () => {
  reset();
  moveTabToPane(0, "secondary");
  expect(splitMode()).toBe("right");
  expect(editorGroups().primary.keys).toEqual(["doc:2"]);
  expect(editorGroups().primary.activeKey).toBe("doc:2");
  expect(editorGroups().secondary.keys).toEqual(["doc:1"]);
  expect(editorGroups().secondary.activeKey).toBe("doc:1");
  expect(activePane()).toBe("secondary");
  expect(activeIndex()).toBe(0);

  moveTabToPane(0, "primary");
  expect(editorGroups().primary.keys).toEqual(["doc:1", "doc:2"]);
  expect(editorGroups().primary.activeKey).toBe("doc:1");
  expect(editorGroups().secondary.keys).toEqual([]);
  expect(splitMode()).toBe("none");
  expect(activePane()).toBe("primary");
  expect(activeIndex()).toBe(0);
});

test("agent tabs join only the focused group and survive closing a sibling", async () => {
  reset();
  splitEditor("down");
  openAgentTab("task-1", "Agent 1");
  expect(editorGroups().secondary.keys).toEqual(["doc:1", "agent:task-1"]);
  expect(editorGroups().secondary.activeKey).toBe("agent:task-1");
  expect(activeIndex()).toBe(tabs().findIndex((tab) => tab.kind === "agent"));
  await closeTabAt(0, false, "secondary");
  expect(tabs().some((tab) => tab.kind === "agent" && tab.task === "task-1")).toBe(true);
  expect(editorGroups().primary.keys).toEqual(["doc:1", "doc:2"]);
  expect(editorGroups().secondary.keys).toEqual(["agent:task-1"]);
  expect(editorGroups().secondary.activeKey).toBe("agent:task-1");
});

test("closing a tab that only the secondary group owns keeps the split", async () => {
  reset();
  splitEditor("right");
  openAgentTab("task-2", "Agent 2");
  expect(editorGroups().secondary.keys).toEqual(["doc:1", "agent:task-2"]);
  await closeTabAt(2, false, "secondary");
  expect(tabs().map((tab) => tab.doc)).toEqual([1, 2]);
  expect(splitMode()).toBe("right");
  expect(editorGroups().primary.keys).toEqual(["doc:1", "doc:2"]);
  expect(editorGroups().secondary.keys).toEqual(["doc:1"]);
  expect(editorGroups().secondary.activeKey).toBe("doc:1");
});

test("closing the last secondary tab merges back to one group", async () => {
  reset();
  moveTabToPane(1, "secondary");
  expect(editorGroups().primary.keys).toEqual(["doc:1"]);
  expect(editorGroups().secondary.keys).toEqual(["doc:2"]);
  await closeTabAt(1, false, "secondary");
  expect(tabs().map((tab) => tab.doc)).toEqual([1]);
  expect(splitMode()).toBe("none");
  expect(editorGroups().primary.keys).toEqual(["doc:1"]);
  expect(editorGroups().primary.activeKey).toBe("doc:1");
  expect(editorGroups().secondary.keys).toEqual([]);
  expect(activeIndex()).toBe(0);
});

test("closing the final tab clears both groups", async () => {
  reset(1);
  splitEditor("right");
  expect(editorGroups().secondary.keys).toEqual(["doc:1"]);
  await closeTabAt(0);
  expect(tabs()).toEqual([]);
  expect(splitMode()).toBe("none");
  expect(activePane()).toBe("primary");
  expect(editorGroups().primary.keys).toEqual([]);
  expect(editorGroups().secondary.keys).toEqual([]);
  expect(activeIndex()).toBe(-1);
});
