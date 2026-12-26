import { z } from "zod";
import { normalizeArabic, countWords } from "./arabic";
import { stripMarkup, vocabIdsIn } from "./markup";

const slug = z.string().regex(/^[a-z0-9-]+$/, "use lowercase letters, digits and hyphens");
const text = z.string().trim().min(1);

export const vocabSchema = z.object({
  id: slug,
  ar: text, // dictionary-style form shown in the popup (with vowels)
  en: text, // English meaning
  exampleAr: text,
  exampleEn: text,
});

export const comprehensionSchema = z.object({
  id: slug,
  promptAr: text,
  promptEn: text, // hidden hint, revealed on request
  options: z.array(text).min(3).max(4),
  answerIndex: z.number().int().min(0),
  /** Sentence (or part of one) from the story that proves the answer. Checked against the story text. */
  evidence: text,
});

export const storySchema = z
  .object({
    id: slug,
    order: z.number().int().min(1),
    theme: z.enum(["mystery", "funny", "choice", "kindness"]),
    title: z.object({ ar: text, en: text }),
    paragraphs: z.array(z.object({ ar: text, en: text })).min(3).max(7),
    vocab: z.array(vocabSchema).length(5),
    comprehension: z.array(comprehensionSchema).length(2),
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

    s.comprehension.forEach((q, i) => {
      if (q.answerIndex >= q.options.length) add("answerIndex out of range", ["comprehension", i, "answerIndex"]);
      if (new Set(q.options).size !== q.options.length) add("duplicate options", ["comprehension", i, "options"]);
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
export type Vocab = z.infer<typeof vocabSchema>;

export const WORD_RANGE = { min: 100, max: 150 } as const;

/** Soft checks that are not about structure: length of the Arabic text. */
export function lintStory(s: Story): string[] {
  const words = countWords(stripMarkup(s.paragraphs.map((p) => p.ar).join(" ")));
  const out: string[] = [];
  if (words < WORD_RANGE.min || words > WORD_RANGE.max)
    out.push(`${s.id}: ${words} Arabic words (target ${WORD_RANGE.min}-${WORD_RANGE.max})`);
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
