import { loadStoriesFromDir } from "../src/lib/content";
import { wordCount } from "../src/lib/schema";

const { stories, errors, warnings } = loadStoriesFromDir();

for (const s of stories) {
  console.log(`  ${String(s.order).padStart(2)}  ${s.id.padEnd(28)} ${String(wordCount(s)).padStart(3)} words  [${s.theme}]  ${(s.visual?.palette ?? "neutral (no visual)").padEnd(16)} ${s.visual?.cover ? "cover " + s.visual.cover : "text cover"}`);
}
console.log(`\n${stories.length} stories checked.`);

if (warnings.length) {
  console.warn("\nWarnings:");
  warnings.forEach((w) => console.warn("  - " + w));
}
if (errors.length) {
  console.error("\nErrors:");
  errors.forEach((e) => console.error("  - " + e));
  process.exit(1);
}
console.log("Content OK.");
