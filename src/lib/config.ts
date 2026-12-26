/**
 * Single source of truth for timezone, release and reminder rules.
 *
 * To move from one fixed India-time reminder to "each reader's local 7 p.m." later:
 * store a `timezone` per push subscription and change only `reminderRule()` plus the cron
 * cadence (hourly instead of daily). Nothing else needs to know about the clock.
 */
export const SCHEDULE = {
  /** Timezone that defines "a calendar day" for story releases. */
  releaseTimeZone: "Asia/Kolkata",
  /** Fixed launch reminder: 19:00 in `reminderTimeZone`. */
  reminderHour: 19,
  reminderTimeZone: "Asia/Kolkata",
  /** 19:00 IST == 13:30 UTC (IST is UTC+5:30, no DST). Used in docs and the Supabase Cron SQL. */
  reminderCronUtc: "30 13 * * *",
  /** Max subscriptions handled per batch and per call-time budget. */
  sendBatchSize: 100,
  sendConcurrency: 10,
  sendTimeBudgetMs: 45_000,
  maxSendAttempts: 3,
  /** Minimum gap between "send me a test reminder" taps for one subscription. */
  testCooldownMs: 30_000,
} as const;

/** Which timezone's 7 p.m. applies to a subscription. Today: everyone gets India time. */
export function reminderRule(_subscription?: { timezone?: string | null }) {
  return { timeZone: SCHEDULE.reminderTimeZone, hour: SCHEDULE.reminderHour };
}

const YMD = /^\d{4}-\d{2}-\d{2}$/;

/**
 * LAUNCH_DATE is explicit so redeploys never reset the schedule.
 * In production a missing value is an error; in dev we fall back to "today" with a warning.
 */
export function getLaunchDate(env: Record<string, string | undefined> = process.env): string {
  const raw = env.LAUNCH_DATE?.trim();
  if (raw) {
    if (!YMD.test(raw)) throw new Error(`LAUNCH_DATE must be YYYY-MM-DD, got "${raw}"`);
    return raw;
  }
  if (env.NODE_ENV === "production") {
    throw new Error("LAUNCH_DATE is not set. Add it in Vercel -> Settings -> Environment Variables.");
  }
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: SCHEDULE.releaseTimeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  console.warn(`[config] LAUNCH_DATE not set; using today (${today}) for local dev only.`);
  return today;
}

/** Safety cap so a bot cannot fill the free database with fake subscriptions. */
export const MAX_ACTIVE_SUBSCRIPTIONS = 300;
/** Retry a failed delivery no sooner than this (milliseconds) and never more than SCHEDULE.maxSendAttempts times. */
export const RETRY_AFTER_MS = 5 * 60_000;
