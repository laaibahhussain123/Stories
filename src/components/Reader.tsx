"use client";

import { useMemo, useState } from "react";
import type { Story } from "@/lib/schema";
import { tokenizeParagraph } from "@/lib/words";
import type { CoverInfo } from "@/lib/visual";
import { StarIcon } from "./Icons";
import { StoryCover } from "./StoryCover";
import { WordPanel, type WordRef } from "./WordPanel";

/**
 * The story. Every Arabic word is a button. The original text is rendered exactly as written:
 * same words, vowel marks, punctuation and spacing, right-to-left. Featured vocabulary gets a colour,
 * a heavier underline and a star, so it never relies on colour alone.
 */
export function Reader({ story, cover, heading, onPractice, onBack }: { story: Story; cover: CoverInfo; heading: string; onPractice: () => void; onBack?: () => void }) {
  const [showEn, setShowEn] = useState(false);
  const [open, setOpen] = useState<WordRef | null>(null);
  const paragraphs = useMemo(() => story.paragraphs.map((p) => tokenizeParagraph(p.ar)), [story]);

  return (
    <article className="reader">
      <StoryCover story={cover} variant="banner" eyebrow={`${heading} · Story ${story.order}`} onBack={onBack} showSub={showEn} />

      <div className="reading">
        <div className="row between reader-tools">
          <button className="btn" onClick={() => setShowEn((s) => !s)} aria-pressed={showEn}>
            {showEn ? "Hide translation" : "Show translation"}
          </button>
          <span className="muted small legend">
            Tap any word. <span className="legend-star"><StarIcon size={12} /></span> = featured word
          </span>
        </div>

      <div className="story">
        {story.paragraphs.map((p, pi) => (
          <div key={pi} className="para">
            <p className="ar story-text" dir="rtl" lang="ar">
              {paragraphs[pi].tokens.map((t, ti) => {
                if (!t.word) return <span key={ti}>{t.raw + t.sep}</span>;
                const active = open?.paragraph === pi && open.token === ti;
                const cls = ["w", t.vocabId ? "feat" : "", active ? "active" : ""].filter(Boolean).join(" ");
                // Punctuation stays glued to its word (no line break between them), so « » ! ؟ never end up alone.
                return (
                  <span key={ti}>
                    <span className="tk">
                      {t.pre}
                      <button className={cls} onClick={() => setOpen({ paragraph: pi, token: ti })} aria-haspopup="dialog">
                        {t.word}
                        {t.vocabId && (
                          <span className="star" aria-label="featured word">
                            <StarIcon size={11} />
                          </span>
                        )}
                      </button>
                      {t.post}
                    </span>
                    {t.sep}
                  </span>
                );
              })}
            </p>
            {showEn && <p className="translation">{p.en}</p>}
          </div>
        ))}
      </div>
      </div>

      <section className="featured-strip" aria-label="Featured words">
        <h2 className="eyebrow">Featured words</h2>
        <ul className="chips">
          {story.vocab.map((v) => (
            <li key={v.id}>
              <button
                className="feat-chip"
                onClick={() => {
                  for (let pi = 0; pi < paragraphs.length; pi++) {
                    const ti = paragraphs[pi].tokens.findIndex((t) => t.vocabId === v.id);
                    if (ti >= 0) return setOpen({ paragraph: pi, token: ti });
                  }
                }}
              >
                <span className="ar" dir="rtl" lang="ar">{v.ar}</span>
                <StarIcon size={11} />
              </button>
            </li>
          ))}
        </ul>
      </section>

      <button className="btn primary wide" onClick={onPractice}>
        Practise this story
      </button>

      {open && <WordPanel story={story} at={open} onClose={() => setOpen(null)} />}
    </article>
  );
}
