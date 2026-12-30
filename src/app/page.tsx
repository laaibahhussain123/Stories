import Link from "next/link";
import { getPublishedView, pickFeatured } from "@/lib/published";
import { getPalette } from "@/lib/palettes";
import { coverInfo, readMinutes } from "@/lib/visual";
import { StoryExperience } from "@/components/StoryExperience";

// The answer depends on the clock (midnight in Asia/Kolkata), so never prerender it.
export const dynamic = "force-dynamic";

export default function TodayPage() {
  const view = getPublishedView();
  const story = pickFeatured(view);

  if (view.state.beforeLaunch || !story) {
    return (
      <section className="card center">
        <h1>Coming soon</h1>
        <p>The first story appears on {view.launchDate} (India time).</p>
      </section>
    );
  }

  return (
    <>
      {view.state.caughtUp && (
        <section className="card center">
          <h2>You’re all caught up</h2>
          <p className="muted">
            You’ve reached the newest of {view.total} stories. New ones are added in batches. Meanwhile, the{" "}
            <Link href="/archive">archive</Link> has everything.
          </p>
        </section>
      )}
      <StoryExperience
        key={story.id}
        story={story}
        heading={view.state.caughtUp ? "Latest story" : "Today’s story"}
        intro={{ minutes: readMinutes(story), earlier: view.stories.slice(-3, -1).reverse().map(coverInfo) }}
      />
      <p className="muted small center nudge">
        Want a nudge? Pick your daily reminder time in <Link href="/settings">Settings</Link>.
      </p>
    </>
  );
}

export function generateViewport() {
  const story = pickFeatured(getPublishedView());
  return { themeColor: getPalette(story?.visual?.palette).head };
}
