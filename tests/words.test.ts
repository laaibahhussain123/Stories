import { describe, it, expect } from "vitest";
import { tokenizeParagraph, sentenceText } from "@/lib/words";
import { stripMarkup } from "@/lib/markup";
import { loadStoriesFromDir } from "@/lib/content";
import { buildVocabQuestions, buildCompQuestions, buildPronItems, compareText } from "@/lib/quiz";
import { pickArabicVoice } from "@/lib/tts";

const { stories, errors } = loadStoriesFromDir();

describe("words and sentences", () => {
  it("rebuilds the original text exactly from the tokens (words, vowel marks, punctuation, spacing)", () => {
    for (const s of stories)
      for (const p of s.paragraphs) {
        const w = tokenizeParagraph(p.ar);
        const rebuilt = w.tokens.map((t) => t.pre + t.word + t.post + t.sep).join("");
        expect(rebuilt).toBe(stripMarkup(p.ar).replace(/^\s+/, ""));
      }
  });
  it("splits attached punctuation from the word", () => {
    const w = tokenizeParagraph("قَالَ: «أَهْلًا!» ثُمَّ ذَهَبَ.");
    expect(w.tokens.map((t) => t.core)).toEqual(["قَالَ", "أَهْلًا", "ثُمَّ", "ذَهَبَ"]);
    expect(w.tokens[1].pre).toBe("«");
    expect(w.sentenceCount).toBe(2);
    expect(sentenceText(w, 1)).toBe("ثُمَّ ذَهَبَ.");
  });
  it("keeps a featured word that has an attached prefix inside one token", () => {
    const w = tokenizeParagraph("وَ[[knock|طَرَقَتْ]] بَابًا");
    expect(w.badMarks).toEqual([]);
    expect(w.tokens[0].vocabId).toBe("knock");
    expect(w.tokens[1].vocabId).toBeUndefined();
  });
});

describe("every word in every story has a usable meaning", () => {
  it("content loads and validates", () => expect(errors).toEqual([]));
  it("14 stories, with a meaning for each of their words and a translation for each sentence", () => {
    expect(stories).toHaveLength(14);
    let n = 0;
    for (const s of stories)
      for (const p of s.paragraphs) {
        const w = tokenizeParagraph(p.ar);
        expect(p.gloss).toHaveLength(w.tokens.length);
        expect(p.sentencesEn).toHaveLength(w.sentenceCount);
        for (const g of p.gloss) {
          expect(g).not.toBe("~"); // resolved from the glossary
          expect(g).toMatch(/[A-Za-z0-9]/);
          n++;
        }
      }
    expect(n).toBeGreaterThan(1300);
  });
  it("every featured word is flagged in the text and its meaning agrees with the vocab list", () => {
    for (const s of stories) {
      const seen = new Set<string>();
      for (const p of s.paragraphs) tokenizeParagraph(p.ar).tokens.forEach((t) => t.vocabId && seen.add(t.vocabId));
      expect([...seen].sort()).toEqual(s.vocab.map((v) => v.id).sort());
    }
  });
});

describe("authored tests", () => {
  it("vocabulary options are never reused anywhere in a story's test", () => {
    for (const s of stories) {
      const all = buildVocabQuestions(s).flatMap((q) => q.options.map((o) => o.toLowerCase()));
      expect(new Set(all).size).toBe(all.length);
    }
  });
  it("the right answer is spread across positions, not parked in one slot", () => {
    const counts = [0, 0, 0, 0];
    let total = 0;
    for (const s of stories)
      for (const q of [...buildVocabQuestions(s), ...buildCompQuestions(s)]) (counts[q.answerIndex]++, total++);
    for (const c of counts) expect(c / total).toBeGreaterThan(0.15);
  });
  it("comprehension answers are not systematically the longest option", () => {
    let longest = 0;
    let total = 0;
    for (const s of stories)
      for (const q of s.comprehension) {
        total++;
        if (q.correct.length > Math.max(...q.distractors.map((d) => d.length))) longest++;
      }
    expect(longest / total).toBeLessThan(0.5);
  });
  it("pronunciation items come from the story: five words and one short phrase", () => {
    for (const s of stories) {
      const items = buildPronItems(s);
      expect(items).toHaveLength(6);
      expect(items.filter((i) => i.kind === "phrase")).toHaveLength(1);
    }
  });
  it("text match compares words and ignores vowel marks", () => {
    expect(compareText("الخُبْز", "الخبز").status).toBe("match");
    expect(compareText("ذَهَبَ الوَلَد", "ذهب").status).toBe("partial");
    expect(compareText("ذَهَبَ", "كتاب").status).toBe("differs");
  });
});

describe("arabic voice choice", () => {
  it("prefers ar-SA, accepts other ar variants, and returns null when there is none", () => {
    expect(pickArabicVoice([{ lang: "en-US" }, { lang: "ar-EG" }, { lang: "ar-SA" }])?.lang).toBe("ar-SA");
    expect(pickArabicVoice([{ lang: "en-US" }, { lang: "ar_AE" }])?.lang).toBe("ar_AE");
    expect(pickArabicVoice([{ lang: "en-US" }, { lang: "fr-FR" }])).toBeNull();
  });
});
