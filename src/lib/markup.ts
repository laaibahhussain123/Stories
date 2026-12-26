/**
 * Story text marks tappable vocabulary as [[vocabId|text as it appears]].
 * Everything outside the marks is plain text.
 */
export type Segment = { type: "text"; text: string } | { type: "vocab"; id: string; text: string };

const MARK = /\[\[([a-z0-9-]+)\|([^\]]+)\]\]/g;

export function parseMarkup(input: string): Segment[] {
  const out: Segment[] = [];
  let last = 0;
  for (const m of input.matchAll(MARK)) {
    const start = m.index ?? 0;
    if (start > last) out.push({ type: "text", text: input.slice(last, start) });
    out.push({ type: "vocab", id: m[1], text: m[2] });
    last = start + m[0].length;
  }
  if (last < input.length) out.push({ type: "text", text: input.slice(last) });
  return out;
}

export function stripMarkup(input: string): string {
  return input.replace(MARK, (_m, _id, text) => text);
}

export function vocabIdsIn(input: string): string[] {
  return [...input.matchAll(MARK)].map((m) => m[1]);
}
