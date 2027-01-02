import { expect, test } from "nsh/test";
import { parseMarkdown } from "./markdown";

test("parses standard GFM table with alignments and inline formatting", () => {
  const md = [
    "Summary:",
    "| File | Status | Count |",
    "| :--- | :---: | ---: |",
    "| `a.ts` | **done** | 12 |",
    "| [b.ts](file:///b.ts) | _wip_ | 3 |",
    "",
    "After table.",
  ].join("\n");

  expect(parseMarkdown(md)).toEqual([
    { kind: "p", text: "Summary:" },
    {
      kind: "table",
      headers: ["File", "Status", "Count"],
      align: ["left", "center", "right"],
      rows: [
        ["a.ts", "done", "12"],
        ["b.ts", "wip", "3"],
      ],
    },
    { kind: "p", text: "After table." },
  ]);
});

test("supports tables without outer pipes, escaped pipes, inline code pipes and <br>", () => {
  const md = [
    "Type | Meaning | Notes",
    "--- | :---: | ---",
    "`string | number` | union | a \\| b",
    "multi | line | first<br>second<br/>third",
  ].join("\n");

  expect(parseMarkdown(md)).toEqual([
    {
      kind: "table",
      headers: ["Type", "Meaning", "Notes"],
      align: ["left", "center", "left"],
      rows: [
        ["string | number", "union", "a | b"],
        ["multi", "line", "first\nsecond\nthird"],
      ],
    },
  ]);
});

test("pads short rows, truncates extra cells, and supports header-only streaming tables", () => {
  const md = [
    "| A | B | C |",
    "| - | - | - |",
    "| 1 |",
    "| 1 | 2 | 3 | 4 |",
    "",
    "| Streaming | Col |",
    "| --- | --- |",
  ].join("\n");

  expect(parseMarkdown(md)).toEqual([
    {
      kind: "table",
      headers: ["A", "B", "C"],
      align: ["left", "left", "left"],
      rows: [
        ["1", "", ""],
        ["1", "2", "3"],
      ],
    },
    {
      kind: "table",
      headers: ["Streaming", "Col"],
      align: ["left", "left"],
      rows: [],
    },
  ]);
});

test("does not mistake horizontal rules, mismatched columns, or code-span pipes for tables", () => {
  const md = [
    "Heading text",
    "---",
    "",
    "| A | B |",
    "| --- |",
    "",
    "`a | b`",
    "---",
  ].join("\n");

  expect(parseMarkdown(md)).toEqual([
    { kind: "p", text: "Heading text" },
    { kind: "hr" },
    { kind: "p", text: "| A | B | | --- |" },
    { kind: "p", text: "a | b" },
    { kind: "hr" },
  ]);
});

test("ends table before immediately following non-table blocks", () => {
  const md = [
    "| K | V |",
    "| --- | --- |",
    "| x | 1 |",
    "## Next",
    "Paragraph",
  ].join("\n");

  expect(parseMarkdown(md)).toEqual([
    {
      kind: "table",
      headers: ["K", "V"],
      align: ["left", "left"],
      rows: [["x", "1"]],
    },
    { kind: "h", level: 2, text: "Next" },
    { kind: "p", text: "Paragraph" },
  ]);
});
