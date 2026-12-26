import { identifyBody } from "@/lib/push-validate";
import { removeSubscription } from "@/lib/push-store";
import { failure, json, readJson } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const parsed = identifyBody.safeParse(await readJson(req));
  if (!parsed.success) return json(400, { error: "Invalid request." });
  try {
    await removeSubscription(parsed.data.endpoint, parsed.data.auth); // idempotent: fine if already gone
    return json(200, { ok: true });
  } catch (e) {
    return failure(e);
  }
}
