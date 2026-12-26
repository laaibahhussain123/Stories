"use client";

import { useMemo, useState, type ReactNode } from "react";
import type { Story } from "@/lib/schema";
import { buildCompQuestions, buildPronItems, buildVocabQuestions, compareText, analyzeOpenAnswer, type PronItem, type VocabQuestion } from "@/lib/quiz";
import { matchAnswer } from "@/lib/arabic";
import { recordMiss } from "@/lib/progress";
import { NO_VOICE_MESSAGE, useArabicSpeech } from "@/lib/tts";
import { AnswerBox } from "../AnswerBox";
import { VoiceAnswer } from "../VoiceAnswer";
import { RecorderPanel } from "../RecorderPanel";
import { SpeakerIcon } from "../Icons";
import { Mcq } from "./Mcq";
import type { QuizItem } from "./QuizShell";

/* =================== Vocabulary test =================== */

function highlight(text: string, focus?: string): ReactNode {
  if (!focus) return text;
  const at = text.indexOf(focus);
  if (at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <mark>{focus}</mark>
      {text.slice(at + focus.length)}
    </>
  );
}

function VocabQ({ story, q, value, set }: { story: Story; q: VocabQuestion; value: unknown; set: (v: unknown) => void }) {
  const v = story.vocab.find((x) => x.id === q.vocabId)!;
  return (
    <Mcq
      stem={
        <>
          <p className="eyebrow">{q.kind === "meaning" ? "Meaning in context" : "Usage"}</p>
          <p className="ar big" dir="rtl" lang="ar">
            {highlight(q.stemAr, q.focus)}
          </p>
        </>
      }
      prompt={q.promptEn}
      options={q.options}
      answerIndex={q.answerIndex}
      value={value}
      onPick={(i) => {
        set(i);
        if (i !== q.answerIndex)
          recordMiss({ storyId: story.id, vocabId: v.id, ar: v.ar, en: v.en, exampleAr: v.exampleAr, exampleEn: v.exampleEn });
      }}
      feedback={(ok) => (
        <>
          <span className="ar" dir="rtl" lang="ar">
            {q.word.ar}
          </span>{" "}
          means “{q.word.en}”. The sentence says: “{q.translationEn}”{!ok && " This word is saved to Review."}
        </>
      )}
    />
  );
}

export function vocabItems(story: Story): QuizItem[] {
  return buildVocabQuestions(story).map((q, i) => ({
    id: q.id,
    label: q.kind === "meaning" ? `${i + 1}. ${q.word.ar}` : `${i + 1}. Sentence match`,
    render: ({ value, set }) => <VocabQ story={story} q={q} value={value} set={set} />,
    grade: (v) => (typeof v === "number" ? (v === q.answerIndex ? "right" : "wrong") : null),
  }));
}

/* =================== Comprehension test =================== */

function CompMcq({ q, value, set }: { q: ReturnType<typeof buildCompQuestions>[number]; value: unknown; set: (v: unknown) => void }) {
  const [hint, setHint] = useState(false);
  return (
    <Mcq
      stem={
        <>
          <p className="eyebrow">About the story</p>
          <p className="ar big" dir="rtl" lang="ar">
            {q.promptAr}
          </p>
          <button className="link" onClick={() => setHint((h) => !h)}>
            {hint ? "Hide English" : "Show English"}
          </button>
          {hint && <p className="muted">{q.promptEn}</p>}
        </>
      }
      prompt=""
      options={q.options}
      answerIndex={q.answerIndex}
      value={value}
      onPick={set}
      rtlOptions
      feedback={() => (
        <>
          The story says:
          <span className="ar block" dir="rtl" lang="ar">
            …{q.evidence}…
          </span>
        </>
      )}
    />
  );
}

type FactValue = { text: string; submitted?: boolean; correct?: boolean; self?: boolean };

