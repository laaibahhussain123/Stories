import { SCHEDULE } from "./config";

/** "YYYY-MM-DD" for the calendar day that `d` falls on in `timeZone`. */
export function ymdInZone(d: Date, timeZone: string = SCHEDULE.releaseTimeZone): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

/** Whole days since 1970-01-01 for a YYYY-MM-DD string (timezone-free arithmetic). */
export function dayNumber(ymd: string): number {
  const [y, m, d] = ymd.split("-").map(Number);
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

export function addDays(ymd: string, days: number): string {
  const t = (dayNumber(ymd) + days) * 86_400_000;
  return new Date(t).toISOString().slice(0, 10);
}

export type ScheduleState = {
  /** Today's calendar date in the release timezone. */
  today: string;
  /** Days since launch day (0 on launch day, negative before launch). */
  daysSinceLaunch: number;
  /** How many stories are visible right now (0..total). */
  published: number;
  /** Order number of the story released today, or null if none is released today. */
  todayOrder: number | null;
  /** True when every story has been released and today brings nothing new. */
  caughtUp: boolean;
  beforeLaunch: boolean;
  /** Date the next story appears, or null when caught up. */
  nextReleaseDate: string | null;
};

export function getScheduleState(args: {
  now: Date;
  launchDate: string;
  total: number;
}): ScheduleState {
  const today = ymdInZone(args.now);
  const daysSinceLaunch = dayNumber(today) - dayNumber(args.launchDate);
  const beforeLaunch = daysSinceLaunch < 0;
  const published = beforeLaunch ? 0 : Math.min(args.total, daysSinceLaunch + 1);
  const todayOrder =
    !beforeLaunch && daysSinceLaunch < args.total ? daysSinceLaunch + 1 : null;
  const caughtUp = !beforeLaunch && daysSinceLaunch >= args.total;
  const nextReleaseDate = beforeLaunch
    ? args.launchDate
    : published < args.total
      ? addDays(args.launchDate, published)
      : null;
  return { today, daysSinceLaunch, published, todayOrder, caughtUp, beforeLaunch, nextReleaseDate };
}
