// The agent writes Markdown. nsh text is laid out line by line, so the reply is
// parsed into blocks here (headings, lists, quotes, fenced code) and inline
// markers are dropped: the conversation reads like the agent wrote it, without a
// second text renderer.
export type TableAlign = "left" | "center" | "right";

export type Block =
  | { kind: "p"; text: string }
  | { kind: "h"; level: number; text: string }
  | { kind: "list"; items: Array<{ marker: string; text: string; depth: number }> }
  | { kind: "quote"; text: string }
  | { kind: "code"; lang: string; text: string }
  | { kind: "table"; headers: string[]; align: TableAlign[]; rows: string[][] }
  | { kind: "hr" };

const FENCE = /^\s*(```|~~~)\s*([\w+-]*)\s*$/;
const HEADING = /^(#{1,6})\s+(.*)$/;
const RULE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
const ITEM = /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/;
const QUOTE = /^\s*>\s?(.*)$/;
const TABLE_DELIM = /^:?-+:?$/;

/** Returns true when the character at `index` is preceded by an odd number of backslashes. */
function isEscaped(text: string, index: number): boolean {
  let slashes = 0;
  for (let i = index - 1; i >= 0 && text[i] === "\\"; i--) slashes++;
  return (slashes & 1) === 1;
}

/** Splits one GFM table row into raw cells, ignoring `|` inside inline code spans or `\|`. */
function splitTableRow(line: string): string[] | null {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) return null;

  let start = 0;
  let end = trimmed.length;
  let hasPipe = false;
  if (trimmed[start] === "|") {
    start++;
    hasPipe = true;
  }
  if (end > start && trimmed[end - 1] === "|" && !isEscaped(trimmed, end - 1)) {
    end--;
    hasPipe = true;
  }

  const body = trimmed.slice(start, end);
  const cells: string[] = [];
  let current = "";
  let i = 0;
  while (i < body.length) {
    const ch = body[i]!;
    if (ch === "\\" && body[i + 1] === "|") {
      current += "\\|";
      i += 2;
      continue;
    }
    if (ch === "`") {
      let ticks = 1;
      while (body[i + ticks] === "`") ticks++;
      const delim = "`".repeat(ticks);
      const close = body.indexOf(delim, i + ticks);
      if (close !== -1) {
        current += body.slice(i, close + ticks);
        i = close + ticks;
        continue;
      }
      current += delim;
      i += ticks;
      continue;
    }
    if (ch === "|") {
      hasPipe = true;
      cells.push(current);
      current = "";
      i++;
      continue;
    }
    current += ch;
    i++;
  }
  if (!hasPipe) return null;
  cells.push(current);
  return cells;
}

function parseTableDelimiter(line: string): TableAlign[] | null {
  const cells = splitTableRow(line);
  if (!cells || cells.length === 0) return null;
  const align: TableAlign[] = [];
  for (const raw of cells) {
    const cell = raw.trim();
    if (!TABLE_DELIM.test(cell)) return null;
    const left = cell.startsWith(":");
    const right = cell.endsWith(":");
    align.push(left && right ? "center" : right ? "right" : "left");
  }
  return align;
}

function formatTableCell(raw: string): string {
  const unescaped = raw.trim().replace(/\\\|/g, "|");
  return plainInline(unescaped)
    .replace(/<br\s*\/?>/gi, "\n")
    .split("\n")
    .map((part) => part.trim())
    .join("\n");
}

/** The text without its inline markers: emphasis, code ticks and link targets. */
export function plainInline(text: string): string {
  return text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/(^|[\s(])\*([^*\n]+)\*(?=$|[\s).,;:!?])/g, "$1$2")
    .replace(/(^|[\s(])_([^_\n]+)_(?=$|[\s).,;:!?])/g, "$1$2")
    .replace(/~~([^~]+)~~/g, "$1");
}

/** A reply as blocks; a paragraph's soft-wrapped lines are joined. */
export function parseMarkdown(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (!paragraph.length) return;
    blocks.push({ kind: "p", text: plainInline(paragraph.join(" ").trim()) });
    paragraph = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const fence = FENCE.exec(line);
    if (fence) {
      flush();
      const marker = fence[1];
      const lang = fence[2] ?? "";
      const body: string[] = [];
      for (i++; i < lines.length; i++) {
        const inner = lines[i] ?? "";
        if (inner.trim().startsWith(marker)) break;
        body.push(inner);
      }
      blocks.push({ kind: "code", lang, text: body.join("\n").replace(/\s+$/, "") });
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    if (RULE.test(line)) {
      flush();
      blocks.push({ kind: "hr" });
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      flush();
      blocks.push({ kind: "h", level: (heading[1] ?? "#").length, text: plainInline(heading[2] ?? "") });
      continue;
    }
    const quote = QUOTE.exec(line);
    if (quote) {
      flush();
      blocks.push({ kind: "quote", text: plainInline(quote[1] ?? "") });
      continue;
    }
    const item = ITEM.exec(line);
    if (item) {
      flush();
      const indent = (item[1] ?? "").length;
      const bullet = item[2] ?? "-";
      const marker = /\d/.test(bullet) ? bullet.replace(/[.)]$/, ".") : "•";
      const entry = { marker, text: plainInline(item[3] ?? ""), depth: Math.min(3, Math.floor(indent / 2)) };
      // Consecutive items are one list, so they sit closer than paragraphs.
      const last = blocks[blocks.length - 1];
      if (last?.kind === "list") last.items.push(entry);
      else blocks.push({ kind: "list", items: [entry] });
      continue;
    }
    if (i + 1 < lines.length) {
      const align = parseTableDelimiter(lines[i + 1] ?? "");
      const headerCells = align ? splitTableRow(line) : null;
      if (align && headerCells && headerCells.length === align.length) {
        flush();
        const headers = headerCells.map(formatTableCell);
        const rows: string[][] = [];
        i += 2;
        for (; i < lines.length; i++) {
          const rowLine = lines[i] ?? "";
          if (!rowLine.trim() || FENCE.test(rowLine) || HEADING.test(rowLine) || RULE.test(rowLine) || QUOTE.test(rowLine)) {
            i--;
            break;
          }
          const rawCells = splitTableRow(rowLine);
          if (!rawCells) {
            i--;
            break;
          }
          const row = Array.from({ length: align.length }, (_, col) => formatTableCell(rawCells[col] ?? ""));
          rows.push(row);
        }
        blocks.push({ kind: "table", headers, align, rows });
        continue;
      }
    }
    paragraph.push(line.trim());
  }
  flush();
  return blocks;
}

/** The first line of a reply, for a one-line preview (a collapsed reasoning block). */
export function firstLine(source: string): string {
  const line = source.split("\n").find((candidate) => candidate.trim().length > 0) ?? "";
  return plainInline(line.replace(/^[#>\s-]+/, "")).trim();
}