function FactQ({ story, value, set }: { story: Story; value: unknown; set: (v: unknown) => void }) {
  const f = story.exercises.fact;
  const v = (value as FactValue | undefined) ?? { text: "" };
  const done = !!v.submitted;
  return (
    <div className="card">
      <p className="eyebrow">Answer in Arabic · fact check</p>
      <p className="ar big" dir="rtl" lang="ar">
        {f.promptAr}
      </p>
      <p className="muted">{f.promptEn}</p>
      <AnswerBox
        value={v.text}
        onChange={(text) => set({ ...v, text })}
        onSubmit={() => set({ ...v, submitted: true, correct: matchAnswer(v.text, f.accepted).correct })}
        disabled={done}
        extra={<VoiceAnswer disabled={done} onTranscript={(text) => set({ ...v, text })} />}
      />
      {done && (
        <div className={`feedback ${v.correct || v.self ? "good" : "bad"}`} role="status">
          {v.correct ? (
            <strong>Correct. Vowel marks and spelling variants are ignored.</strong>
          ) : (
            <>
              <strong>{v.self ? "Marked as correct by you." : "Not a match."}</strong> Expected:
              <p className="ar big" dir="rtl" lang="ar">
                {f.display}
              </p>
              {!v.self && (
                <button className="btn" onClick={() => set({ ...v, self: true })}>
                  My answer means the same
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

type OpenValue = { text: string; sent?: boolean };

function OpenQ({ story, value, set }: { story: Story; value: unknown; set: (v: unknown) => void }) {
  const o = story.exercises.open;
  const v = (value as OpenValue | undefined) ?? { text: "" };
  const fb = useMemo(() => (v.sent ? analyzeOpenAnswer(v.text, story) : null), [v.sent, v.text, story]);
  return (
    <div className="card">
      <p className="eyebrow">Answer in Arabic · one sentence</p>
      <p className="ar big" dir="rtl" lang="ar">
        {o.promptAr}
      </p>
      <p className="muted">{o.promptEn}</p>
      <AnswerBox
        value={v.text}
        onChange={(text) => set({ ...v, text })}
        onSubmit={() => set({ ...v, sent: true })}
        multiline
        disabled={!!v.sent}
        submitLabel="Compare with example"
        extra={<VoiceAnswer disabled={!!v.sent} onTranscript={(text) => set({ ...v, text })} />}
      />
      {fb && (
        <div className="feedback" role="status">
          <p className="eyebrow">Your sentence</p>
          <p className="ar" dir="rtl" lang="ar">
            {v.text}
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
          <p className="muted small">Feedback is about the text you submitted. It does not judge pronunciation or fluency, and there are many good answers.</p>
        </div>
      )}
    </div>
  );
}

export function compItems(story: Story): QuizItem[] {
  const mcq: QuizItem[] = buildCompQuestions(story).map((q, i) => ({
    id: q.id,
    label: `${i + 1}. ${q.promptEn}`,
    render: ({ value, set }) => <CompMcq q={q} value={value} set={set} />,
    grade: (v) => (typeof v === "number" ? (v === q.answerIndex ? "right" : "wrong") : null),
  }));
  const n = mcq.length;
  return [
    ...mcq,
    {
      id: "fact",
      label: `${n + 1}. ${story.exercises.fact.promptEn}`,
      render: ({ value, set }) => <FactQ story={story} value={value} set={set} />,
      grade: (v) => {
        const f = v as FactValue | undefined;
        return f?.submitted ? (f.correct || f.self ? "right" : "wrong") : null;
      },
    },
    {
      id: "open",
      label: `${n + 2}. ${story.exercises.open.promptEn}`,
      render: ({ value, set }) => <OpenQ story={story} value={value} set={set} />,
      grade: (v) => ((v as OpenValue | undefined)?.sent ? "ungraded" : null),
    },
  ];
}

/* =================== Pronunciation test =================== */

type PronValue = { draft: string; checked?: boolean; status?: "match" | "partial" | "differs" | "none"; matched?: number; total?: number };

function PronQ({ item, value, set }: { item: PronItem; value: unknown; set: (v: unknown) => void }) {
  const v = (value as PronValue | undefined) ?? { draft: "" };
  const { speak, speaking, noVoice, status } = useArabicSpeech();
  const [recorded, setRecorded] = useState(false);
  const checked = !!v.checked;

  const check = () => {
    const m = compareText(item.ar, v.draft);
    set({ ...v, checked: true, status: m.status, matched: m.matched, total: m.total });
  };

  return (
    <div className="card">
      <p className="eyebrow">{item.kind === "word" ? "Say this word" : "Say this phrase"}</p>
      <p className="ar big center" dir="rtl" lang="ar">
        {item.ar}
      </p>
      <p className="center muted">{item.en}</p>

      <div className="pron-step">
        <p className="step-title">1 · Listen</p>
        <button className={speaking ? "btn on" : "btn"} onClick={() => speak(item.ar)} disabled={noVoice}>
          <SpeakerIcon /> Listen
        </button>
        {noVoice && <p className="hint">{status === "unsupported" ? "This browser can’t read aloud." : NO_VOICE_MESSAGE}</p>}
      </div>

      <div className="pron-step">
        <p className="step-title">2 · Record yourself</p>
        <RecorderPanel
          disabled={checked}
          startLabel="Start recording"
          onTranscript={(t) => !checked && set({ ...v, draft: t })}
          onRecorded={() => setRecorded(true)}
        />
        {!recorded && v.draft && !checked && <p className="hint">Your earlier text is shown below. Record again to replace it.</p>}
      </div>

      <div className="pron-step">
        <p className="step-title">3 · Compare</p>
        <p className="hint">Play your recording, then press Listen again to hear the reference. Then check the text below.</p>
        <label className="field-label" htmlFor={`heard-${item.id}`}>
          What the browser heard (fix it if it is wrong)
        </label>
        <input
          id={`heard-${item.id}`}
          className="ar-input"
          dir="rtl"
          lang="ar"
          value={v.draft}
          onChange={(e) => set({ ...v, draft: e.target.value })}
          disabled={checked}
          placeholder="…"
        />
        {!checked && (
          <div className="row">
            <button className="btn primary" onClick={check} disabled={!v.draft.trim()}>
              Check text match
            </button>
            <button className="link" onClick={() => set({ ...v, checked: true, status: "none" })}>
              Skip the check
            </button>
          </div>
        )}
      </div>

      {checked && (
        <div className={`feedback ${v.status === "match" ? "good" : v.status === "none" ? "" : "bad"}`} role="status">
          {v.status === "none" ? (
            <strong>Marked as practised, without a text check.</strong>
          ) : (
            <>
              <strong>Text match: {v.status === "match" ? "matches" : v.status === "partial" ? "partly matches" : "doesn’t match"}</strong> ({v.matched} of{" "}
              {v.total} words)
              <p className="eyebrow">Heard</p>
              <p className="ar" dir="rtl" lang="ar">
                {v.draft}
              </p>
              <p className="eyebrow">Expected</p>
              <p className="ar" dir="rtl" lang="ar">
                {item.ar}
              </p>
            </>
          )}
          <p className="muted small">
            This compares text only. It is not a pronunciation score: the browser may mishear you even when you said it well, or accept a
            word that sounded a little off.
          </p>
        </div>
      )}
    </div>
  );
}

export function pronItems(story: Story): QuizItem[] {
  return buildPronItems(story).map((it, i) => ({
    id: it.id,
    label: `${i + 1}. ${it.ar}`,
    render: ({ value, set }) => <PronQ item={it} value={value} set={set} />,
    grade: (v) => {
      const p = v as PronValue | undefined;
      if (!p?.checked) return null;
      return p.status === "match" ? "right" : p.status === "none" ? "ungraded" : "wrong";
    },
  }));
}
