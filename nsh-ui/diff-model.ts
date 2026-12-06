// Line diff + hunk grouping for the custom diff renderer. Rows are already
// paired for side-by-side display and carry the changed character range for
// intra-line highlighting.
export type DiffOp = {
  kind: "equal" | "del" | "ins";
  text: string;
  oldNo: number | null;
  newNo: number | null;
};

export type DiffCell = {
  no: number;
  text: string;
  sign: " " | "-" | "+";
  kind: "equal" | "del" | "ins";
  changed?: [number, number] | null;
};

export type DiffRow =
  | { kind: "hunk"; header: string }
  | { kind: "line"; left: DiffCell | null; right: DiffCell | null };

export type DiffModel = {
  rows: DiffRow[];
  additions: number;
  deletions: number;
};

const MAX_LCS_CELLS = 4_000_000;

function lines(text: string): string[] {
  const value = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const list = value.split("\n");
  if (list.length > 0 && list[list.length - 1] === "") list.pop();
  return list;
}

function fallbackOps(a: string[], b: string[]): DiffOp[] {
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix++;
  }
  const ops: DiffOp[] = [];
  for (let i = 0; i < prefix; i++) ops.push({ kind: "equal", text: a[i], oldNo: i + 1, newNo: i + 1 });
  for (let i = prefix; i < a.length - suffix; i++) ops.push({ kind: "del", text: a[i], oldNo: i + 1, newNo: null });
  for (let i = prefix; i < b.length - suffix; i++) ops.push({ kind: "ins", text: b[i], oldNo: null, newNo: i + 1 });
  for (let i = 0; i < suffix; i++) {
    const ai = a.length - suffix + i;
    const bi = b.length - suffix + i;
    ops.push({ kind: "equal", text: a[ai], oldNo: ai + 1, newNo: bi + 1 });
  }
  return ops;
}

function diffOps(a: string[], b: string[]): DiffOp[] {
  const n = a.length;
  const m = b.length;
  if (n === 0) return b.map((text, i) => ({ kind: "ins", text, oldNo: null, newNo: i + 1 }));
  if (m === 0) return a.map((text, i) => ({ kind: "del", text, oldNo: i + 1, newNo: null }));
  if (n * m > MAX_LCS_CELLS) return fallbackOps(a, b);

  const width = m + 1;
  const dp = new Uint32Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i * width + j] =
        a[i] === b[j]
          ? 1 + dp[(i + 1) * width + j + 1]
          : Math.max(dp[(i + 1) * width + j], dp[i * width + j + 1]);
    }
  }
  const ops: DiffOp[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      ops.push({ kind: "equal", text: a[i], oldNo: i + 1, newNo: j + 1 });
      i++;
      j++;
    } else if (dp[(i + 1) * width + j] >= dp[i * width + j + 1]) {
      ops.push({ kind: "del", text: a[i], oldNo: i + 1, newNo: null });
      i++;
    } else {
      ops.push({ kind: "ins", text: b[j], oldNo: null, newNo: j + 1 });
      j++;
    }
  }
  while (i < n) ops.push({ kind: "del", text: a[i], oldNo: i + 1, newNo: null }), i++;
  while (j < m) ops.push({ kind: "ins", text: b[j], oldNo: null, newNo: j + 1 }), j++;
  return ops;
}

function changedParts(a: string, b: string): { left: [number, number]; right: [number, number] } | null {
  if (a === b) return null;
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix++;
  let suffix = 0;
  while (
    suffix < a.length - prefix &&
    suffix < b.length - prefix &&
    a[a.length - 1 - suffix] === b[b.length - 1 - suffix]
  ) {
    suffix++;
  }
  return {
    left: [prefix, a.length - suffix],
    right: [prefix, b.length - suffix],
  };
}

function equalRow(op: DiffOp): DiffRow {
  return {
    kind: "line",
    left: { no: op.oldNo!, text: op.text, sign: " ", kind: "equal" },
    right: { no: op.newNo!, text: op.text, sign: " ", kind: "equal" },
  };
}

function changeRows(ops: DiffOp[], start: number, end: number): DiffRow[] {
  const rows: DiffRow[] = [];
  let i = start;
  while (i < end) {
    const op = ops[i];
    if (op.kind === "equal") {
      rows.push(equalRow(op));
      i++;
      continue;
    }
    const dels: DiffOp[] = [];
    const ins: DiffOp[] = [];
    while (i < end && ops[i].kind === "del") dels.push(ops[i++]);
    while (i < end && ops[i].kind === "ins") ins.push(ops[i++]);
    const count = Math.max(dels.length, ins.length);
    for (let k = 0; k < count; k++) {
      const left = dels[k];
      const right = ins[k];
      const changed = left && right ? changedParts(left.text, right.text) : null;
      rows.push({
        kind: "line",
        left: left
          ? {
              no: left.oldNo!,
              text: left.text,
              sign: "-",
              kind: "del",
              changed: changed?.left ?? null,
            }
          : null,
        right: right
          ? {
              no: right.newNo!,
              text: right.text,
              sign: "+",
              kind: "ins",
              changed: changed?.right ?? null,
            }
          : null,
      });
    }
  }
  return rows;
}

function hunkHeader(ops: DiffOp[], start: number, end: number): string {
  let oldStart = 0;
  let newStart = 0;
  let oldCount = 0;
  let newCount = 0;
  let first = true;
  for (let i = start; i < end; i++) {
    const op = ops[i];
    if (op.oldNo !== null) {
      if (first) oldStart = op.oldNo;
      oldCount++;
    }
    if (op.newNo !== null) {
      if (first) newStart = op.newNo;
      newCount++;
    }
    first = false;
  }
  const oldPart = oldCount === 0 ? `${Math.max(1, oldStart)},0` : `${oldStart},${oldCount}`;
  const newPart = newCount === 0 ? `${Math.max(1, newStart)},0` : `${newStart},${newCount}`;
  return `@@ -${oldPart} +${newPart} @@`;
}

export function buildDiffModel(oldText: string, newText: string, context = 3): DiffModel {
  const oldLines = lines(oldText);
  const newLines = lines(newText);
  const ops = diffOps(oldLines, newLines);
  const additions = ops.filter((op) => op.kind === "ins").length;
  const deletions = ops.filter((op) => op.kind === "del").length;
  if (ops.every((op) => op.kind === "equal")) {
    return { rows: [], additions, deletions };
  }

  const ranges: [number, number][] = [];
  for (let i = 0; i < ops.length; i++) {
    if (ops[i].kind === "equal") continue;
    const start = Math.max(0, i - context);
    const end = Math.min(ops.length, i + context + 1);
    const last = ranges[ranges.length - 1];
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else ranges.push([start, end]);
    i = end - 1;
  }

  const rows: DiffRow[] = [];
  for (const [start, end] of ranges) {
    rows.push({ kind: "hunk", header: hunkHeader(ops, start, end) });
    rows.push(...changeRows(ops, start, end));
  }
  return { rows, additions, deletions };
}
