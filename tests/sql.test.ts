import { describe, it, expect, beforeAll, beforeEach } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";

/**
 * Runs the REAL migration SQL in an in-process Postgres (WASM), so the scheduler logic that decides
 * "who is due now" is tested for real, not through a lookalike.
 */
let db: PGlite;
const dir = path.join(process.cwd(), "supabase", "migrations");

beforeAll(async () => {
  db = new PGlite();
  // Stand-ins for the roles Supabase provides.
  await db.exec(`create role anon; create role authenticated; create role service_role;`);
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    await db.exec(fs.readFileSync(path.join(dir, f), "utf8"));
  }
});

beforeEach(async () => {
  await db.exec(`delete from public.push_deliveries; delete from public.push_subscriptions;`);
});

async function add(id: string, tz: string, minute: number | null, createdAt = "2026-12-01") {
  await db.query(
    `insert into public.push_subscriptions (id, endpoint, p256dh, auth, timezone, reminder_minute, created_at)
     values ($1::uuid, $2, 'k', 'a', $3, coalesce($4::smallint, 1140::smallint), $5::timestamptz)`,
    [id, `https://fcm.googleapis.com/${id}`, tz, minute, createdAt],
  );
}
const U = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
type Row = { id: string; run_date: string | Date };
const day = (d: string | Date) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d));

async function claim(now: string, limit = 100, grace = 180) {
  const r = await db.query<Row>(`select * from public.claim_due_push_batch($1::timestamptz, $2, 3, interval '5 minutes', $3)`, [now, limit, grace]);
  return r.rows;
}
async function markAll(status: string) {
  await db.exec(`update public.push_deliveries set status='${status}'`);
}

