"use client";

import { useMemo, useState } from "react";
import type { Story } from "@/lib/schema";
import { buildVocabQuiz, shuffledComprehension, analyzeOpenAnswer } from "@/lib/quiz";
import { matchAnswer } from "@/lib/arabic";
import { recordMiss } from "@/lib/progress";
import { AnswerBox } from "./AnswerBox";
import { VoiceAnswer } from "./VoiceAnswer";

export type QuizSummary = {
  vocabScore: number;
  compScore: number;
  fact: "correct" | "self" | "missed";
};

type Step =
  | { kind: "vocab"; i: number }
  | { kind: "comp"; i: number }
  | { kind: "fact" }
  | { kind: "open" };

export function Quiz({ story, onFinish }: { story: Story; onFinish: (s: QuizSummary) => void }) {
  const vocabQs = useMemo(() => buildVocabQuiz(story), [story]);
  const compQs = useMemo(() => shuffledComprehension(story), [story]);
  const steps = useMemo<Step[]>(
    () => [
      ...vocabQs.map((_, i) => ({ kind: "vocab" as const, i })),
      ...compQs.map((_, i) => ({ kind: "comp" as const, i })),
      { kind: "fact" as const },
      { kind: "open" as const },
    ],
    [vocabQs, compQs],
  );

  const [n, setN] = useState(0);
  const [vocabScore, setVocabScore] = useState(0);
  const [compScore, setCompScore] = useState(0);
  const [fact, setFact] = useState<QuizSummary["fact"]>("missed");

  const step = steps[n];
  const advance = (patch?: Partial<QuizSummary>) => {
    if (n + 1 >= steps.length) {
      onFinish({ vocabScore, compScore, fact, ...patch });
    } else setN(n + 1);
  };

  return (
    <section aria-live="polite">
      <p className="progress-label">
        Question {n + 1} of {steps.length}
      </p>
      <div className="bar" aria-hidden>
        <span style={{ width: `${((n + 1) / steps.length) * 100}%` }} />
      </div>

      {step.kind === "vocab" && (
        <VocabStep
          key={`v${step.i}`}
          story={story}
          q={vocabQs[step.i]}
          onDone={(ok) => {
            if (ok) setVocabScore((s) => s + 1);
            advance();
          }}
        />
      )}
      {step.kind === "comp" && (
        <CompStep
          key={`c${step.i}`}
          q={compQs[step.i]}
          onDone={(ok) => {
            if (ok) setCompScore((s) => s + 1);
            advance();
          }}
        />
      )}
      {step.kind === "fact" && (
        <FactStep
          key="fact"
          story={story}
          onDone={(r) => {
            setFact(r);
            advance({ fact: r });
          }}
        />
      )}
      {step.kind === "open" && <OpenStep key="open" story={story} onDone={() => advance()} />}
    </section>
  );
}

