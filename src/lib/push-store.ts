import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseEnv } from "./env";
import { MAX_ACTIVE_SUBSCRIPTIONS, SCHEDULE } from "./config";
import type { PushStore, SendOutcome, SubRow } from "./reminders";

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

  async claimBatch(runDate: string, limit: number, maxAttempts: number): Promise<SubRow[]> {
    const data = must(
      await this.db.rpc("claim_push_batch", { p_run_date: runDate, p_limit: limit, p_max_attempts: maxAttempts }),
      "claim_push_batch",
    );
    return (data ?? []) as SubRow[];
  }

  async record(runDate: string, sub: SubRow, r: SendOutcome): Promise<void> {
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
        .eq("run_date", runDate)
        .eq("subscription_id", sub.id),
      "record delivery",
    );
  }

  async countRemaining(runDate: string, maxAttempts: number): Promise<number> {
    const data = must(
      await this.db.rpc("count_push_remaining", { p_run_date: runDate, p_max_attempts: maxAttempts }),
      "count_push_remaining",
    );
    return Number(data ?? 0);
  }
}

/* ---------- subscription management used by the API routes ---------- */

export async function saveSubscription(
  sub: { endpoint: string; keys: { p256dh: string; auth: string } },
  userAgent: string | null,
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
  must(
    await db.from("push_subscriptions").upsert(
      {
        endpoint: sub.endpoint,
        p256dh: sub.keys.p256dh,
        auth: sub.keys.auth,
        user_agent: userAgent,
        active: true,
        last_seen_at: new Date().toISOString(),
      },
      { onConflict: "endpoint" },
    ),
    "save subscription",
  );
  return "ok";
}

export async function removeSubscription(endpoint: string, auth: string): Promise<void> {
  must(await adminClient().from("push_subscriptions").delete().eq("endpoint", endpoint).eq("auth", auth), "remove subscription");
}

export async function findSubscription(endpoint: string, auth: string): Promise<SubRow | null> {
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
  return (row as SubRow | null) ?? null;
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
