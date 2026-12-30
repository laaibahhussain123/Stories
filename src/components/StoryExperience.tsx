"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { Story } from "@/lib/schema";
import { recordQuizResult, useProgress, type QuizKind } from "@/lib/progress";
import { coverInfo } from "@/lib/visual";
import { Reader } from "./Reader";
import { ThemeScope } from "./ThemeScope";
import { TodayHome, type TodayIntro } from "./TodayHome";
import { INITIAL_SHELL, QuizShell, tally, type ShellState } from "./quiz/QuizShell";
import { compItems, pronItems, vocabItems } from "./quiz/Tests";

type Phase = "home" | "read" | "practice" | QuizKind;

const TESTS: { kind: QuizKind; title: string; blurb: string }[] = [
  { kind: "vocab", title: "Vocabulary test", blurb: "What the five words mean in the story, and how they are used." },
  { kind: "comp", title: "Comprehension test", blurb: "What happened, why, and what it means. Then two answers in Arabic." },
  { kind: "pron", title: "Pronunciation test", blurb: "Listen, record yourself, play it back and compare." },
];

/**
 * One experience for every story: cover card (Today only) → reader → practice → three tests.
 * The look comes from the story's own `visual.palette`, so each story keeps its theme wherever it is opened.
 */
export function StoryExperience({ story, heading, intro }: { story: Story; heading: string; intro?: Omit<TodayIntro, "heading"> }) {
  return (
    <ThemeScope palette={story.visual?.palette}>
      <Flow story={story} heading={heading} intro={intro} />
    </ThemeScope>
  );
}

function Flow({ story, heading, intro }: { story: Story; heading: string; intro?: Omit<TodayIntro, "heading"> }) {
  const [phase, setPhase] = useState<Phase>(intro ? "home" : "read");
  const cover = useMemo(() => coverInfo(story), [story]);
  const [shells, setShells] = useState<Record<QuizKind, ShellState>>({ vocab: INITIAL_SHELL, comp: INITIAL_SHELL, pron: INITIAL_SHELL });
  const progress = useProgress();
  const items = useMemo(() => ({ vocab: vocabItems(story), comp: compItems(story), pron: pronItems(story) }), [story]);
  const sp = progress.stories[story.id];

  if (phase === "home" && intro) return <TodayHome cover={cover} intro={{ ...intro, heading }} onRead={() => setPhase("read")} />;

  if (phase === "read")
    return <Reader story={story} cover={cover} heading={heading} onPractice={() => setPhase("practice")} onBack={intro ? () => setPhase("home") : undefined} />;

  if (phase === "practice") {
    const missedHere = Object.values(progress.missed).filter((m) => m.storyId === story.id).length;
    return (
      <section className="stage-in">
        <p className="eyebrow">Practise · Story {story.order}</p>
        <h1>Three short tests</h1>
        <p className="muted">Each one is separate, with its own result. Do them in any order.</p>
        <ul className="list">
          {TESTS.map((t) => {
            const r = sp?.results?.[t.kind];
            const now = tally(items[t.kind], shells[t.kind].answers);
            const inProgress = now.skipped < now.total && shells[t.kind].stage !== "results";
            return (
              <li key={t.kind}>
                <button
                  className="card test-card"
                  onClick={() => {
                    setShells((s) => ({ ...s, [t.kind]: s[t.kind].stage === "results" ? s[t.kind] : { ...s[t.kind], stage: "questions" } }));
                    setPhase(t.kind);
                  }}
                >
                  <span className="grow">
                    <strong>{t.title}</strong>
                    <span className="muted block small">{t.blurb}</span>
                  </span>
                  <span className={r ? "pill done" : "pill"}>
                    {inProgress ? `${now.total - now.skipped}/${now.total} answered` : r ? `Last: ${r.score}/${r.total}` : "Not tried"}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {missedHere > 0 && (
          <p>
            {missedHere} word{missedHere > 1 ? "s" : ""} from this story saved to <Link href="/review">Review</Link>.
          </p>
        )}
        <div className="row">
          <button className="btn" onClick={() => setPhase("read")}>
            Read the story again
          </button>
          <Link href="/dictionary" className="btn">
            My Dictionary
          </Link>
        </div>
      </section>
    );
  }

  if (phase === "home") return null; // only reachable without `intro`, which starts on "read"
  const kind = phase;
  const t = TESTS.find((x) => x.kind === kind)!;
  return (
    <QuizShell
      key={kind}
      title={t.title}
      items={items[kind]}
      state={shells[kind]}
      onState={(u) => setShells((s) => ({ ...s, [kind]: u(s[kind]) }))}
      onFinish={(r) => recordQuizResult(story.id, kind, { score: r.score, total: r.graded, skipped: r.skipped })}
      onExit={() => setPhase("practice")}
      resultNote={
        kind === "pron" ? (
          <p className="muted small">These are text matches from your browser’s speech-to-text, not pronunciation scores.</p>
        ) : undefined
      }
    />
  );
}
