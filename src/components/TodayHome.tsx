"use client";

import Link from "next/link";
import { useProgress } from "@/lib/progress";
import type { CoverInfo } from "@/lib/visual";
import { CoverChip } from "./CoverChip";
import { ForwardIcon } from "./Icons";
import { StoryCover } from "./StoryCover";

export type TodayIntro = { heading: string; minutes: number; earlier: CoverInfo[] };

/** The Today card: the story's cover, a Read button, and the two stories before it. Same for every story. */
export function TodayHome({ cover, intro, onRead }: { cover: CoverInfo; intro: TodayIntro; onRead: () => void }) {
  const done = !!useProgress().stories[cover.id]?.completedAt;
  return (
    <section className="today">
      <StoryCover story={cover} variant="hero" eyebrow={`${intro.heading} · Story ${cover.order}`} />
      <div className="today-meta">
        <span className="pill solid">About {intro.minutes} min</span>
        <span className={done ? "pill solid good" : "pill solid"}>{done ? "Done" : "New"}</span>
      </div>
      <button className="btn primary wide big" onClick={onRead}>
        {done ? "Read it again" : "Read the story"}
        <ForwardIcon size={20} />
      </button>

      {intro.earlier.length > 0 && (
        <div className="earlier">
          <div className="row between">
            <h2 className="eyebrow">From the archive</h2>
            <Link href="/archive" className="small">All stories</Link>
          </div>
          <ul className="earlier-list">
            {intro.earlier.map((s) => (
              <li key={s.id}>
                <Link href={`/story/${s.id}`} className="earlier-item">
                  <CoverChip story={s} />
                  <span className="grow">
                    <span className="ar" dir="rtl" lang="ar">{s.titleAr}</span>
                    <span className="muted small block">{s.titleEn}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
