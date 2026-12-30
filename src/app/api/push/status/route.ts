import { identifyBody } from "@/lib/push-validate";
import { getSettings } from "@/lib/push-store";
import { failure, json, readJson } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** What this device has saved on the server, so Settings shows the real time after a reload. */
export async function POST(req: Request) {
  const parsed = identifyBody.safeParse(await readJson(req));
  if (!parsed.success) return json(400, { error: "Invalid request." });
  try {
    const s = await getSettings(parsed.data.endpoint, parsed.data.auth);
    return json(200, s ? { active: true, ...s } : { active: false });
  } catch (e) {
    return failure(e);
  }
}
