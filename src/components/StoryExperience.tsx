"use client";

import Link from "next/link";
import { useState } from "react";
import type { Story } from "@/lib/schema";
import { parseMarkup } from "@/lib/markup";
import { recordStoryResult, useProgress } from "@/lib/progress";
import { Quiz, type QuizSummary } from "./Quiz";

type Phase = "read" | "quiz" | "done";

export function StoryExperience({ story, heading }: { story: Story; heading: string }) {
  const [phase, setPhase] = useState<Phase>("read");
  const [summary, setSummary] = useState<QuizSummary | null>(null);
  const progress = useProgress();
  const missedHere = Object.values(progress.missed).filter((m) => m.storyId === story.id).length;

  if (phase === "quiz") {
    return (
      <Quiz
        story={story}
        onFinish={(s) => {
          setSummary(s);
          recordStoryResult(story.id, { vocabScore: s.vocabScore, compScore: s.compScore, fact: s.fact });
          setPhase("done");
          window.scrollTo({ top: 0 });
        }}
      />
    );
  }

  if (phase === "done" && summary) {
    return (
      <section className="card center">
        <p className="eyebrow">Finished</p>
        <h2>
          Words {summary.vocabScore}/5 · Story questions {summary.compScore}/2
        </h2>
        <p className="muted">
          Fact answer:{" "}
          {summary.fact === "correct" ? "correct" : summary.fact === "self" ? "marked correct by you" : "missed"}
        </p>
        {missedHere > 0 ? (
          <p>
            {missedHere} word{missedHere > 1 ? "s" : ""} saved to Review.
          </p>
        ) : (
          <p>No missed words. Nice.</p>
        )}
        <div className="stack">
          {Object.keys(progress.missed).length > 0 && (
            <Link href="/review" className="btn primary">
              Review missed words
            </Link>
          )}
          <Link href="/archive" className="btn">
            Archive
          </Link>
          <button className="btn" onClick={() => setPhase("read")}>
            Read it again
          </button>
        </div>
      </section>
    );
  }

  return <Reader story={story} heading={heading} onQuiz={() => setPhase("quiz")} />;
}

function Reader({ story, heading, onQuiz }: { story: Story; heading: string; onQuiz: () => void }) {
  const [showEn, setShowEn] = useState(false);
  const [openWord, setOpenWord] = useState<string | null>(null);
  const word = story.vocab.find((v) => v.id === openWord) ?? null;

  return (
    <article>
      <p className="eyebrow">
        {heading} · Story {story.order}
      </p>
      <h1 className="ar title" dir="rtl" lang="ar">
        {story.title.ar}
      </h1>
      {showEn && <p className="muted center">{story.title.en}</p>}

      <div className="row between">
        <button className="btn" onClick={() => setShowEn((s) => !s)} aria-pressed={showEn}>
          {showEn ? "Hide translation" : "Show translation"}
        </button>
        <span className="muted small">Tap an underlined word</span>
      </div>

      <div className="story">
        {story.paragraphs.map((p, i) => (
          <div key={i} className="para">
            <p className="ar story-text" dir="rtl" lang="ar">
              {parseMarkup(p.ar).map((seg, j) =>
                seg.type === "text" ? (
                  <span key={j}>{seg.text}</span>
                ) : (
                  <button key={j} className="vw" onClick={() => setOpenWord(seg.id)}>
                    {seg.text}
                  </button>
                ),
              )}
            </p>
            {showEn && <p className="translation">{p.en}</p>}
          </div>
        ))}
      </div>

      <button className="btn primary wide" onClick={onQuiz}>
        Take the quiz
      </button>

      {word && (
        <div className="sheet-backdrop" onClick={() => setOpenWord(null)}>
          <div className="sheet" role="dialog" aria-label="Word meaning" onClick={(e) => e.stopPropagation()}>
            <p className="ar big center" dir="rtl" lang="ar">
              {word.ar}
            </p>
            <p className="center sheet-en">{word.en}</p>
            <p className="ar" dir="rtl" lang="ar">
              {word.exampleAr}
            </p>
            <p className="muted">{word.exampleEn}</p>
            <button className="btn wide" onClick={() => setOpenWord(null)} autoFocus>
              Close
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
