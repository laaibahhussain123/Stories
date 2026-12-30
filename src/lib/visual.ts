import { getPalette, type PaletteId } from "./palettes";
import { wordCount, type Story } from "./schema";

/** What a cover needs, so lists can carry a small serialisable summary instead of whole stories. */
export type CoverInfo = {
  id: string;
  order: number;
  titleAr: string;
  titleEn: string;
  theme: string;
  palette: PaletteId;
  cover?: string;
  coverAlt?: string;
};

export function coverInfo(s: Story): CoverInfo {
  return {
    id: s.id,
    order: s.order,
    titleAr: s.title.ar,
    titleEn: s.title.en,
    theme: s.theme,
    palette: getPalette(s.visual?.palette).id,
    cover: s.visual?.cover,
    coverAlt: s.visual?.coverAlt,
  };
}

/** Beginner reading speed is slow: about 40 words a minute, never below 2 minutes. */
export function readMinutes(s: Story): number {
  return Math.max(2, Math.round(wordCount(s) / 40));
}
