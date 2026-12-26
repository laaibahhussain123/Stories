import type { Story, Vocab } from "./schema";
import { normalizeArabic, countWords } from "./arabic";
import { tokenizeParagraph, sentenceText } from "./words";

/** Small deterministic PRNG so server and client render the same option order. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function seededShuffle<T>(items: readonly T[], seed: string): T[] {
  const rand = mulberry32(hash(seed));
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export type MeaningQuestion = {
  vocabId: string;
  promptAr: string;
  options: string[]; // English meanings
  answerIndex: number;
};

/** Pick the English meaning for an Arabic word. Distractors come from `pool` (other words' meanings). */
export function buildMeaningQuestion(word: Vocab, pool: readonly Vocab[], seed: string): MeaningQuestion {
  const others = seededShuffle(
    pool.filter((v) => v.id !== word.id && v.en !== word.en),
    seed + ":d",
  ).slice(0, 3);
  const options = seededShuffle([word.en, ...others.map((o) => o.en)], seed + ":o");
  return { vocabId: word.id, promptAr: word.ar, options, answerIndex: options.indexOf(word.en) };
}

export type McqQuestion = {
  id: string;
  options: string[];
  answerIndex: number;
};

export type VocabQuestion = McqQuestion & {
  kind: "meaning" | "usage";
  vocabId: string;
  /** The Arabic shown to the learner: the story sentence (meaning) or the example sentence (usage). */
  stemAr: string;
  /** The word to highlight inside the stem (meaning questions only). */
  focus?: string;
  promptEn: string;
  /** Shown after answering. */
  translationEn: string;
  word: { ar: string; en: string };
};

/**
 * Vocabulary test, built from content that was written and checked ahead of time.
 * Option order is a fixed shuffle per question, so the right answer is not always in the same slot.
 */
export function buildVocabQuestions(story: Story): VocabQuestion[] {
  return story.vocabQuiz.map((q) => {
    const word = story.vocab.find((v) => v.id === q.vocabId)!;
    const correct = q.correct ?? word.exampleEn;
    const options = seededShuffle([correct, ...q.distractors], `${story.id}:${q.id}`);
    const base = { id: q.id, options, answerIndex: options.indexOf(correct), vocabId: q.vocabId, word: { ar: word.ar, en: word.en } };
    if (q.type === "usage") {
      return { ...base, kind: "usage" as const, stemAr: word.exampleAr, promptEn: "Which English sentence matches this Arabic sentence?", translationEn: word.exampleEn };
    }
    const found = findSentenceWith(story, q.vocabId);
    return {
      ...base,
      kind: "meaning" as const,
      stemAr: found?.sentenceAr ?? word.exampleAr,
      focus: found?.focus,
      promptEn: "What does the highlighted word mean in this sentence?",
      translationEn: found?.sentenceEn ?? word.exampleEn,
    };
  });
}

/** The story sentence that contains a featured word, plus that word as it appears there. */
export function findSentenceWith(story: Story, vocabId: string) {
  for (const p of story.paragraphs) {
    const w = tokenizeParagraph(p.ar);
    const t = w.tokens.find((x) => x.vocabId === vocabId);
    if (t) return { sentenceAr: sentenceText(w, t.sentence), sentenceEn: p.sentencesEn[t.sentence], focus: t.word };
  }
  return null;
}

export type CompQuestion = McqQuestion & { promptAr: string; promptEn: string; evidence: string };

export function buildCompQuestions(story: Story): CompQuestion[] {
  return story.comprehension.map((q) => {
    const options = seededShuffle([q.correct, ...q.distractors], `${story.id}:${q.id}`);
    return { id: q.id, promptAr: q.promptAr, promptEn: q.promptEn, evidence: q.evidence, options, answerIndex: options.indexOf(q.correct) };
  });
}

export type PronItem = { id: string; kind: "word" | "phrase"; ar: string; en: string };

/** Pronunciation practice: the five featured words and one short phrase, all taken from the story data. */
export function buildPronItems(story: Story): PronItem[] {
  const words: PronItem[] = story.vocab.map((v) => ({ id: `w-${v.id}`, kind: "word", ar: v.ar, en: v.en }));
  const shortest = [...story.vocab].sort((a, b) => countWords(a.exampleAr) - countWords(b.exampleAr))[0];
  return [...words, { id: `p-${shortest.id}`, kind: "phrase", ar: shortest.exampleAr, en: shortest.exampleEn }];
}

export type TextMatch = { status: "match" | "partial" | "differs"; matched: number; total: number };

/**
 * Compares what the browser heard with the expected text. This is a text comparison only:
 * it says nothing about how good the pronunciation was.
 */
export function compareText(expected: string, heard: string): TextMatch {
  const exp = normalizeArabic(expected).split(" ").filter(Boolean);
  const got = new Set(normalizeArabic(heard).split(" ").filter(Boolean));
  const matched = exp.filter((w) => got.has(w)).length;
  const exact = normalizeArabic(expected) === normalizeArabic(heard);
  const status = exact || (exp.length > 0 && matched === exp.length) ? "match" : matched * 2 >= exp.length && matched > 0 ? "partial" : "differs";
  return { status, matched, total: exp.length };
}

export type OpenFeedback = {
  isEmpty: boolean;
  arabicLetterShare: number; // 0..1 of letters that are Arabic
  words: number;
  usedVocab: string[]; // story words that appear in the response
  notes: string[];
};

/**
 * Objective feedback on the submitted text only. It says nothing about pronunciation or fluency.
 */
export function analyzeOpenAnswer(text: string, story: Story): OpenFeedback {
  const trimmed = text.trim();
  const arabic = (trimmed.match(/[\u0600-\u06FF]/g) ?? []).length;
  const latin = (trimmed.match(/[A-Za-z]/g) ?? []).length;
  const share = arabic + latin === 0 ? 0 : arabic / (arabic + latin);
  const words = countWords(trimmed);
  const norm = normalizeArabic(trimmed);
  const usedVocab = story.vocab
    .filter((v) => {
      const base = normalizeArabic(v.ar);
      return base.length > 1 && norm.includes(base);
    })
    .map((v) => v.ar);

  const notes: string[] = [];
  if (!trimmed) notes.push("Nothing was submitted yet.");
  else {
    if (share < 0.8) notes.push("This has a lot of non-Arabic letters. Try writing the whole sentence in Arabic.");
    if (words < 3) notes.push("Very short. Try a full sentence with a verb.");
    if (words > 25) notes.push("Long for one sentence. Try splitting it into two.");
    if (usedVocab.length) notes.push(`You used ${usedVocab.length} word${usedVocab.length > 1 ? "s" : ""} from this story. Nice.`);
    else notes.push("Tip: try reusing one of today's five words.");
  }
  return { isEmpty: !trimmed, arabicLetterShare: share, words, usedVocab, notes };
}
