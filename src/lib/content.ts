import fs from "node:fs";
import path from "node:path";
import { storySchema, lintStory, checkCollection, type Story } from "./schema";
import { resolveGlosses, checkGlossCoverage, type Glossary } from "./annotations";

export const STORIES_DIR = path.join(/*turbopackIgnore: true*/ process.cwd(), "content", "stories");

export const GLOSSARY_FILE = path.join(/*turbopackIgnore: true*/ process.cwd(), "content", "glossary.json");

function loadGlossary(file: string, errors: string[]): Glossary {
  if (!fs.existsSync(/*turbopackIgnore: true*/ file)) return {};
  try {
    const g = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ file, "utf8")) as Glossary;
    for (const [k, v] of Object.entries(g)) if (typeof v !== "string" || !v.trim()) errors.push(`glossary.json: "${k}" has an empty meaning`);
    return g;
  } catch (e) {
    errors.push(`glossary.json: invalid JSON (${(e as Error).message})`);
    return {};
  }
}

export type LoadResult = { stories: Story[]; errors: string[]; warnings: string[] };

/**
 * Reads every content/stories/*.json (files starting with "_" are ignored),
 * validates them, and returns them sorted by `order`.
 * Adding a batch = dropping more JSON files in that folder with the next order numbers.
 */
export function loadStoriesFromDir(dir: string = STORIES_DIR, glossaryFile?: string): LoadResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const stories: Story[] = [];
  const glossary = loadGlossary(glossaryFile ?? (dir === STORIES_DIR ? GLOSSARY_FILE : path.join(path.dirname(dir), "glossary.json")), errors);

  const files = fs
    .readdirSync(/*turbopackIgnore: true*/ dir)
    .filter((f) => f.endsWith(".json") && !f.startsWith("_"))
    .sort();

  for (const file of files) {
    let raw: unknown;
    try {
      raw = JSON.parse(fs.readFileSync(path.join(/*turbopackIgnore: true*/ dir, file), "utf8"));
    } catch (e) {
      errors.push(`${file}: invalid JSON (${(e as Error).message})`);
      continue;
    }
    const parsed = storySchema.safeParse(raw);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        errors.push(`${file}: ${issue.path.join(".") || "(root)"}: ${issue.message}`);
      }
      continue;
    }
    const resolved = resolveGlosses(parsed.data, glossary);
    const gaps = [...resolved.errors, ...checkGlossCoverage(resolved.story)];
    if (gaps.length) {
      errors.push(...gaps.map((g) => `${file}: ${g}`));
      continue;
    }
    stories.push(resolved.story);
    warnings.push(...lintStory(resolved.story).map((w) => `${file}: ${w}`));
  }

  errors.push(...checkCollection(stories));
  stories.sort((a, b) => a.order - b.order);
  return { stories, errors, warnings };
}

let memo: Story[] | null = null;

/** Parsed once per server instance. Throws with a readable message if content is invalid. */
export function getAllStories(): Story[] {
  if (memo) return memo;
  const { stories, errors } = loadStoriesFromDir();
  if (errors.length) throw new Error("Story content is invalid:\n" + errors.join("\n"));
  memo = stories;
  return stories;
}
