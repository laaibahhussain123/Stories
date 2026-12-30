/**
 * Word-level view of a story paragraph: tokens, sentence boundaries and which tokens are featured vocabulary.
 * Pure functions, shared by the app, the validator and the tests.
 *
 * A token is a whitespace-separated chunk of the original Arabic text. It keeps its attached punctuation
 * (« » . ، ! ؟ …) so the text can be rendered exactly as written; `core` is the same chunk without
 * leading/trailing punctuation (vowel marks stay).
 */

const MARK = /\[\[([a-z0-9-]+)\|([^\]]+)\]\]/g;
const EDGE_PUNCT = "«»\"'“”‘’()\\[\\].,;:!?،؛؟…\\-–—";
const EDGE = new RegExp(`^[${EDGE_PUNCT}]+|[${EDGE_PUNCT}]+$`, "g");
const SENTENCE_END = /[.!?؟]["»”’)]*$/;

export type Token = {
  raw: string;
  /** Punctuation before / after the word itself ("«" and ".»" for «word.»). raw === pre + word + post. */
  pre: string;
  word: string;
  post: string;
  /** The word without punctuation, Unicode-normalised: the key for lookups. */
  core: string;
  /** Whitespace that followed this token in the source ("" for the last one). */
  sep: string;
  /** 0-based sentence number within the paragraph. */
  sentence: number;
  /** Set when this token is one of the five featured vocabulary words. */
  vocabId?: string;
};

export type ParagraphWords = {
  plain: string;
  tokens: Token[];
  sentenceCount: number;
  /** Featured vocab marks that span more than one word (a content error). */
  badMarks: string[];
};

const SPLIT = new RegExp(`^([${EDGE_PUNCT}]*)(.*?)([${EDGE_PUNCT}]*)$`, "su");

export function coreOf(raw: string): string {
  return raw.replace(EDGE, "").normalize("NFC");
}

function splitPunct(raw: string): { pre: string; word: string; post: string } {
  const m = raw.match(SPLIT);
  return m ? { pre: m[1], word: m[2], post: m[3] } : { pre: "", word: raw, post: "" };
}

export function endsSentence(raw: string): boolean {
  return SENTENCE_END.test(raw);
}

export function tokenizeParagraph(markup: string): ParagraphWords {
  // Build the plain text and remember where each featured word sits in it.
  let plain = "";
  let last = 0;
  const ranges: { start: number; end: number; id: string; text: string }[] = [];
  for (const m of markup.matchAll(MARK)) {
    const at = m.index ?? 0;
    plain += markup.slice(last, at);
    ranges.push({ start: plain.length, end: plain.length + m[2].length, id: m[1], text: m[2] });
    plain += m[2];
    last = at + m[0].length;
  }
  plain += markup.slice(last);

  const tokens: Token[] = [];
  const spans: { start: number; end: number }[] = [];
  const re = /\S+/g;
  let sentence = 0;
  for (const m of plain.matchAll(re)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    const next = plain.slice(end).match(/^\s*/)?.[0] ?? "";
    const t: Token = { raw: m[0], ...splitPunct(m[0]), core: coreOf(m[0]), sep: next, sentence };
    tokens.push(t);
    spans.push({ start, end });
    if (endsSentence(m[0])) sentence++;
  }
  // `sentence` counts finished sentences; a trailing unterminated chunk counts as one more.
  const sentenceCount = sentence + (tokens.length > 0 && !endsSentence(tokens[tokens.length - 1].raw) ? 1 : 0);

  const badMarks: string[] = [];
  for (const r of ranges) {
    const hit = tokens.filter((_, i) => spans[i].start < r.end && spans[i].end > r.start);
    // A featured word may carry an attached prefix (وَ، بِ، ال…) but must sit inside exactly one token.
    if (hit.length !== 1 || !hit[0].core.includes(coreOf(r.text))) badMarks.push(r.text);
    for (const t of hit) t.vocabId = r.id;
  }
  return { plain, tokens, sentenceCount, badMarks };
}

/** Arabic text of one sentence of a paragraph, with its original punctuation and spacing. */
export function sentenceText(words: ParagraphWords, sentence: number): string {
  return words.tokens
    .filter((t) => t.sentence === sentence)
    .map((t, i, a) => t.raw + (i < a.length - 1 ? t.sep : ""))
    .join("");
}
