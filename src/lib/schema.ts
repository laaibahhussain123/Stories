import { z } from "zod";
import { normalizeArabic, countWords } from "./arabic";
import { stripMarkup, vocabIdsIn } from "./markup";
import { tokenizeParagraph } from "./words";
import { PALETTE_IDS } from "./palettes";

const slug = z.string().regex(/^[a-z0-9-]+$/, "use lowercase letters, digits and hyphens");
const text = z.string().trim().min(1);

export const vocabSchema = z.object({
  id: slug,
  ar: text, // dictionary-style form shown in the popup (with vowels)
  en: text, // English meaning
  exampleAr: text,
  exampleEn: text,
});

/** A story paragraph with a meaning for every word and an English translation for every sentence. */
export const paragraphSchema = z.object({
  ar: text, // Arabic with [[vocabId|word]] marks around the five featured words
  en: text,
  /**
   * One entry per whitespace-separated word of `ar`, in order: the word's meaning in this sentence.
   * "~" means "use the shared meaning from content/glossary.json" (same word, same meaning).
   */
  gloss: z.array(text).min(1),
  /** English translation of each sentence of `ar` (sentences end at . ! ? ؟). */
  sentencesEn: z.array(text).min(1),
});

/** Vocabulary question. Options are shuffled in the app; the correct answer is stored separately. */
export const vocabQuestionSchema = z.object({
  id: slug,
  vocabId: slug,
  /** meaning: "What does this word mean in this sentence?". usage: "Which English sentence matches this Arabic sentence?" */
  type: z.enum(["meaning", "usage"]),
  /** Required for "meaning". For "usage" it defaults to the vocab entry's exampleEn. */
  correct: text.optional(),
  distractors: z.array(text).length(3),
});

export const comprehensionSchema = z.object({
  id: slug,
  promptAr: text,
  promptEn: text, // hidden hint, revealed on request
  correct: text,
  distractors: z.array(text).length(3),
  /** Sentence (or part of one) from the story that proves the answer. Checked against the story text. */
  evidence: text,
});

/**
 * Optional look of a story. All fields are optional: no `visual` = neutral palette + a text cover.
 *   "visual": { "palette": "lavender-sun", "cover": "/covers/my-story.svg", "coverAlt": "A yellow taxi passing a minaret" }
 * `cover` is a file under public/ (svg, png, jpg or webp). A cover needs `coverAlt` so screen readers can describe it.
 */
export const visualSchema = z
  .object({
    palette: z.enum(PALETTE_IDS).optional(),
    cover: z.string().regex(/^\/covers\/[a-z0-9][a-z0-9._-]*\.(svg|png|jpe?g|webp)$/, "use a path like /covers/my-story.svg").optional(),
    coverAlt: text.optional(),
  })
  .refine((v) => !v.cover || !!v.coverAlt, { message: "a cover needs coverAlt (a short description of the picture)", path: ["coverAlt"] });

