"use client";

import { useEffect, useRef, useState } from "react";
import type { CoverInfo } from "@/lib/visual";
import { ThemeIcon } from "./Icons";

/** Eight-pointed star tile, tinted by the palette. Calm, behind the title, never behind reading text. */
function Pattern() {
  return (
    <svg className="cover-pattern" aria-hidden focusable="false">
      <defs>
        <pattern id="cv-star" width="44" height="44" patternUnits="userSpaceOnUse">
          <path d="M22 4l4.6 8.4L35 8.8l-3.6 8.6L40 22l-8.6 4.6L35 35.2l-8.4-3.6L22 40l-4.6-8.4L9 35.2l3.6-8.6L4 22l8.6-4.6L9 8.8l8.4 3.6z" fill="none" stroke="currentColor" strokeWidth="1.2" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#cv-star)" />
    </svg>
  );
}

/**
 * The cover area, one component for every story.
 * - With artwork: the picture sits in the cover, the Arabic title below or beside it (never over it).
 * - Without artwork (or if the file fails to load): a text cover in the story's palette: pattern, icon, title.
 * "hero" is the large Today card; "banner" is the compact header of the Reader.
 */
export function StoryCover({
  story,
  variant,
  eyebrow,
  onBack,
  showSub = true,
}: {
  story: CoverInfo;
  variant: "hero" | "banner";
  eyebrow: string;
  onBack?: () => void;
  /** Whether the English title shows (the Reader hides it until "Show translation"). */
  showSub?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const imgRef = useRef<HTMLImageElement>(null);
  // The picture can fail before React attaches onError (server-rendered page), so check once after mount too.
  useEffect(() => {
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth === 0) setFailed(true);
  }, [story.cover]);
  const art = story.cover && !failed ? story.cover : null;
  const mode = art ? "image" : "text";

  return (
    <header className={`cover ${variant}`} data-cover={mode} data-story={story.id}>
      <Pattern />
      <div className="cover-top">
        {onBack && (
          <button className="cover-back" onClick={onBack} aria-label="Back to today’s card">
            <span aria-hidden>‹</span>
          </button>
        )}
        <span className="cover-chip">{eyebrow}</span>
      </div>
      {art ? (
        <img
          ref={imgRef}
          className="cover-art"
          src={art}
          alt={story.coverAlt ?? ""}
          width={640}
          height={400}
          decoding="async"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="cover-emblem" aria-hidden>
          <ThemeIcon theme={story.theme} size={variant === "hero" ? 44 : 26} />
        </span>
      )}
      <div className="cover-text">
        <h1 className="ar cover-title" dir="rtl" lang="ar">
          {story.titleAr}
        </h1>
        {showSub && <p className="cover-sub">{story.titleEn}</p>}
      </div>
    </header>
  );
}
