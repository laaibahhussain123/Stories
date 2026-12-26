import { describe, it, expect } from "vitest";
import { normalizeArabic, matchAnswer, countWords } from "@/lib/arabic";
import { parseMarkup, stripMarkup } from "@/lib/markup";
import { buildVocabQuestions, buildCompQuestions, analyzeOpenAnswer } from "@/lib/quiz";
import { loadStoriesFromDir } from "@/lib/content";

const accepted = ["السَّيِّد كَمَال", "كَمَال", "اسْمُهُ كَمَال"];

describe("answer matching", () => {
  it("ignores vowel marks", () => expect(matchAnswer("السيد كمال", accepted).correct).toBe(true));
  it("ignores punctuation and extra whitespace", () => expect(matchAnswer("  السيد   كمال ! ", accepted).correct).toBe(true));
  it("accepts authored variants", () => expect(matchAnswer("كمال", accepted).correct).toBe(true));
  it("treats alef/ya/ta marbuta spellings as the same", () => {
    expect(normalizeArabic("إسلام")).toBe(normalizeArabic("اسلام"));
    expect(normalizeArabic("مدينة")).toBe(normalizeArabic("مدينه"));
    expect(normalizeArabic("على")).toBe(normalizeArabic("علي"));
  });
  it("rejects wrong and empty answers", () => {
    expect(matchAnswer("سامي", accepted).correct).toBe(false);
    expect(matchAnswer("   ", accepted).correct).toBe(false);
  });
  it("converts Arabic-Indic digits", () => expect(normalizeArabic("٥")).toBe("5"));
  it("counts words", () => expect(countWords("كَانَ الرَّجُل، خَجْلَان!")).toBe(3));
});

describe("markup", () => {
  it("parses vocab marks", () => {
    const segs = parseMarkup("كل [[a|يختفي]] هنا");
    expect(segs.map((s) => s.type)).toEqual(["text", "vocab", "text"]);
    expect(stripMarkup("كل [[a|يختفي]] هنا")).toBe("كل يختفي هنا");
  });
});

describe("quiz building and scoring data", () => {
  const { stories, errors } = loadStoriesFromDir();
  it("loads valid content", () => expect(errors).toEqual([]));
  it("every vocab question has exactly one correct option, in a stable order", () => {
    for (const s of stories) {
      const a = buildVocabQuestions(s);
      expect(a).toEqual(buildVocabQuestions(s));
      expect(a).toHaveLength(5);
      for (const q of a) {
        const src = s.vocabQuiz.find((x) => x.id === q.id)!;
        const word = s.vocab.find((v) => v.id === q.vocabId)!;
        expect(q.options[q.answerIndex]).toBe(src.correct ?? word.exampleEn);
        expect(new Set(q.options).size).toBe(4);
      }
    }
  });
  it("comprehension answers keep pointing at the authored correct text", () => {
    for (const s of stories) {
      buildCompQuestions(s).forEach((q, i) => {
        expect(q.options[q.answerIndex]).toBe(s.comprehension[i].correct);
        expect(q.options).toHaveLength(4);
      });
    }
  });
  it("open-answer feedback is text-only and never claims to grade speech", () => {
    const s = stories[0];
    const fb = analyzeOpenAnswer("hello", s);
    expect(fb.notes.join(" ")).toMatch(/Arabic/);
    expect(analyzeOpenAnswer("", s).isEmpty).toBe(true);
  });
});
