import { SCHEDULE, RETRY_AFTER_MS } from "./config";
import { getScheduleState } from "./schedule";

export type SubRow = { id: string; endpoint: string; p256dh: string; auth: string };
export type SendOutcome = { outcome: "sent" | "failed" | "expired"; error?: string };
export type NotificationPayload = { title: string; body: string; url: string; tag: string };

/** Storage the sender needs. The Supabase version lives in push-store.ts; tests use an in-memory one. */
export interface PushStore {
  /**
   * Atomically claims up to `limit` active subscriptions that have not been delivered to for `runDate`
   * (plus failed ones that are due a retry) and marks them pending. Two callers never get the same row.
   */
  claimBatch(runDate: string, limit: number, maxAttempts: number): Promise<SubRow[]>;
  record(runDate: string, sub: SubRow, result: SendOutcome): Promise<void>;
  countRemaining(runDate: string, maxAttempts: number): Promise<number>;
}

export type Sender = (sub: SubRow, payload: NotificationPayload, opts: { topic: string; ttlSeconds: number }) => Promise<SendOutcome>;

export type StoryHead = { order: number; titleAr: string };

/** One place that decides what the daily notification says and where tapping it goes. */
export function buildDailyPayload(story: StoryHead, runDate: string): NotificationPayload {
  return {
    title: "Your Arabic story is ready",
    body: `Story ${story.order}: ${story.titleAr}`,
    url: "/", // the Today screen always shows the newest released story
    tag: `daily-${runDate}`,
  };
}

export type RunSummary = {
  status: "skipped" | "complete" | "partial";
  reason?: "before-launch" | "caught-up";
  runDate: string;
  storyOrder: number | null;
  claimed: number;
  sent: number;
  expired: number;
  failed: number;
  remaining: number;
};

export async function runDailyReminders(args: {
  now: Date;
  launchDate: string;
  stories: StoryHead[]; // sorted by order
  store: PushStore;
  send: Sender;
  clock?: () => number;
  batchSize?: number;
  concurrency?: number;
  timeBudgetMs?: number;
}): Promise<RunSummary> {
  const { store, send } = args;
  const clock = args.clock ?? Date.now;
  const batchSize = args.batchSize ?? SCHEDULE.sendBatchSize;
  const concurrency = args.concurrency ?? SCHEDULE.sendConcurrency;
  const budget = args.timeBudgetMs ?? SCHEDULE.sendTimeBudgetMs;

  const state = getScheduleState({ now: args.now, launchDate: args.launchDate, total: args.stories.length });
  const summary: RunSummary = {
    status: "complete",
    runDate: state.today,
    storyOrder: state.todayOrder,
    claimed: 0,
    sent: 0,
    expired: 0,
    failed: 0,
    remaining: 0,
  };

  // No new story today: nothing to announce, and the database is not touched.
  if (state.todayOrder === null) {
    return { ...summary, status: "skipped", reason: state.beforeLaunch ? "before-launch" : "caught-up" };
  }

  const story = args.stories[state.todayOrder - 1];
  const payload = buildDailyPayload(story, state.today);
  const opts = { topic: `daily-${state.today}`, ttlSeconds: 6 * 3600 };
  const started = clock();

  while (clock() - started < budget) {
    const batch = await store.claimBatch(state.today, batchSize, SCHEDULE.maxSendAttempts);
    if (batch.length === 0) break;
    summary.claimed += batch.length;

    for (let i = 0; i < batch.length; i += concurrency) {
      const chunk = batch.slice(i, i + concurrency);
      await Promise.all(
        chunk.map(async (sub) => {
          let result: SendOutcome;
          try {
            result = await send(sub, payload, opts);
          } catch (e) {
            result = { outcome: "failed", error: String((e as Error)?.message ?? e).slice(0, 200) };
          }
          await store.record(state.today, sub, result);
          summary[result.outcome === "sent" ? "sent" : result.outcome === "expired" ? "expired" : "failed"]++;
        }),
      );
    }
  }

  summary.remaining = await store.countRemaining(state.today, SCHEDULE.maxSendAttempts);
  // Rows that failed recently are "remaining" but not due yet; they are picked up by the next call.
  summary.status = summary.remaining > 0 ? "partial" : "complete";
  return summary;
}

export { RETRY_AFTER_MS };
