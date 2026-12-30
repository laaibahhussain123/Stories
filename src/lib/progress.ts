"use client";

/**
 * Per-device progress (v1): stored in localStorage, no sign-in.
 *
 * Shape is intentionally account-ready: everything is keyed by stable ids
 * (story id, vocab id) and the blob carries a `version` and a `deviceId`.
 * Later, optional accounts can upload this blob and merge by key + timestamps.
 */
import { useSyncExternalStore } from "react";
import { normalizeArabic } from "./arabic";

const KEY = "kahani:v1";

/** One finished attempt at one of the three tests. They are kept apart on purpose. */
export type QuizResult = { score: number; total: number; skipped: number; at: string };
export type QuizKind = "vocab" | "comp" | "pron";

export type StoryProgress = {
  attempts: number;
  completedAt?: string;
  vocabScore?: number; // legacy (single combined quiz), out of 5
  compScore?: number; // legacy, out of 2
  fact?: "correct" | "self" | "missed";
  lastQuizAt?: string;
  /** Latest result of each separate test. */
  results?: Partial<Record<QuizKind, QuizResult>>;
};

/** A word the learner saved. Per-device, like the rest of the progress. */
export type DictionaryEntry = {
  id: string;
  ar: string; // the word, with vowel marks
  meaning: string;
  sentenceAr: string;
  sentenceEn: string;
  storyId: string;
  featured: boolean;
  addedAt: string;
};

export type MissedWord = {
  key: string; // `${storyId}:${vocabId}`
  storyId: string;
  vocabId: string;
  ar: string;
  en: string;
  exampleAr: string;
  exampleEn: string;
  missCount: number;
  streak: number; // consecutive correct answers in Review
  lastMissedAt: string;
};

export type Progress = {
  version: 1;
  deviceId: string;
  stories: Record<string, StoryProgress>;
  missed: Record<string, MissedWord>;
  /** Added after v1 shipped: older saved data simply has no dictionary yet. */
  dictionary: DictionaryEntry[];
};

export const EMPTY_PROGRESS: Progress = { version: 1, deviceId: "", stories: {}, missed: {}, dictionary: [] };
/** Correct answers in a row (in Review) before a word leaves the list. */
export const MASTER_STREAK = 2;

let cache: Progress | null = null;
const listeners = new Set<() => void>();

function load(): Progress {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return EMPTY_PROGRESS;
    const p = JSON.parse(raw) as Progress;
    if (p && p.version === 1 && typeof p.stories === "object" && typeof p.missed === "object") {
      return { ...p, dictionary: Array.isArray(p.dictionary) ? p.dictionary : [] };
    }
  } catch {
    /* storage blocked or corrupt: start fresh in memory */
  }
  return EMPTY_PROGRESS;
}

function getSnapshot(): Progress {
  if (!cache) cache = load();
  return cache;
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) {
      cache = null;
      cb();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

function commit(update: (p: Progress) => Progress) {
  const prev = getSnapshot();
  const next = update({ ...prev, deviceId: prev.deviceId || crypto.randomUUID() });
  cache = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* private mode / quota: progress lives for this session only */
  }
  listeners.forEach((l) => l());
}

export function useProgress(): Progress {
  return useSyncExternalStore(subscribe, getSnapshot, () => EMPTY_PROGRESS);
}

export function recordMiss(w: Omit<MissedWord, "key" | "missCount" | "streak" | "lastMissedAt">) {
  const key = `${w.storyId}:${w.vocabId}`;
  commit((p) => {
    const old = p.missed[key];
    return {
      ...p,
      missed: {
        ...p.missed,
        [key]: { ...w, key, missCount: (old?.missCount ?? 0) + 1, streak: 0, lastMissedAt: new Date().toISOString() },
      },
    };
  });
}

/** Result of a Review question: right answers build a streak and eventually retire the word. */
export function recordReview(key: string, correct: boolean) {
  commit((p) => {
    const w = p.missed[key];
    if (!w) return p;
    const missed = { ...p.missed };
    if (!correct) {
      missed[key] = { ...w, streak: 0, missCount: w.missCount + 1, lastMissedAt: new Date().toISOString() };
    } else if (w.streak + 1 >= MASTER_STREAK) {
      delete missed[key];
    } else {
      missed[key] = { ...w, streak: w.streak + 1 };
    }
    return { ...p, missed };
  });
}

export function recordStoryResult(storyId: string, r: Partial<StoryProgress>) {
  commit((p) => {
    const old = p.stories[storyId] ?? { attempts: 0 };
    return {
      ...p,
      stories: {
        ...p.stories,
        [storyId]: {
          ...old,
          ...r,
          attempts: old.attempts + 1,
          completedAt: old.completedAt ?? new Date().toISOString(),
          lastQuizAt: new Date().toISOString(),
        },
      },
    };
  });
}

/** Same word + same meaning is one entry; a different meaning of the same word is a separate entry. */
export function dictionaryKey(ar: string, meaning: string): string {
  return `${normalizeArabic(ar)}|${meaning.trim().toLowerCase().replace(/\s+/g, " ")}`;
}

export function hasDictionaryEntry(list: readonly DictionaryEntry[], ar: string, meaning: string): boolean {
  const k = dictionaryKey(ar, meaning);
  return list.some((e) => dictionaryKey(e.ar, e.meaning) === k);
}

export function addDictionaryEntry(e: Omit<DictionaryEntry, "id" | "addedAt">): "added" | "duplicate" {
  let result: "added" | "duplicate" = "added";
  commit((p) => {
    if (hasDictionaryEntry(p.dictionary, e.ar, e.meaning)) {
      result = "duplicate";
      return p;
    }
    return { ...p, dictionary: [{ ...e, id: crypto.randomUUID(), addedAt: new Date().toISOString() }, ...p.dictionary] };
  });
  return result;
}

export function removeDictionaryEntry(id: string) {
  commit((p) => ({ ...p, dictionary: p.dictionary.filter((e) => e.id !== id) }));
}

/** Stores the latest result of one test without touching the other two. */
export function recordQuizResult(storyId: string, kind: QuizKind, r: Omit<QuizResult, "at">) {
  commit((p) => {
    const old = p.stories[storyId] ?? { attempts: 0 };
    const now = new Date().toISOString();
    return {
      ...p,
      stories: {
        ...p.stories,
        [storyId]: {
          ...old,
          attempts: old.attempts + 1,
          completedAt: old.completedAt ?? now,
          lastQuizAt: now,
          results: { ...old.results, [kind]: { ...r, at: now } },
        },
      },
    };
  });
}
