import type { Story, Vocab } from "./schema";
import { normalizeArabic, countWords } from "./arabic";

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

export function buildVocabQuiz(story: Story): MeaningQuestion[] {
  return story.vocab.map((v) => buildMeaningQuestion(v, story.vocab, `${story.id}:${v.id}`));
}

/** Comprehension options are shuffled deterministically so the right answer is not always first. */
export function shuffledComprehension(story: Story) {
  return story.comprehension.map((q) => {
    const order = seededShuffle(
      q.options.map((_, i) => i),
      `${story.id}:${q.id}`,
    );
    return {
      ...q,
      options: order.map((i) => q.options[i]),
      answerIndex: order.indexOf(q.answerIndex),
    };
  });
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
