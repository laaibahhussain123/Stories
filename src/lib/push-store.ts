import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseEnv } from "./env";
import { MAX_ACTIVE_SUBSCRIPTIONS, SCHEDULE } from "./config";
import type { PushStore, SendOutcome, SubRow } from "./reminders";
import { minuteToTime, timeToMinute, LEGACY_TIME_ZONE, DEFAULT_REMINDER_TIME } from "./reminder-time";

/**
 * Server-only. Uses the Supabase service-role key, which never reaches the browser.
 * The tables have row-level security on and no policies, so the public anon key can read nothing.
 */
let client: SupabaseClient | null = null;
export function adminClient(): SupabaseClient {
  if (!client) {
    const { url, serviceKey } = supabaseEnv();
    client = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return client;
}

function must<T>(res: { data: T; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data;
}

export class SupabasePushStore implements PushStore {
  // The client is created on first use, so a "no new story today" run never needs database credentials.
  constructor(private injected?: SupabaseClient) {}
  private get db(): SupabaseClient {
    return this.injected ?? adminClient();
  }

  async claimBatch(now: Date, limit: number, maxAttempts: number): Promise<SubRow[]> {
    const data = must(
      await this.db.rpc("claim_due_push_batch", {
        p_now: now.toISOString(),
        p_limit: limit,
        p_max_attempts: maxAttempts,
        p_grace_minutes: SCHEDULE.graceMinutes,
      }),
      "claim_due_push_batch",
    );
    return ((data ?? []) as { id: string; endpoint: string; p256dh: string; auth: string; run_date: string }[]).map((r) => ({
      id: r.id,
      endpoint: r.endpoint,
      p256dh: r.p256dh,
      auth: r.auth,
      runDate: String(r.run_date).slice(0, 10),
    }));
  }

  async record(sub: SubRow, r: SendOutcome): Promise<void> {
    if (r.outcome === "expired") {
      // The push service says this subscription is gone for good: remove it (deliveries cascade).
      must(await this.db.from("push_subscriptions").delete().eq("id", sub.id), "delete expired");
      return;
    }
    must(
      await this.db
        .from("push_deliveries")
        .update({
          status: r.outcome === "sent" ? "sent" : "failed",
          last_error: r.error ?? null,
          updated_at: new Date().toISOString(),
        })
        .eq("run_date", sub.runDate)
        .eq("subscription_id", sub.id),
      "record delivery",
    );
  }

  async countRemaining(now: Date, maxAttempts: number): Promise<number> {
    const data = must(
      await this.db.rpc("count_due_push_remaining", {
        p_now: now.toISOString(),
        p_max_attempts: maxAttempts,
        p_grace_minutes: SCHEDULE.graceMinutes,
      }),
      "count_due_push_remaining",
    );
    return Number(data ?? 0);
  }
}

/* ---------- subscription management used by the API routes ---------- */

export type ReminderPrefs = { time?: string; timezone?: string };

/** Saves (or refreshes) a device. Without prefs an existing device keeps its saved time and timezone. */
export async function saveSubscription(
  sub: { endpoint: string; keys: { p256dh: string; auth: string } },
  userAgent: string | null,
  prefs: ReminderPrefs = {},
): Promise<"ok" | "full"> {
  const db = adminClient();
  const existing = must(
    await db.from("push_subscriptions").select("id").eq("endpoint", sub.endpoint).maybeSingle(),
    "lookup subscription",
  );
  if (!existing) {
    const { count, error } = await db
      .from("push_subscriptions")
      .select("id", { count: "exact", head: true })
      .eq("active", true);
    if (error) throw new Error(`count subscriptions: ${error.message}`);
    if ((count ?? 0) >= MAX_ACTIVE_SUBSCRIPTIONS) return "full";
  }
  const row: Record<string, unknown> = {
    endpoint: sub.endpoint,
    p256dh: sub.keys.p256dh,
    auth: sub.keys.auth,
    user_agent: userAgent,
    active: true,
    last_seen_at: new Date().toISOString(),
  };
  if (prefs.time) row.reminder_minute = timeToMinute(prefs.time);
  if (prefs.timezone) row.timezone = prefs.timezone;
  const saved = must(await db.from("push_subscriptions").upsert(row, { onConflict: "endpoint" }).select("id").single(), "save subscription");
  if (prefs.time || prefs.timezone) await skipPassedToday((saved as { id: string }).id);
  return "ok";
}

/** If the chosen time has already passed on the device's clock today, the next reminder is tomorrow. */
async function skipPassedToday(id: string): Promise<void> {
  must(await adminClient().rpc("skip_passed_reminder_today", { p_id: id, p_now: new Date().toISOString() }), "skip passed reminder");
}

export type DeviceSettings = { time: string; timezone: string };

export async function getSettings(endpoint: string, auth: string): Promise<DeviceSettings | null> {
  const row = must(
    await adminClient()
      .from("push_subscriptions")
      .select("reminder_minute, timezone")
      .eq("endpoint", endpoint)
      .eq("auth", auth)
      .eq("active", true)
      .maybeSingle(),
    "get settings",
  ) as { reminder_minute: number | null; timezone: string | null } | null;
  if (!row) return null;
  return {
    time: row.reminder_minute == null ? DEFAULT_REMINDER_TIME : minuteToTime(row.reminder_minute),
    timezone: row.timezone ?? LEGACY_TIME_ZONE,
  };
}

/** Changes a device's time and timezone. Needs the same endpoint + auth secret as unsubscribe. */
export async function updateSettings(endpoint: string, auth: string, time: string, timezone: string): Promise<boolean> {
  const rows = must(
    await adminClient()
      .from("push_subscriptions")
      .update({ reminder_minute: timeToMinute(time), timezone, last_seen_at: new Date().toISOString() })
      .eq("endpoint", endpoint)
      .eq("auth", auth)
      .eq("active", true)
      .select("id"),
    "update settings",
  ) as { id: string }[];
  if (!rows.length) return false;
  await skipPassedToday(rows[0].id);
  return true;
}

export async function removeSubscription(endpoint: string, auth: string): Promise<void> {
  must(await adminClient().from("push_subscriptions").delete().eq("endpoint", endpoint).eq("auth", auth), "remove subscription");
}

export async function findSubscription(endpoint: string, auth: string): Promise<Omit<SubRow, "runDate"> | null> {
  const row = must(
    await adminClient()
      .from("push_subscriptions")
      .select("id, endpoint, p256dh, auth")
      .eq("endpoint", endpoint)
      .eq("auth", auth)
      .eq("active", true)
      .maybeSingle(),
    "find subscription",
  );
  return (row as Omit<SubRow, "runDate"> | null) ?? null;
}

/** Returns false when a test was already sent within the cooldown (atomic: one conditional update). */
export async function claimTestSlot(id: string): Promise<boolean> {
  const cutoff = new Date(Date.now() - SCHEDULE.testCooldownMs).toISOString();
  const rows = must(
    await adminClient()
      .from("push_subscriptions")
      .update({ last_test_at: new Date().toISOString() })
      .eq("id", id)
      .or(`last_test_at.is.null,last_test_at.lt.${cutoff}`)
      .select("id"),
    "claim test slot",
  );
  return Array.isArray(rows) && rows.length > 0;
}
