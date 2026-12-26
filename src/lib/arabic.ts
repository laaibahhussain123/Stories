/**
 * Arabic text helpers: normalisation for answer matching and word counting.
 * Pure functions, safe on server and client.
 */

// Harakat (fatha, damma, kasra, sukun, shadda, tanwin...), dagger alef, Quranic marks, tatweel.
const DIACRITICS = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
// Arabic and Latin punctuation, quotes, dashes, brackets.
const PUNCTUATION = /[\u060C\u061B\u061F\u066A-\u066D\u06D4.,;:!?'"“”‘’«»()\[\]{}\-–—_…/\\|*]/g;

const ARABIC_INDIC = "٠١٢٣٤٥٦٧٨٩";
const EXT_ARABIC_INDIC = "۰۱۲۳۴۵۶۷۸۹";

export function normalizeArabic(input: string): string {
  let s = input.normalize("NFKC");
  s = s.replace(/[٠-٩]/g, (d) => String(ARABIC_INDIC.indexOf(d)));
  s = s.replace(/[۰-۹]/g, (d) => String(EXT_ARABIC_INDIC.indexOf(d)));
  s = s.replace(DIACRITICS, "");
  s = s.replace(/[\u0622\u0623\u0625\u0671]/g, "\u0627"); // آ أ إ ٱ -> ا
  s = s.replace(/\u0649/g, "\u064A"); // ى -> ي
  s = s.replace(/\u0629/g, "\u0647"); // ة -> ه
  s = s.replace(/\u0624/g, "\u0648"); // ؤ -> و
  s = s.replace(/\u0626/g, "\u064A"); // ئ -> ي
  s = s.replace(PUNCTUATION, " ");
  s = s.replace(/\s+/g, " ").trim();
  return s;
}

export type MatchResult = { correct: boolean; normalizedInput: string };

/** Exact match after normalisation against any authored accepted variant. */
export function matchAnswer(input: string, accepted: readonly string[]): MatchResult {
  const normalizedInput = normalizeArabic(input);
  const correct =
    normalizedInput.length > 0 && accepted.some((a) => normalizeArabic(a) === normalizedInput);
  return { correct, normalizedInput };
}

/** Counts Arabic words (whitespace separated tokens containing at least one letter). */
export function countWords(text: string): number {
  return text
    .split(/\s+/)
    .map((t) => t.replace(PUNCTUATION, ""))
    .filter((t) => t.length > 0).length;
}
