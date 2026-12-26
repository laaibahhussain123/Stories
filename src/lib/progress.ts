"use client";

/**
 * Per-device progress (v1): stored in localStorage, no sign-in.
 *
 * Shape is intentionally account-ready: everything is keyed by stable ids
 * (story id, vocab id) and the blob carries a `version` and a `deviceId`.
 * Later, optional accounts can upload this blob and merge by key + timestamps.
 */
import { useSyncExternalStore } from "react";

const KEY = "kahani:v1";

export type StoryProgress = {
  attempts: number;
  completedAt?: string;
  vocabScore?: number; // out of 5
  compScore?: number; // out of 2
  fact?: "correct" | "self" | "missed";
  lastQuizAt?: string;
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
};

export const EMPTY_PROGRESS: Progress = { version: 1, deviceId: "", stories: {}, missed: {} };
/** Correct answers in a row (in Review) before a word leaves the list. */
export const MASTER_STREAK = 2;

let cache: Progress | null = null;
const listeners = new Set<() => void>();

function load(): Progress {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return EMPTY_PROGRESS;
    const p = JSON.parse(raw) as Progress;
    if (p && p.version === 1 && typeof p.stories === "object" && typeof p.missed === "object") return p;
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
