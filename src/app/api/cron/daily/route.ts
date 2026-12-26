import { isAuthorizedCron } from "@/lib/cron-auth";
import { getAllStories } from "@/lib/content";
import { getLaunchDate } from "@/lib/config";
import { runDailyReminders } from "@/lib/reminders";
import { SupabasePushStore } from "@/lib/push-store";
import { makeSender } from "@/lib/sender";
import { failure, json } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Called once a day by Supabase Cron (13:30 UTC = 19:00 IST) with "Authorization: Bearer <CRON_SECRET>".
 * Safe to call again at any time: a device that was already notified for the day is never notified twice.
 */
export async function POST(req: Request) {
  if (!isAuthorizedCron(req.headers.get("authorization"), process.env.CRON_SECRET)) {
    return json(401, { error: "Unauthorized" });
  }
  try {
    const stories = getAllStories().map((s) => ({ order: s.order, titleAr: s.title.ar }));
    const summary = await runDailyReminders({
      now: new Date(),
      launchDate: getLaunchDate(),
      stories,
      // Nothing below touches the database or push services when there is no new story today.
      store: new SupabasePushStore(),
      send: lazySender(),
    });
    console.log("[cron/daily]", JSON.stringify(summary));
    return json(200, summary);
  } catch (e) {
    return failure(e);
  }
}

// Build the sender (reads VAPID env) only when a message is actually going out.
function lazySender() {
  let send: ReturnType<typeof makeSender> | null = null;
  return (...args: Parameters<ReturnType<typeof makeSender>>) => (send ??= makeSender())(...args);
}