describe("claim_due_push_batch (real SQL)", () => {
  it("two devices with different times are each due at their own local time", async () => {
    await add(U(1), "Asia/Kolkata", 1140); // 7:00 PM IST = 13:30 UTC
    await add(U(2), "America/New_York", 480); // 8:00 AM EST = 13:00 UTC
    expect((await claim("2026-12-26T12:30:00Z")).map((r) => r.id)).toEqual([]);
    expect((await claim("2026-12-26T13:00:00Z")).map((r) => r.id)).toEqual([U(2)]);
    expect((await claim("2026-12-26T13:30:00Z")).map((r) => r.id)).toEqual([U(1)]);
  });

  it("existing subscriptions (defaults) stay at 7:00 PM India time", async () => {
    await db.query(`insert into public.push_subscriptions (endpoint, p256dh, auth) values ('https://fcm.googleapis.com/x','k','a')`);
    expect(await claim("2026-12-26T13:00:00Z")).toHaveLength(0);
    expect(await claim("2026-12-26T13:30:00Z")).toHaveLength(1);
  });

  it("at most one reminder per device per local date, however often the scheduler runs", async () => {
    await add(U(1), "Asia/Kolkata", 1140);
    expect(await claim("2026-12-26T13:30:00Z")).toHaveLength(1);
    await markAll("sent");
    for (const t of ["13:30:00", "14:00:00", "14:30:00", "16:00:00"]) expect(await claim(`2026-12-26T${t}Z`)).toHaveLength(0);
    // next local day: due again
    expect(await claim("2026-12-27T13:30:00Z")).toHaveLength(1);
  });

  it("overlapping runs never claim the same device twice", async () => {
    for (let i = 1; i <= 5; i++) await add(U(i), "Asia/Kolkata", 1140);
    const [a, b] = await Promise.all([claim("2026-12-26T13:30:00Z"), claim("2026-12-26T13:30:00Z")]);
    expect(a.length + b.length).toBe(5);
  });

  it("a missed run is made up within the grace window, but not hours later", async () => {
    await add(U(1), "Asia/Kolkata", 1140);
    expect(await claim("2026-12-26T16:00:00Z")).toHaveLength(1); // 9:30 PM IST: 2.5 h late, still sent
    await db.exec(`delete from public.push_deliveries`);
    expect(await claim("2026-12-26T17:30:00Z")).toHaveLength(0); // 11:00 PM IST: 4 h late, dropped
  });

  it("failed sends are retried after the delay, at most 3 attempts, still one per local date", async () => {
    await add(U(1), "Asia/Kolkata", 1140);
    expect(await claim("2026-12-26T13:30:00Z")).toHaveLength(1);
    await markAll("failed");
    expect(await claim("2026-12-26T13:32:00Z")).toHaveLength(0); // too soon
    expect(await claim("2026-12-26T13:36:00Z")).toHaveLength(1); // attempt 2
    await markAll("failed");
    expect(await claim("2026-12-26T14:00:00Z")).toHaveLength(1); // attempt 3
    await markAll("failed");
    expect(await claim("2026-12-26T14:30:00Z")).toHaveLength(0); // gave up for today
    expect(await claim("2026-12-27T13:30:00Z")).toHaveLength(1); // fresh start next local day
  });

  it("follows daylight saving through the saved timezone", async () => {
    await add(U(1), "America/New_York", 1140); // 7 PM local
    // Winter (EST, UTC-5): 7 PM = 00:00 UTC next day
    expect(await claim("2027-01-15T23:30:00Z")).toHaveLength(0);
    expect(await claim("2027-01-16T00:00:00Z")).toHaveLength(1);
    await db.exec(`delete from public.push_deliveries`);
    // Summer (EDT, UTC-4): 7 PM = 23:00 UTC
    expect(await claim("2027-07-15T22:30:00Z")).toHaveLength(0);
    expect(await claim("2027-07-15T23:00:00Z")).toHaveLength(1);
  });

  it("on a spring-forward day a reminder inside the skipped hour still fires", async () => {
    await add(U(1), "America/New_York", 150); // 2:30 AM does not exist on 2027-03-14
    expect(await claim("2027-03-14T06:30:00Z")).toHaveLength(0); // 1:30 EST
    expect(await claim("2027-03-14T07:00:00Z")).toHaveLength(1); // 3:00 EDT, after the jump
  });

  it("the delivery is keyed by the device's local date", async () => {
    await add(U(1), "Pacific/Auckland", 1140); // UTC+13 in December
    const [r] = await claim("2026-12-26T06:00:00Z"); // 7 PM on the 26th in Auckland
    expect(day(r.run_date)).toBe("2026-12-26");
  });

  it("an invalid timezone name never breaks the run and is never due", async () => {
    await add(U(1), "Not/AZone", 0);
    await add(U(2), "Asia/Kolkata", 1140);
    expect((await claim("2026-12-26T13:30:00Z")).map((r) => r.id)).toEqual([U(2)]);
  });

  it("respects the batch limit and reports what is left", async () => {
    for (let i = 1; i <= 5; i++) await add(U(i), "Asia/Kolkata", 1140, `2026-12-0${i}`);
    expect(await claim("2026-12-26T13:30:00Z", 2)).toHaveLength(2);
    const left = await db.query<{ n: string }>(`select public.count_due_push_remaining('2026-12-26T13:30:00Z'::timestamptz, 3) as n`);
    expect(Number(left.rows[0].n)).toBe(3);
  });

  it("editing the time after it has passed today means 'tomorrow', not an instant late reminder", async () => {
    await add(U(1), "Asia/Kolkata", 1260); // 9 PM
    // At 7:10 PM IST the user moves it to 7 PM, which already passed today.
    await db.exec(`update public.push_subscriptions set reminder_minute = 1140`);
    await db.query(`select public.skip_passed_reminder_today($1::uuid, '2026-12-26T13:40:00Z'::timestamptz)`, [U(1)]);
    expect(await claim("2026-12-26T13:45:00Z")).toHaveLength(0);
    expect(await claim("2026-12-27T13:30:00Z")).toHaveLength(1);
  });

  it("editing to a later time today still delivers today at the new time", async () => {
    await add(U(1), "Asia/Kolkata", 1140);
    await db.exec(`update public.push_subscriptions set reminder_minute = 1260`); // 9 PM
    await db.query(`select public.skip_passed_reminder_today($1::uuid, '2026-12-26T13:40:00Z'::timestamptz)`, [U(1)]);
    expect(await claim("2026-12-26T15:30:00Z")).toHaveLength(1);
  });

  it("only accepts 30-minute steps within the day", async () => {
    await expect(add(U(1), "Asia/Kolkata", 1141)).rejects.toThrow();
    await expect(add(U(2), "Asia/Kolkata", 1440)).rejects.toThrow();
  });

  it("the migration can be run twice", async () => {
    for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) await db.exec(fs.readFileSync(path.join(dir, f), "utf8"));
  });
});
