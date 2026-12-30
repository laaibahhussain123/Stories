/**
 * Story palettes: the single source of truth for how a story looks.
 *
 * A story picks one with `"visual": { "palette": "<id>" }` in its JSON. The same shared Today / Reader /
 * Archive components turn the palette into CSS variables, so a new story needs no new code.
 * Every palette keeps the reading surface (`card` + `ink`) near-white and high-contrast; colour lives in the
 * page background, the header, the primary button and the featured-word highlight.
 * tests/palettes.test.ts checks the WCAG contrast of every pair below.
 */
export const PALETTE_IDS = [
  "lavender-sun",
  "midnight-silver",
  "apricot-dawn",
  "rose-clay",
  "ocean-teal",
  "sage-garden",
  "neutral",
] as const;
export type PaletteId = (typeof PALETTE_IDS)[number];

export type Palette = {
  id: PaletteId;
  name: string;
  /** One line for authors: when to pick it. */
  mood: string;
  bg: string; // page background (top of gradient fades to bg)
  bg2: string;
  head: string; // header / cover gradient
  head2: string;
  headInk: string; // text on the header and text covers
  card: string; // the reading surface
  ink: string;
  muted: string;
  line: string;
  primary: string; // primary button, links, active tab
  primaryInk: string;
  accent: string; // featured-word text
  accentBg: string; // featured-word highlight
  chip: string; // small label on covers
  chipInk: string;
};

export const PALETTES: Record<PaletteId, Palette> = {
  "lavender-sun": {
    id: "lavender-sun", name: "Lavender & sun", mood: "playful, busy, everyday mix-ups",
    bg: "#ece6ff", bg2: "#dcd2ff", head: "#d6cbff", head2: "#bba9f7", headInk: "#25125f",
    card: "#fffefb", ink: "#1d1538", muted: "#53477a", line: "#d9cff5",
    primary: "#4a2db0", primaryInk: "#ffffff", accent: "#3a1c8c", accentBg: "#ffe27a", chip: "#ffe27a", chipInk: "#3a1c8c",
  },
  "midnight-silver": {
    id: "midnight-silver", name: "Midnight & silver", mood: "night, moon, stations, libraries, quiet mysteries",
    bg: "#d3dbec", bg2: "#b8c4df", head: "#14214a", head2: "#2a3c75", headInk: "#eef2fb",
    card: "#f6f8fc", ink: "#101a33", muted: "#434f6e", line: "#c3cce0",
    primary: "#1b2b5e", primaryInk: "#ffffff", accent: "#102f73", accentBg: "#c9d8f6", chip: "#dfe5f2", chipInk: "#14214a",
  },
  "apricot-dawn": {
    id: "apricot-dawn", name: "Apricot dawn", mood: "bread, kitchens, sunrise or sunset, warmth",
    bg: "#fff0dc", bg2: "#ffdcb5", head: "#fbb26b", head2: "#f09a4d", headInk: "#34180a",
    card: "#fffaf3", ink: "#2e1a0a", muted: "#684830", line: "#f1d3ad",
    primary: "#9a3a0a", primaryInk: "#ffffff", accent: "#7f2f00", accentBg: "#ffd9a8", chip: "#fff0dc", chipInk: "#5d2a08",
  },
  "rose-clay": {
    id: "rose-clay", name: "Rose & clay", mood: "celebrations, family, tableware, gentle emotions",
    bg: "#fbe8ee", bg2: "#f6cfdb", head: "#f2a7bd", head2: "#e58aa8", headInk: "#47102a",
    card: "#fffafb", ink: "#2f1220", muted: "#6a3f52", line: "#f0cbd8",
    primary: "#8a1f4b", primaryInk: "#ffffff", accent: "#781540", accentBg: "#ffd0e0", chip: "#fff0f4", chipInk: "#6a1237",
  },
  "ocean-teal": {
    id: "ocean-teal", name: "Ocean teal", mood: "honest choices, streets, shops, cool-headed decisions",
    bg: "#e0f2f2", bg2: "#c2e5e8", head: "#7fcdd0", head2: "#52b4bf", headInk: "#052f38",
    card: "#fbffff", ink: "#0d2a30", muted: "#3d5f67", line: "#bddde0",
    primary: "#0b5d6b", primaryInk: "#ffffff", accent: "#8a2a0e", accentBg: "#ffd8c9", chip: "#e8fafa", chipInk: "#064652",
  },
  "sage-garden": {
    id: "sage-garden", name: "Sage garden", mood: "plants, flowers, patience, grandparents",
    bg: "#e7f1e3", bg2: "#d0e5c9", head: "#a4d29d", head2: "#7dbb80", headInk: "#0e2f15",
    card: "#fbfef9", ink: "#14281a", muted: "#44604a", line: "#c8dec2",
    primary: "#1e6638", primaryInk: "#ffffff", accent: "#751d5a", accentBg: "#f6d4ec", chip: "#effaec", chipInk: "#14462a",
  },
  /** The intentional fallback: a cool, quiet grey-blue, used for any story without `visual` metadata. */
  neutral: {
    id: "neutral", name: "Neutral", mood: "fallback for stories with no visual metadata",
    bg: "#eef1f5", bg2: "#dfe5ec", head: "#dde3ea", head2: "#c8d1dc", headInk: "#1b2531",
    card: "#ffffff", ink: "#18202a", muted: "#4a5766", line: "#d2d9e2",
    primary: "#2c3e52", primaryInk: "#ffffff", accent: "#7a3500", accentBg: "#ffe6c2", chip: "#f4f6f9", chipInk: "#1b2531",
  },
};

/** Unknown or missing ids fall back to neutral, so a typo can never break a page. */
export function getPalette(id?: string | null): Palette {
  return (id && (PALETTES as Record<string, Palette | undefined>)[id]) || PALETTES.neutral;
}

/** The CSS variables the shared components read. */
export function paletteVars(id?: string | null): Record<string, string> {
  const p = getPalette(id);
  return {
    "--bg": p.bg, "--bg-2": p.bg2, "--head": p.head, "--head-2": p.head2, "--head-ink": p.headInk,
    "--card": p.card, "--ink": p.ink, "--muted": p.muted, "--line": p.line,
    "--teal": p.primary, "--teal-ink": p.primaryInk, "--accent": p.accent, "--accent-bg": p.accentBg,
    "--chip": p.chip, "--chip-ink": p.chipInk,
  };
}

/** `:root{...}` for a whole screen. Rendered by <ThemeScope>, so one story = one page-wide look. */
export function paletteCss(id?: string | null): string {
  const body = Object.entries(paletteVars(id)).map(([k, v]) => `${k}:${v}`).join(";");
  return `:root{${body}}`;
}

export const DEFAULT_COVER_DIR = "/covers/";
