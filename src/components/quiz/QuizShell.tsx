"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { BackIcon, CheckIcon, ForwardIcon } from "../Icons";

export type Grade = "right" | "wrong" | "ungraded";

export type QuizItem = {
  id: string;
  label: string; // short name for lists ("Question 3")
  /** Renders the question. `value` is whatever this question stored last time (restored when you come back). */
  render: (ctx: { value: unknown; set: (v: unknown) => void }) => ReactNode;
  /** null = not answered yet. */
  grade: (value: unknown) => Grade | null;
};

export type ShellState = {
  answers: Record<string, unknown>;
  index: number;
  stage: "questions" | "skipped" | "results";
};
export const INITIAL_SHELL: ShellState = { answers: {}, index: 0, stage: "questions" };

export type ShellResult = { score: number; graded: number; skipped: number; total: number };

type Props = {
  title: string;
  items: QuizItem[];
  state: ShellState;
  onState: (updater: (s: ShellState) => ShellState) => void;
  onFinish: (r: ShellResult) => void;
  onExit: () => void;
  resultNote?: ReactNode;
};

export function tally(items: QuizItem[], answers: Record<string, unknown>): ShellResult {
  let score = 0;
  let graded = 0;
  let skipped = 0;
  for (const it of items) {
    const g = it.grade(answers[it.id]);
    if (g === null) skipped++;
    else if (g === "right") (score++, graded++);
    else if (g === "wrong") graded++;
  }
  return { score, graded, skipped, total: items.length };
}

/**
 * Shared Previous / Next flow for all three tests.
 * Next may skip a question. Answers and feedback live in `state`, so going back restores them.
 * Before the results, skipped questions are listed so they can be revisited.
 */
export function QuizShell({ title, items, state, onState, onFinish, onExit, resultNote }: Props) {
  const top = useRef<HTMLDivElement>(null);
  const { answers, index, stage } = state;
  const item = items[index];
  const unanswered = items.filter((it) => it.grade(answers[it.id]) === null);

  useEffect(() => {
    top.current?.scrollIntoView({ block: "start" });
  }, [index, stage]);

  const goto = (i: number) => onState((s) => ({ ...s, index: i, stage: "questions" }));
  const set = (id: string) => (v: unknown) => onState((s) => ({ ...s, answers: { ...s.answers, [id]: v } }));
  const finish = () => {
    onState((s) => ({ ...s, stage: "results" }));
    onFinish(tally(items, answers));
  };
  const next = () => {
    if (index + 1 < items.length) goto(index + 1);
    else if (unanswered.length) onState((s) => ({ ...s, stage: "skipped" }));
    else finish();
  };

  if (stage === "skipped") {
    return (
      <section className="card stage-in" ref={top as never}>
        <p className="eyebrow">{title}</p>
        <h2>You skipped {unanswered.length === 1 ? "a question" : `${unanswered.length} questions`}</h2>
        <p className="muted">Go back to answer them, or finish and leave them blank.</p>
        <ul className="list">
          {unanswered.map((it) => (
            <li key={it.id}>
              <button className="list-item" onClick={() => goto(items.indexOf(it))}>
                <span className="num">{items.indexOf(it) + 1}</span>
                <span className="grow">{it.label}</span>
                <ForwardIcon />
              </button>
            </li>
          ))}
        </ul>
        <div className="row">
          <button className="btn" onClick={() => goto(items.length - 1)}>
            <BackIcon /> Back
          </button>
          <button className="btn primary" onClick={finish}>
            Finish anyway
          </button>
        </div>
      </section>
    );
  }

  if (stage === "results") {
    const r = tally(items, answers);
    return (
      <section className="card center stage-in" ref={top as never}>
        <p className="eyebrow">{title} · results</p>
        <p className="score">
          {r.score}
          <span> / {r.graded}</span>
        </p>
        {r.skipped > 0 && <p className="muted">{r.skipped} left blank</p>}
        {resultNote}
        <ul className="list result-list">
          {items.map((it, i) => {
            const g = it.grade(answers[it.id]);
            return (
              <li key={it.id}>
                <button className="list-item" onClick={() => goto(i)}>
                  <span className="num">{i + 1}</span>
                  <span className="grow">{it.label}</span>
                  <span className={g === "right" ? "pill done" : g === "wrong" ? "pill bad" : "pill"}>
                    {g === "right" ? "Right" : g === "wrong" ? "Missed" : g === "ungraded" ? "Done" : "Blank"}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <button className="btn primary wide" onClick={onExit}>
          Back to practice
        </button>
      </section>
    );
  }

  const last = index + 1 === items.length;
  const answered = item.grade(answers[item.id]) !== null;
  return (
    <section aria-label={title}>
      <div ref={top} />
      <p className="progress-label">
        {title} · {index + 1} of {items.length}
      </p>
      <ol className="dots" aria-label="Questions">
        {items.map((it, i) => {
          const g = it.grade(answers[it.id]);
          return (
            <li key={it.id}>
              <button
                className={["dot-btn", i === index ? "current" : "", g === null ? "" : "answered"].join(" ")}
                onClick={() => goto(i)}
                aria-label={`Question ${i + 1}${g === null ? ", not answered" : ", answered"}`}
                aria-current={i === index ? "step" : undefined}
              >
                {g !== null ? <CheckIcon size={12} /> : i + 1}
              </button>
            </li>
          );
        })}
      </ol>

      <div key={item.id} className="stage-in">
        {item.render({ value: answers[item.id], set: set(item.id) })}
      </div>

      <div className="quiz-nav">
        <button className="btn" onClick={() => goto(index - 1)} disabled={index === 0}>
          <BackIcon /> Previous
        </button>
        <button className={answered ? "btn primary" : "btn"} onClick={next}>
          {last ? "Finish" : answered ? "Next" : "Skip"} <ForwardIcon />
        </button>
      </div>
      <button className="link" onClick={onExit}>
        Leave this test (your answers stay until you close the story)
      </button>
    </section>
  );
}
