import { subscribeBody } from "@/lib/push-validate";
import { getSettings, removeSubscription, saveSubscription } from "@/lib/push-store";
import { failure, json, readJson } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const parsed = subscribeBody.safeParse(await readJson(req));
  if (!parsed.success) return json(400, { error: "That doesn’t look like a valid push subscription." });
  try {
    let { time, timezone } = parsed.data;
    const old = parsed.data.replaces;
    if (old && (!time || !timezone)) {
      const prev = await getSettings(old.endpoint, old.auth);
      time ??= prev?.time;
      timezone ??= prev?.timezone;
    }
    const r = await saveSubscription(parsed.data.subscription, req.headers.get("user-agent")?.slice(0, 200) ?? null, { time, timezone });
    if (old && r === "ok" && old.endpoint !== parsed.data.subscription.endpoint) await removeSubscription(old.endpoint, old.auth);
    if (r === "full") return json(503, { error: "This app has reached its reminder limit for friends." });
    return json(200, { ok: true });
  } catch (e) {
    return failure(e);
  }
}
