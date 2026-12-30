import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PALETTE_IDS, PALETTES, getPalette, paletteCss, paletteVars } from "@/lib/palettes";
import { loadStoriesFromDir, getAllStories } from "@/lib/content";
import { storySchema, visualSchema } from "@/lib/schema";
import { coverInfo } from "@/lib/visual";

function lum(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

describe("palettes are accessible", () => {
  for (const id of PALETTE_IDS) {
    const p = PALETTES[id];
    it(`${id}: text pairs meet WCAG`, () => {
      expect(ratio(p.ink, p.card), "reading text").toBeGreaterThanOrEqual(7);
      expect(ratio(p.ink, p.bg), "text on page").toBeGreaterThanOrEqual(7);
      expect(ratio(p.muted, p.card), "muted on card").toBeGreaterThanOrEqual(4.5);
      expect(ratio(p.muted, p.bg2), "muted on darkest page tone").toBeGreaterThanOrEqual(4.5);
      expect(ratio(p.primaryInk, p.primary), "primary button").toBeGreaterThanOrEqual(4.5);
      expect(ratio(p.primary, p.bg), "links on page").toBeGreaterThanOrEqual(4.5);
      expect(ratio(p.headInk, p.head), "header text").toBeGreaterThanOrEqual(4.5);
      expect(ratio(p.headInk, p.head2), "header text, far end of gradient").toBeGreaterThanOrEqual(4.5);
      expect(ratio(p.accent, p.accentBg), "featured word").toBeGreaterThanOrEqual(4.5);
      expect(ratio(p.accent, p.card), "featured word on card").toBeGreaterThanOrEqual(4.5);
      expect(ratio(p.chipInk, p.chip), "cover label").toBeGreaterThanOrEqual(4.5);
    });
  }
  it("the six story palettes differ in page background, header, button and highlight", () => {
    const six = PALETTE_IDS.filter((i) => i !== "neutral").map((i) => PALETTES[i]);
    expect(six).toHaveLength(6);
    for (const key of ["bg", "head", "primary", "accentBg"] as const) expect(new Set(six.map((p) => p[key])).size, key).toBe(6);
  });
  it("unknown or missing ids fall back to neutral, and css carries every variable", () => {
    expect(getPalette(undefined).id).toBe("neutral");
    expect(getPalette("nope").id).toBe("neutral");
    for (const k of ["--bg", "--head", "--teal", "--accent-bg", "--card", "--ink"]) expect(paletteVars("rose-clay")).toHaveProperty(k);
    expect(paletteCss("rose-clay")).toContain(PALETTES["rose-clay"].head);
  });
});

describe("story visuals", () => {
  const stories = getAllStories();
  const publicDir = path.join(process.cwd(), "public");

  it("every existing story has a palette", () => {
    for (const s of stories) expect(s.visual?.palette, s.id).toBeTruthy();
    expect(stories).toHaveLength(14);
  });
  it("the first batch of three has covers with alt text, and the files exist", () => {
    const withCover = stories.filter((s) => s.visual?.cover);
    expect(withCover.map((s) => s.order)).toEqual([1, 6, 12]);
    expect(new Set(withCover.map((s) => s.visual!.palette)).size).toBe(3);
    for (const s of withCover) {
      expect(s.visual!.coverAlt!.length).toBeGreaterThan(10);
      expect(fs.existsSync(path.join(publicDir, s.visual!.cover!)), s.id).toBe(true);
    }
  });
  it("covers do not contain scripts or external references", () => {
    for (const f of fs.readdirSync(path.join(publicDir, "covers"))) {
      const svg = fs.readFileSync(path.join(publicDir, "covers", f), "utf8");
      expect(svg, f).not.toMatch(/<script|href=["']http|xlink:href|<image|<foreignObject/i);
    }
  });
  it("a cover needs alt text and a safe path", () => {
    expect(visualSchema.safeParse({ palette: "rose-clay", cover: "/covers/x.svg" }).success).toBe(false);
    expect(visualSchema.safeParse({ palette: "rose-clay", cover: "/covers/x.svg", coverAlt: "A thing" }).success).toBe(true);
    expect(visualSchema.safeParse({ cover: "https://evil.example/x.svg", coverAlt: "x" }).success).toBe(false);
    expect(visualSchema.safeParse({ palette: "hot-pink" }).success).toBe(false);
    expect(visualSchema.safeParse({}).success).toBe(true);
  });
  it("a story with no visual gets the neutral palette and a text cover", () => {
    const s = structuredClone(stories[0]);
    delete s.visual;
    expect(storySchema.safeParse(s).success).toBe(true);
    const info = coverInfo(s);
    expect(info.palette).toBe("neutral");
    expect(info.cover).toBeUndefined();
  });
  it("a cover that points at a missing file is dropped with a warning", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "vis-"));
    fs.mkdirSync(path.join(root, "content", "stories"), { recursive: true });
    fs.mkdirSync(path.join(root, "public"), { recursive: true });
    const base = structuredClone(stories[0]);
    base.visual = { palette: "sage-garden", cover: "/covers/not-there.svg", coverAlt: "Nothing" };
    fs.writeFileSync(path.join(root, "content", "stories", "01-x.json"), JSON.stringify(base));
    fs.copyFileSync(path.join(process.cwd(), "content", "glossary.json"), path.join(root, "content", "glossary.json"));
    const r = loadStoriesFromDir(path.join(root, "content", "stories"));
    expect(r.errors).toEqual([]);
    expect(r.stories[0].visual?.cover).toBeUndefined();
    expect(r.stories[0].visual?.palette).toBe("sage-garden");
    expect(r.warnings.join("\n")).toContain("not-there.svg");
  });
});
