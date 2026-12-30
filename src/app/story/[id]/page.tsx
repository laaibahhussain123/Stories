import { notFound } from "next/navigation";
import { getPublishedView } from "@/lib/published";
import { getPalette } from "@/lib/palettes";
import { StoryExperience } from "@/components/StoryExperience";

export const dynamic = "force-dynamic";

export default async function StoryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const view = getPublishedView();
  // Only released stories are ever found here; future ones 404 until their day.
  const story = view.stories.find((s) => s.id === id);
  if (!story) notFound();
  return <StoryExperience key={story.id} story={story} heading="Archive" />;
}

export async function generateViewport({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const story = getPublishedView().stories.find((s) => s.id === id);
  return { themeColor: getPalette(story?.visual?.palette).head };
}
