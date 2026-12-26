import { RETRY_AFTER_MS } from "@/lib/config";
import type { PushStore, SendOutcome, SubRow } from "@/lib/reminders";

type Delivery = { status: "pending" | "sent" | "failed"; attempts: number; updatedAt: number };

/** In-memory twin of the SQL in supabase/migrations: same claim, retry and expiry rules. */
export class FakeStore implements PushStore {
  subs = new Map<string, SubRow>();
  deliveries = new Map<string, Delivery>();
  claimCalls: number[] = [];
  time = Date.parse("2026-12-18T13:30:00Z");

  add(n: number, prefix = "s") {
    for (let i = 0; i < n; i++) {
      const id = `${prefix}${this.subs.size + 1}`;
      this.subs.set(id, { id, endpoint: `https://fcm.googleapis.com/fcm/send/${id}`, p256dh: "k", auth: "a" });
    }
  }
  private key = (d: string, id: string) => `${d}|${id}`;
  private eligible(d: string, id: string, maxAttempts: number, dueOnly: boolean) {
    const x = this.deliveries.get(this.key(d, id));
    if (!x) return true;
    if (x.status !== "failed" || x.attempts >= maxAttempts) return false;
    return !dueOnly || this.time - x.updatedAt >= RETRY_AFTER_MS;
  }
  async claimBatch(d: string, limit: number, maxAttempts: number) {
    this.claimCalls.push(limit);
    const out: SubRow[] = [];
    for (const s of this.subs.values()) {
      if (out.length >= limit) break;
      if (!this.eligible(d, s.id, maxAttempts, true)) continue;
      const prev = this.deliveries.get(this.key(d, s.id));
      this.deliveries.set(this.key(d, s.id), { status: "pending", attempts: (prev?.attempts ?? 0) + 1, updatedAt: this.time });
      out.push(s);
    }
    return out;
  }
  async record(d: string, sub: SubRow, r: SendOutcome) {
    if (r.outcome === "expired") {
      this.subs.delete(sub.id);
      this.deliveries.delete(this.key(d, sub.id));
      return;
    }
    const x = this.deliveries.get(this.key(d, sub.id))!;
    this.deliveries.set(this.key(d, sub.id), { ...x, status: r.outcome === "sent" ? "sent" : "failed", updatedAt: this.time });
  }
  async countRemaining(d: string, maxAttempts: number) {
    return [...this.subs.keys()].filter((id) => this.eligible(d, id, maxAttempts, false)).length;
  }
}
