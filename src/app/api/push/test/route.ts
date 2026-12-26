import { identifyBody } from "@/lib/push-validate";
import { claimTestSlot, findSubscription, removeSubscription } from "@/lib/push-store";
import { makeSender } from "@/lib/sender";
import { failure, json, readJson } from "@/lib/http";
import { SCHEDULE } from "@/lib/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Sends one notification to the subscription named in the body, and to nobody else. */
export async function POST(req: Request) {
  const parsed = identifyBody.safeParse(await readJson(req));
  if (!parsed.success) return json(400, { error: "Invalid request." });
  try {
    const sub = await findSubscription(parsed.data.endpoint, parsed.data.auth);
    if (!sub) return json(404, { error: "This device isn’t subscribed. Turn reminders on first." });
    if (!(await claimTestSlot(sub.id))) {
      return json(429, { error: `Please wait ${Math.ceil(SCHEDULE.testCooldownMs / 1000)} seconds between tests.` });
    }
    const send = makeSender();
    const res = await send(
      sub,
      { title: "Test reminder", body: "Reminders are working on this device.", url: "/", tag: "test-reminder" },
      { topic: "test-reminder", ttlSeconds: 60 },
    );
    if (res.outcome === "expired") {
      await removeSubscription(parsed.data.endpoint, parsed.data.auth);
      return json(410, { error: "This device’s subscription expired. Turn reminders off and on again." });
    }
    if (res.outcome === "failed") return json(502, { error: "The browser’s push service didn’t accept the message. Try again soon." });
    return json(200, { ok: true });
  } catch (e) {
    return failure(e);
  }
}
