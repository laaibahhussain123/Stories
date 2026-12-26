import { settingsBody } from "@/lib/push-validate";
import { updateSettings } from "@/lib/push-store";
import { failure, json, readJson } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Changes the reminder time and timezone of one device. Never touches notification permission. */
export async function POST(req: Request) {
  const parsed = settingsBody.safeParse(await readJson(req));
  if (!parsed.success) return json(400, { error: "Pick a time on the hour or half hour, and a valid timezone." });
  try {
    const ok = await updateSettings(parsed.data.endpoint, parsed.data.auth, parsed.data.time, parsed.data.timezone);
    if (!ok) return json(404, { error: "This device isn’t subscribed. Turn reminders on first." });
    return json(200, { ok: true, time: parsed.data.time, timezone: parsed.data.timezone });
  } catch (e) {
    return failure(e);
  }
}