export const storySchema = z
  .object({
    id: slug,
    order: z.number().int().min(1),
    theme: z.enum(["mystery", "funny", "choice", "kindness"]),
    visual: visualSchema.optional(),
    title: z.object({ ar: text, en: text }),
    paragraphs: z.array(paragraphSchema).min(3).max(7),
    vocab: z.array(vocabSchema).length(5),
    vocabQuiz: z.array(vocabQuestionSchema).length(5),
    comprehension: z.array(comprehensionSchema).length(3),
    exercises: z.object({
      /** A fact that can be checked against authored variants. */
      fact: z.object({
        promptAr: text,
        promptEn: text,
        accepted: z.array(text).min(1),
        display: text, // the expected answer shown after a miss
        evidence: text,
      }),
      /** One-sentence response with an authored example, no auto-grading. */
      open: z.object({ promptAr: text, promptEn: text, exampleAr: text, exampleEn: text }),
    }),
  })
  .superRefine((s, ctx) => {
    const add = (message: string, path: (string | number)[] = []) =>
      ctx.addIssue({ code: "custom", message, path });

    const fullAr = s.paragraphs.map((p) => p.ar).join("\n");
    const plainNorm = normalizeArabic(stripMarkup(fullAr));

    // Every vocab word is marked in the text, and every mark points at a real vocab entry.
    const ids = new Set(s.vocab.map((v) => v.id));
    if (ids.size !== s.vocab.length) add("duplicate vocab ids", ["vocab"]);
    const marked = new Set(vocabIdsIn(fullAr));
    for (const id of ids) if (!marked.has(id)) add(`vocab "${id}" is not marked in the story text`, ["vocab"]);
    for (const id of marked) if (!ids.has(id)) add(`mark [[${id}|…]] has no vocab entry`, ["paragraphs"]);

    // Words and sentences: every word has a meaning slot, every sentence a translation.
    s.paragraphs.forEach((p, i) => {
      const w = tokenizeParagraph(p.ar);
      if (p.gloss.length !== w.tokens.length)
        add(`paragraph ${i + 1}: ${p.gloss.length} word meanings for ${w.tokens.length} words`, ["paragraphs", i, "gloss"]);
      if (p.sentencesEn.length !== w.sentenceCount)
        add(`paragraph ${i + 1}: ${p.sentencesEn.length} sentence translations for ${w.sentenceCount} sentences`, ["paragraphs", i, "sentencesEn"]);
      for (const m of w.badMarks) add(`paragraph ${i + 1}: featured word "${m}" must sit inside a single word`, ["paragraphs", i, "ar"]);
    });

    // Vocabulary quiz: one question per featured word, every option unique across the whole test.
    const seenOptions = new Map<string, string>();
    const vocabById = new Map(s.vocab.map((v) => [v.id, v]));
    const seenWords = new Set<string>();
    s.vocabQuiz.forEach((q, i) => {
      const v = vocabById.get(q.vocabId);
      if (!v) return add(`vocabQuiz "${q.id}" points at unknown vocab "${q.vocabId}"`, ["vocabQuiz", i, "vocabId"]);
      if (seenWords.has(q.vocabId)) add(`vocab "${q.vocabId}" has two questions`, ["vocabQuiz", i, "vocabId"]);
      seenWords.add(q.vocabId);
      if (q.type === "meaning" && !q.correct) add("meaning questions need a `correct` answer", ["vocabQuiz", i, "correct"]);
      const options = [q.correct ?? v.exampleEn, ...q.distractors];
      options.forEach((o) => {
        const key = o.trim().toLowerCase();
        const prev = seenOptions.get(key);
        if (prev) add(`option "${o}" appears in both "${prev}" and "${q.id}": every question needs its own options`, ["vocabQuiz", i]);
        seenOptions.set(key, q.id);
      });
    });

    const compIds = new Set<string>();
    s.comprehension.forEach((q, i) => {
      if (compIds.has(q.id)) add("duplicate comprehension id", ["comprehension", i, "id"]);
      compIds.add(q.id);
      const options = [q.correct, ...q.distractors].map((o) => o.trim());
      if (new Set(options).size !== options.length) add("duplicate options", ["comprehension", i]);
      if (!plainNorm.includes(normalizeArabic(q.evidence)))
        add(`evidence not found verbatim in story: "${q.evidence}"`, ["comprehension", i, "evidence"]);
    });

    const f = s.exercises.fact;
    if (!plainNorm.includes(normalizeArabic(f.evidence)))
      add(`fact evidence not found in story: "${f.evidence}"`, ["exercises", "fact", "evidence"]);
    if (!f.accepted.some((a) => normalizeArabic(a) === normalizeArabic(f.display)))
      add("fact.display must also be one of the accepted variants", ["exercises", "fact", "display"]);
  });

export type Story = z.infer<typeof storySchema>;
export type Visual = z.infer<typeof visualSchema>;
export type Vocab = z.infer<typeof vocabSchema>;

export const WORD_RANGE = { min: 100, max: 150 } as const;

/** Soft checks that are not about structure: length of the Arabic text. */
export function lintStory(s: Story): string[] {
  const words = countWords(stripMarkup(s.paragraphs.map((p) => p.ar).join(" ")));
  const out: string[] = [];
  if (words < WORD_RANGE.min || words > WORD_RANGE.max)
    out.push(`${s.id}: ${words} Arabic words (target ${WORD_RANGE.min}-${WORD_RANGE.max})`);
  // A correct answer that is clearly the longest option is a giveaway.
  for (const q of s.comprehension) {
    const lens = q.distractors.map((d) => d.length);
    if (q.correct.length > Math.max(...lens) * 1.5) out.push(`${s.id}: "${q.id}" correct answer is much longer than the others`);
    if (q.correct.length < Math.min(...lens) / 1.5) out.push(`${s.id}: "${q.id}" correct answer is much shorter than the others`);
  }
  return out;
}

export function wordCount(s: Story): number {
  return countWords(stripMarkup(s.paragraphs.map((p) => p.ar).join(" ")));
}

/** Cross-file checks: unique ids, orders 1..N with no gaps. */
export function checkCollection(stories: Story[]): string[] {
  const errs: string[] = [];
  const ids = new Set<string>();
  stories.forEach((s) => {
    if (ids.has(s.id)) errs.push(`duplicate story id "${s.id}"`);
    ids.add(s.id);
  });
  const sorted = [...stories].sort((a, b) => a.order - b.order);
  sorted.forEach((s, i) => {
    if (s.order !== i + 1) errs.push(`story orders must run 1..N with no gaps; "${s.id}" has order ${s.order}, expected ${i + 1}`);
  });
  return errs;
}
