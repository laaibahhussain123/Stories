import { getPublishedView } from "@/lib/published";
import { addDays } from "@/lib/schedule";
import { ArchiveList } from "@/components/ArchiveList";

export const dynamic = "force-dynamic";

export default function ArchivePage() {
  const view = getPublishedView();
  const items = view.stories.map((s) => ({
    id: s.id,
    order: s.order,
    titleAr: s.title.ar,
    titleEn: s.title.en,
    releasedOn: addDays(view.launchDate, s.order - 1),
  }));
  return (
    <>
      <h1>Archive</h1>
      {items.length === 0 ? (
        <p className="muted">No stories yet. The first one appears on {view.launchDate}.</p>
      ) : (
        <ArchiveList items={items} />
      )}
      {view.state.caughtUp && <p className="muted center">You’ve read everything released so far. New batches are added over time.</p>}
    </>
  );
}
