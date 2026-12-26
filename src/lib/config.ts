/**
 * Single source of truth for timezone, release and reminder rules.
 *
 * Story releases always follow India time (midnight Asia/Kolkata). Reminders are per device: each
 * subscription stores its own local time (30-minute steps) and IANA timezone, and one shared scheduler
 * (every 30 minutes) sends to whoever is due. See supabase/migrations/20261226000000_*.sql.
 */
export const SCHEDULE = {
  /** Timezone that defines "a calendar day" for story releases. */
  releaseTimeZone: "Asia/Kolkata",
  /** The scheduler runs at :00 and :30 of every hour (UTC), matching the 30-minute reminder steps. */
  reminderCron: "0,30 * * * *",
  /** A due reminder missed by the scheduler is still sent for this long, then dropped for the day. */
  graceMinutes: 180,
  /** Max subscriptions handled per batch and per call-time budget. */
  sendBatchSize: 100,
  sendConcurrency: 10,
  sendTimeBudgetMs: 45_000,
  maxSendAttempts: 3,
  /** Minimum gap between "send me a test reminder" taps for one subscription. */
  testCooldownMs: 30_000,
} as const;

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
