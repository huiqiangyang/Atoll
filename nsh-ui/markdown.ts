// The agent writes Markdown. nsh text is laid out line by line, so the reply is
// parsed into blocks here (headings, lists, quotes, fenced code) and inline
// markers are dropped: the conversation reads like the agent wrote it, without a
// second text renderer.
export type Block =
  | { kind: "p"; text: string }
  | { kind: "h"; level: number; text: string }
  | { kind: "list"; items: Array<{ marker: string; text: string; depth: number }> }
  | { kind: "quote"; text: string }
  | { kind: "code"; lang: string; text: string }
  | { kind: "hr" };

const FENCE = /^\s*(```|~~~)\s*([\w+-]*)\s*$/;
const HEADING = /^(#{1,6})\s+(.*)$/;
const RULE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
const ITEM = /^(\s*)([-*+]|\d{1,3}[.)])\s+(.*)$/;
const QUOTE = /^\s*>\s?(.*)$/;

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