/* ---------- Vocabulary: pick the English meaning ---------- */
function VocabStep({
  story,
  q,
  onDone,
}: {
  story: Story;
  q: ReturnType<typeof buildVocabQuiz>[number];
  onDone: (ok: boolean) => void;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const word = story.vocab.find((v) => v.id === q.vocabId)!;
  const ok = picked === q.answerIndex;

  const pick = (i: number) => {
    if (picked !== null) return;
    setPicked(i);
    if (i !== q.answerIndex) {
      recordMiss({
        storyId: story.id,
        vocabId: word.id,
        ar: word.ar,
        en: word.en,
        exampleAr: word.exampleAr,
        exampleEn: word.exampleEn,
      });
    }
  };

  return (
    <div className="card">
      <p className="eyebrow">What does this word mean?</p>
      <p className="ar big center" dir="rtl" lang="ar">
        {word.ar}
      </p>
      <div className="options">
        {q.options.map((o, i) => (
          <button
            key={o}
            className={optionClass(picked, i, q.answerIndex)}
            onClick={() => pick(i)}
            disabled={picked !== null}
          >
            {o}
          </button>
        ))}
      </div>
      {picked !== null && (
        <div className={`feedback ${ok ? "good" : "bad"}`} role="status">
          <strong>{ok ? "Correct." : "Not quite."}</strong>{" "}
          <span dir="rtl" lang="ar" className="ar">
            {word.ar}
          </span>{" "}
          means “{word.en}”.
          {!ok && <span> Saved to Review.</span>}
          <p className="ar" dir="rtl" lang="ar">
            {word.exampleAr}
          </p>
          <p className="muted">{word.exampleEn}</p>
        </div>
      )}
      {picked !== null && (
        <button className="btn primary" onClick={() => onDone(ok)}>
          Next
        </button>
      )}
    </div>
  );
}

/* ---------- Comprehension in simple Arabic ---------- */
function CompStep({
  q,
  onDone,
}: {
  q: ReturnType<typeof shuffledComprehension>[number];
  onDone: (ok: boolean) => void;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const [hint, setHint] = useState(false);
  const ok = picked === q.answerIndex;
  return (
    <div className="card">
      <p className="eyebrow">Story question</p>
      <p className="ar big" dir="rtl" lang="ar">
        {q.promptAr}
      </p>
      <button className="link" onClick={() => setHint((h) => !h)}>
        {hint ? "Hide English" : "Show English"}
      </button>
      {hint && <p className="muted">{q.promptEn}</p>}
      <div className="options">
        {q.options.map((o, i) => (
          <button
            key={o}
            className={optionClass(picked, i, q.answerIndex) + " ar-opt"}
            dir="rtl"
            lang="ar"
            onClick={() => picked === null && setPicked(i)}
            disabled={picked !== null}
          >
            {o}
          </button>
        ))}
      </div>
      {picked !== null && (
        <div className={`feedback ${ok ? "good" : "bad"}`} role="status">
          <strong>{ok ? "Correct." : "Not quite."}</strong> The story says:
          <p className="ar" dir="rtl" lang="ar">
            …{q.evidence}…
          </p>
        </div>
      )}
      {picked !== null && (
        <button className="btn primary" onClick={() => onDone(ok)}>
          Next
        </button>
      )}
    </div>
  );
}

/* ---------- Arabic-answer exercise 1: a checkable fact ---------- */
function FactStep({ story, onDone }: { story: Story; onDone: (r: QuizSummary["fact"]) => void }) {
  const f = story.exercises.fact;
  const [text, setText] = useState("");
  const [result, setResult] = useState<null | { correct: boolean }>(null);
  const [self, setSelf] = useState(false);

  const submit = () => setResult({ correct: matchAnswer(text, f.accepted).correct });

  return (
    <div className="card">
      <p className="eyebrow">Answer in Arabic · fact check</p>
      <p className="ar big" dir="rtl" lang="ar">
        {f.promptAr}
      </p>
      <p className="muted">{f.promptEn}</p>
      <AnswerBox
        value={text}
        onChange={setText}
        onSubmit={submit}
        disabled={result !== null}
        extra={<VoiceAnswer disabled={result !== null} onTranscript={setText} />}
      />
      {result && (
        <div className={`feedback ${result.correct || self ? "good" : "bad"}`} role="status">
          {result.correct ? (
            <strong>Correct. Vowel marks and spelling variants are ignored.</strong>
          ) : (
            <>
              <strong>{self ? "Marked as correct by you." : "Not a match."}</strong> Expected:
              <p className="ar big" dir="rtl" lang="ar">
                {f.display}
              </p>
              {!self && (
                <button className="btn" onClick={() => setSelf(true)}>
                  My answer means the same
                </button>
              )}
            </>
          )}
        </div>
      )}
      {result && (
        <button
          className="btn primary"
          onClick={() => onDone(result.correct ? "correct" : self ? "self" : "missed")}
        >
          Next
        </button>
      )}
    </div>
  );
}

/* ---------- Arabic-answer exercise 2: one free sentence ---------- */
function OpenStep({ story, onDone }: { story: Story; onDone: () => void }) {
  const o = story.exercises.open;
  const [text, setText] = useState("");
  const [sent, setSent] = useState(false);
  const fb = useMemo(() => (sent ? analyzeOpenAnswer(text, story) : null), [sent, text, story]);

  return (
    <div className="card">
      <p className="eyebrow">Answer in Arabic · one sentence</p>
      <p className="ar big" dir="rtl" lang="ar">
        {o.promptAr}
      </p>
      <p className="muted">{o.promptEn}</p>
      <AnswerBox
        value={text}
        onChange={setText}
        onSubmit={() => setSent(true)}
        multiline
        disabled={sent}
        submitLabel="Compare with example"
        extra={<VoiceAnswer disabled={sent} onTranscript={setText} />}
      />
      {fb && (
        <div className="feedback" role="status">
          <p className="eyebrow">Your sentence</p>
          <p className="ar" dir="rtl" lang="ar">
            {text}
          </p>
          <p className="eyebrow">Example</p>
          <p className="ar" dir="rtl" lang="ar">
            {o.exampleAr}
          </p>
          <p className="muted">{o.exampleEn}</p>
          <ul className="notes">
            {fb.notes.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          <p className="muted small">
            Feedback is about the text you submitted. It does not judge pronunciation or fluency, and there are many good answers.
          </p>
        </div>
      )}
      {sent && (
        <button className="btn primary" onClick={onDone}>
          Finish
        </button>
      )}
    </div>
  );
}

function optionClass(picked: number | null, i: number, answer: number) {
  if (picked === null) return "option";
  if (i === answer) return "option correct";
  if (i === picked) return "option wrong";
  return "option dim";
}
