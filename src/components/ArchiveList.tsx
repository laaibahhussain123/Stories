"use client";

import Link from "next/link";
import { useProgress } from "@/lib/progress";
import type { CoverInfo } from "@/lib/visual";
import { CoverChip } from "./CoverChip";

export type ArchiveItem = CoverInfo & { releasedOn: string };

export function ArchiveList({ items }: { items: ArchiveItem[] }) {
  const progress = useProgress();
  return (
    <ul className="list">
      {[...items].reverse().map((s) => {
        const p = progress.stories[s.id];
        return (
          <li key={s.id}>
            <Link href={`/story/${s.id}`} className="list-item" data-story={s.id}>
              <CoverChip story={s} />
              <span className="grow">
                <span className="ar" dir="rtl" lang="ar">
                  {s.titleAr}
                </span>
                <span className="muted small block">{s.titleEn}</span>
                <span className="muted small block">{s.releasedOn}</span>
              </span>
              <span className={p?.completedAt ? "pill done" : "pill"}>{p?.completedAt ? "Done" : "New"}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
