import { getPublishedView } from "@/lib/published";
import { ReviewClient } from "@/components/ReviewClient";

export const dynamic = "force-dynamic";

export default function ReviewPage() {
  const view = getPublishedView();
  const pool = view.stories.flatMap((s) => s.vocab);
  return (
    <>
      <h1>Review</h1>
      <ReviewClient pool={pool} />
    </>
  );
}
