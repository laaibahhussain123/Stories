"use client";

import type { ReactNode } from "react";

/** A multiple-choice question. The picked answer is stored by the shell, so it comes back after Previous. */
export function Mcq({
  stem,
  prompt,
  options,
  answerIndex,
  value,
  onPick,
  rtlOptions,
  feedback,
}: {
  stem?: ReactNode;
  prompt: ReactNode;
  options: string[];
  answerIndex: number;
  value: unknown;
  onPick: (i: number) => void;
  rtlOptions?: boolean;
  feedback: (ok: boolean) => ReactNode;
}) {
  const picked = typeof value === "number" ? value : null;
  const ok = picked === answerIndex;
  return (
    <div className="card">
      {stem}
      <p className="q-prompt">{prompt}</p>
      <div className="options" role="group">
        {options.map((o, i) => {
          const cls = picked === null ? "option" : i === answerIndex ? "option correct" : i === picked ? "option wrong" : "option dim";
          return (
            <button
              key={o}
              className={cls + (rtlOptions ? " ar-opt" : "")}
              dir={rtlOptions ? "rtl" : undefined}
              lang={rtlOptions ? "ar" : undefined}
              onClick={() => picked === null && onPick(i)}
              disabled={picked !== null}
              aria-pressed={picked === i}
            >
              {o}
            </button>
          );
        })}
      </div>
      {picked !== null && (
        <div className={`feedback ${ok ? "good" : "bad"}`} role="status">
          <strong>{ok ? "Correct." : "Not quite."}</strong> {feedback(ok)}
        </div>
      )}
    </div>
  );
}
