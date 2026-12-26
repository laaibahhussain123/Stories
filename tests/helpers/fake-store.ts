import { RETRY_AFTER_MS, SCHEDULE } from "@/lib/config";
import { localClock } from "@/lib/reminder-time";
import type { PushStore, SendOutcome, SubRow } from "@/lib/reminders";

type Delivery = { status: "pending" | "sent" | "failed"; attempts: number; updatedAt: number };
export type FakeSub = Omit<SubRow, "runDate"> & { timezone: string; minute: number; createdAt: number };

/** In-memory twin of claim_due_push_batch in supabase/migrations (the SQL itself is tested in sql.test.ts). */
export class FakeStore implements PushStore {
  subs = new Map<string, FakeSub>();
  deliveries = new Map<string, Delivery>();
  claimCalls: number[] = [];
  /** The clock used for retry delays. Tests move it with `advance`. */
  time = Date.parse("2026-12-18T13:30:00Z");

  add(n: number, prefix = "s", opts: { timezone?: string; minute?: number } = {}) {
    for (let i = 0; i < n; i++) {
      const id = `${prefix}${this.subs.size + 1}`;
      this.subs.set(id, {
        id,
        endpoint: `https://fcm.googleapis.com/fcm/send/${id}`,
        p256dh: "k",
        auth: "a",
        timezone: opts.timezone ?? "Asia/Kolkata",
        minute: opts.minute ?? 1140,
        createdAt: this.subs.size,
      });
    }
  }
  private key = (d: string, id: string) => `${d}|${id}`;
  private due(s: FakeSub, now: Date) {
    const c = localClock(now, s.timezone);
    return c.minute >= s.minute && c.minute < s.minute + SCHEDULE.graceMinutes ? c.date : null;
  }
  private eligible(date: string, id: string, maxAttempts: number, dueOnly: boolean) {
    const x = this.deliveries.get(this.key(date, id));
    if (!x) return true;
    if (x.status !== "failed" || x.attempts >= maxAttempts) return false;
    return !dueOnly || this.time - x.updatedAt >= RETRY_AFTER_MS;
  }
  async claimBatch(now: Date, limit: number, maxAttempts: number) {
    this.claimCalls.push(limit);
    const out: SubRow[] = [];
    for (const s of [...this.subs.values()].sort((a, b) => a.createdAt - b.createdAt)) {
      if (out.length >= limit) break;
      const date = this.due(s, now);
      if (!date || !this.eligible(date, s.id, maxAttempts, true)) continue;
      const prev = this.deliveries.get(this.key(date, s.id));
      this.deliveries.set(this.key(date, s.id), { status: "pending", attempts: (prev?.attempts ?? 0) + 1, updatedAt: this.time });
      out.push({ id: s.id, endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth, runDate: date });
    }
    return out;
  }
  async record(sub: SubRow, r: SendOutcome) {
    if (r.outcome === "expired") {
      this.subs.delete(sub.id);
      for (const k of [...this.deliveries.keys()]) if (k.endsWith(`|${sub.id}`)) this.deliveries.delete(k);
      return;
    }
    const x = this.deliveries.get(this.key(sub.runDate, sub.id))!;
    this.deliveries.set(this.key(sub.runDate, sub.id), { ...x, status: r.outcome === "sent" ? "sent" : "failed", updatedAt: this.time });
  }
  async countRemaining(now: Date, maxAttempts: number) {
    return [...this.subs.values()].filter((s) => {
      const date = this.due(s, now);
      return date && this.eligible(date, s.id, maxAttempts, false);
    }).length;
  }
}
