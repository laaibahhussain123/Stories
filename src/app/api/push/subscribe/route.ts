import { subscribeBody } from "@/lib/push-validate";
import { saveSubscription } from "@/lib/push-store";
import { failure, json, readJson } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const parsed = subscribeBody.safeParse(await readJson(req));
  if (!parsed.success) return json(400, { error: "That doesn’t look like a valid push subscription." });
  try {
    const r = await saveSubscription(parsed.data.subscription, req.headers.get("user-agent")?.slice(0, 200) ?? null);
    if (r === "full") return json(503, { error: "This app has reached its reminder limit for friends." });
    return json(200, { ok: true });
  } catch (e) {
    return failure(e);
  }
}
