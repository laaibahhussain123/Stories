import { getPalette, paletteCss } from "@/lib/palettes";

/**
 * Gives a whole screen one story's look. The <style> sets the palette variables on :root (page background,
 * header, buttons, featured words, bottom tabs), and it disappears when you navigate away.
 * A story with no palette gets the neutral one.
 */
export function ThemeScope({ palette, children }: { palette?: string | null; children: React.ReactNode }) {
  const id = getPalette(palette).id;
  return (
    <div className="scope" data-palette={id}>
      <style data-palette-css={id} dangerouslySetInnerHTML={{ __html: paletteCss(id) }} />
      {children}
    </div>
  );
}
