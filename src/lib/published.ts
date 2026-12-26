import { getAllStories } from "./content";
import { getLaunchDate } from "./config";
import { getScheduleState, type ScheduleState } from "./schedule";
import type { Story } from "./schema";

export type PublishedView = {
  state: ScheduleState;
  total: number;
  /** Only stories already released. Future stories never leave the server. */
  stories: Story[];
  launchDate: string;
};

export function getPublishedView(now: Date = new Date()): PublishedView {
  const all = getAllStories();
  const launchDate = getLaunchDate();
  const state = getScheduleState({ now, launchDate, total: all.length });
  return { state, total: all.length, stories: all.slice(0, state.published), launchDate };
}

/** The story to show on the Today screen: today's release, or the latest one when caught up. */
export function pickFeatured(view: PublishedView): Story | null {
  if (view.stories.length === 0) return null;
  return view.stories[view.stories.length - 1];
}
