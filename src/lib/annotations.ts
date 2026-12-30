import { tokenizeParagraph } from "./words";
import type { Story } from "./schema";

/** content/glossary.json: a word (as written in the stories, vowel marks included) -> its usual meaning. */
export type Glossary = Record<string, string>;

/**
 * Replaces every "~" in a story's word meanings with the shared glossary meaning.
 * Returns the resolved story, or readable errors (a word with no meaning at all is an error).
 */
export function resolveGlosses(story: Story, glossary: Glossary): { story: Story; errors: string[] } {
  const errors: string[] = [];
  const paragraphs = story.paragraphs.map((p, pi) => {
    const { tokens } = tokenizeParagraph(p.ar);
    const gloss = p.gloss.map((g, i) => {
      const t = tokens[i];
      if (!t) return g; // length mismatch is reported by the schema
      if (g !== "~") return g;
      const shared = glossary[t.core];
      if (!shared) {
        errors.push(`${story.id}: paragraph ${pi + 1}, word ${i + 1} "${t.core}" uses "~" but has no entry in content/glossary.json`);
        return "";
      }
      return shared;
    });
    return { ...p, gloss };
  });
  return { story: { ...story, paragraphs }, errors };
}

/** Every word of every story must end up with a usable (non-empty, not just punctuation) meaning. */
export function checkGlossCoverage(story: Story): string[] {
  const errors: string[] = [];
  story.paragraphs.forEach((p, pi) => {
    const { tokens } = tokenizeParagraph(p.ar);
    tokens.forEach((t, i) => {
      const g = (p.gloss[i] ?? "").trim();
      if (!g || g === "~" || !/[A-Za-z0-9]/.test(g)) errors.push(`${story.id}: paragraph ${pi + 1}, word ${i + 1} "${t.core}" has no usable meaning`);
    });
  });
  return errors;
}
