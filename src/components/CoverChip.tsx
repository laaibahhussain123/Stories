import { paletteVars } from "@/lib/palettes";
import type { CoverInfo } from "@/lib/visual";

/** Small square of a story's look for lists: its palette, the story number, and its artwork when it has any. */
export function CoverChip({ story }: { story: Pick<CoverInfo, "palette" | "order" | "cover"> }) {
  return (
    <span className={story.cover ? "chip-art has-art" : "chip-art"} style={paletteVars(story.palette) as React.CSSProperties} data-palette={story.palette}>
      <span className="chip-num">{story.order}</span>
      {story.cover && <img src={story.cover} alt="" width={56} height={56} loading="lazy" decoding="async" />}
    </span>
  );
}
