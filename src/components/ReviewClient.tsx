"use client";

import Link from "next/link";
import { useState } from "react";
import { MASTER_STREAK, recordReview, useProgress, type MissedWord } from "@/lib/progress";
import { buildMeaningQuestion } from "@/lib/quiz";
import type { Vocab } from "@/lib/schema";

/** `pool` = vocabulary of every released story, used for wrong-answer options. */
export function ReviewClient({ pool }: { pool: Vocab[] }) {
  const { missed } = useProgress();
  const words = Object.values(missed).sort((a, b) => b.lastMissedAt.localeCompare(a.lastMissedAt));
  const [queue, setQueue] = useState<MissedWord[] | null>(null);

  if (queue) return <ReviewRun queue={queue} pool={pool} onExit={() => setQueue(null)} />;

  if (words.length === 0) {
    return (
      <section className="card center">
        <h2>Nothing to review</h2>
        <p className="muted">Words you miss in a story quiz will show up here.</p>
        <Link href="/" className="btn primary">
          Go to today’s story
        </Link>
      </section>
    );
  }

  return (
    <section>
      <button className="btn primary wide" onClick={() => setQueue(words)}>
        Review {words.length} missed word{words.length > 1 ? "s" : ""}
      </button>
      <p className="muted small">
        Get a word right {MASTER_STREAK} times in a row here and it leaves the list.
      </p>
      <ul className="list">
        {words.map((w) => (
          <li key={w.key} className="card compact">
            <div className="row between">
              <span className="ar big" dir="rtl" lang="ar">
                {w.ar}
              </span>
              <span className="muted">{w.en}</span>
            </div>
            <p className="ar" dir="rtl" lang="ar">
              {w.exampleAr}
            </p>
            <p className="muted small">{w.exampleEn}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ReviewRun({ queue, pool, onExit }: { queue: MissedWord[]; pool: Vocab[]; onExit: () => void }) {
  const [n, setN] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [right, setRight] = useState(0);

  if (n >= queue.length) {
    return (
      <section className="card center">
        <p className="eyebrow">Review finished</p>
        <h2>
          {right} of {queue.length} correct
        </h2>
        <button className="btn primary" onClick={onExit}>
          Back to the list
        </button>
      </section>
    );
  }

  const w = queue[n];
  const asVocab: Vocab = { id: w.vocabId, ar: w.ar, en: w.en, exampleAr: w.exampleAr, exampleEn: w.exampleEn };
  const q = buildMeaningQuestion(asVocab, pool, `${w.key}:r${w.missCount}:${w.streak}`);
  const ok = picked === q.answerIndex;

  const pick = (i: number) => {
    if (picked !== null) return;
    setPicked(i);
    const correct = i === q.answerIndex;
    if (correct) setRight((r) => r + 1);
    recordReview(w.key, correct);
  };

  return (
    <section>
      <p className="progress-label">
        Word {n + 1} of {queue.length}
      </p>
      <div className="card">
        <p className="eyebrow">What does this word mean?</p>
        <p className="ar big center" dir="rtl" lang="ar">
          {w.ar}
        </p>
        <div className="options">
          {q.options.map((o, i) => (
            <button
              key={o}
              disabled={picked !== null}
              onClick={() => pick(i)}
              className={picked === null ? "option" : i === q.answerIndex ? "option correct" : i === picked ? "option wrong" : "option dim"}
            >
              {o}
            </button>
          ))}
        </div>
        {picked !== null && (
          <div className={`feedback ${ok ? "good" : "bad"}`} role="status">
            <strong>{ok ? "Correct." : "Not quite."}</strong> {w.ar} means “{w.en}”.
            <p className="ar" dir="rtl" lang="ar">
              {w.exampleAr}
            </p>
            <p className="muted">{w.exampleEn}</p>
          </div>
        )}
        {picked !== null && (
          <button
            className="btn primary"
            onClick={() => {
              setPicked(null);
              setN(n + 1);
            }}
          >
            Next
          </button>
        )}
      </div>
    </section>
  );
}
