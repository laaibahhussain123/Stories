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
 * Called every 30 minutes by Supabase Cron with "Authorization: Bearer <CRON_SECRET>". Each run sends only to the
 * devices whose own local reminder time has arrived. Safe to call again at any time: a device is never
 * notified twice for the same local date.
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
