import { describe, it, expect, vi } from "vitest";
import { runDailyReminders, buildDailyPayload, type Sender } from "@/lib/reminders";
import { RETRY_AFTER_MS, SCHEDULE } from "@/lib/config";
import { FakeStore } from "./helpers/fake-store";

const launchDate = "2026-12-18";
const stories = Array.from({ length: 14 }, (_, i) => ({ order: i + 1, titleAr: `عنوان ${i + 1}` }));
const at = (iso: string) => new Date(iso); // 13:30 UTC == 19:00 IST
const ok: Sender = async () => ({ outcome: "sent" });
const base = { launchDate, stories };

describe("daily reminder: which days send", () => {
  it("sends on launch day (story 1) at 13:30 UTC", async () => {
    const store = new FakeStore();
    store.add(3);
    const send = vi.fn(ok);
    const r = await runDailyReminders({ ...base, now: at("2026-12-18T13:30:00Z"), store, send });
    expect(r).toMatchObject({ status: "complete", storyOrder: 1, runDate: "2026-12-18", sent: 3 });
    expect(send).toHaveBeenCalledTimes(3);
  });
  it("sends on the last story day, skips the day after (caught up)", async () => {
    const store = new FakeStore();
    store.add(2);
    const send = vi.fn(ok);
    const last = await runDailyReminders({ ...base, now: at("2026-12-31T13:30:00Z"), store, send });
    expect(last.storyOrder).toBe(14);
    expect(last.sent).toBe(2);
    send.mockClear();
    const claimsBefore = store.claimCalls.length;
    const next = await runDailyReminders({ ...base, now: at("2027-01-01T13:30:00Z"), store, send });
    expect(next).toMatchObject({ status: "skipped", reason: "caught-up", sent: 0 });
    expect(send).not.toHaveBeenCalled();
    expect(store.claimCalls.length).toBe(claimsBefore); // the database was not even queried
  });
  it("skips before launch", async () => {
    const store = new FakeStore();
    store.add(2);
    const send = vi.fn(ok);
    const r = await runDailyReminders({ ...base, now: at("2026-12-17T13:30:00Z"), store, send });
    expect(r).toMatchObject({ status: "skipped", reason: "before-launch" });
    expect(send).not.toHaveBeenCalled();
    expect(store.claimCalls).toEqual([]);
  });
  it("a newly added batch makes day 15 a sending day again", async () => {
    const store = new FakeStore();
    store.add(1);
    const more = [...stories, { order: 15, titleAr: "جديد" }];
    const r = await runDailyReminders({ ...base, stories: more, now: at("2027-01-01T13:30:00Z"), store, send: ok });
    expect(r).toMatchObject({ storyOrder: 15, sent: 1 });
  });
});

describe("notification content", () => {
  it("opens the Today screen and replaces yesterday's notification", () => {
    const p = buildDailyPayload({ order: 3, titleAr: "المَحْفَظَة" }, "2026-12-20");
    expect(p.url).toBe("/");
    expect(p.tag).toBe("daily-2026-12-20");
    expect(p.body).toContain("المَحْفَظَة");
  });
  it("announces the story released that day", async () => {
    const store = new FakeStore();
    store.add(1);
    const send = vi.fn(ok);
    await runDailyReminders({ ...base, now: at("2026-12-20T13:30:00Z"), store, send });
    expect(send.mock.calls[0][1].body).toBe("Story 3: عنوان 3");
  });
});

describe("safe retries: never a duplicate for the same day", () => {
  it("running the job twice sends each device once", async () => {
    const store = new FakeStore();
    store.add(5);
    const send = vi.fn(ok);
    const now = at("2026-12-19T13:30:00Z");
    await runDailyReminders({ ...base, now, store, send });
    const again = await runDailyReminders({ ...base, now, store, send });
    expect(send).toHaveBeenCalledTimes(5);
    expect(again).toMatchObject({ claimed: 0, sent: 0, status: "complete" });
  });
  it("two overlapping runs split the work and still send each device once", async () => {
    const store = new FakeStore();
    store.add(40);
    const seen = new Map<string, number>();
    const send: Sender = async (s) => {
      seen.set(s.id, (seen.get(s.id) ?? 0) + 1);
      await new Promise((r) => setTimeout(r, 1));
      return { outcome: "sent" };
    };
    const now = at("2026-12-19T13:30:00Z");
    await Promise.all([
      runDailyReminders({ ...base, now, store, send, batchSize: 7 }),
      runDailyReminders({ ...base, now, store, send, batchSize: 7 }),
    ]);
    expect(seen.size).toBe(40);
    expect([...seen.values()].every((n) => n === 1)).toBe(true);
  });
  it("a device claimed by a run that crashed is not sent twice (at-most-once per day)", async () => {
    const store = new FakeStore();
    store.add(2);
    const now = at("2026-12-19T13:30:00Z");
    await store.claimBatch(now, 1, 3); // claimed, then the process died before sending
    const send = vi.fn(ok);
    await runDailyReminders({ ...base, now, store, send });
    expect(send).toHaveBeenCalledTimes(1);
  });
  it("transient failures retry later, a bounded number of times", async () => {
    const store = new FakeStore();
    store.add(2);
    const now = at("2026-12-19T13:30:00Z");
    let calls = 0;
    const flaky: Sender = async (s) => {
      if (s.id === "s1") { calls++; return { outcome: "failed", error: "503" }; }
      return { outcome: "sent" };
    };
    const r1 = await runDailyReminders({ ...base, now, store, send: flaky });
    expect(r1).toMatchObject({ sent: 1, failed: 1, remaining: 1, status: "partial" });
    const r2 = await runDailyReminders({ ...base, now, store, send: flaky });
    expect(r2.claimed).toBe(0); // not due yet
    for (let i = 0; i < 5; i++) {
      store.time += RETRY_AFTER_MS + 1000;
      await runDailyReminders({ ...base, now, store, send: flaky });
    }
    expect(calls).toBe(SCHEDULE.maxSendAttempts);
    const final = await runDailyReminders({ ...base, now, store, send: flaky });
    expect(final.remaining).toBe(0);
  });
  it("a retry that succeeds is recorded and not repeated", async () => {
    const store = new FakeStore();
    store.add(1);
    const now = at("2026-12-19T13:30:00Z");
    let n = 0;
    const send: Sender = async () => (++n === 1 ? { outcome: "failed" } : { outcome: "sent" });
    await runDailyReminders({ ...base, now, store, send });
    store.time += RETRY_AFTER_MS + 1;
    await runDailyReminders({ ...base, now, store, send });
    store.time += RETRY_AFTER_MS + 1;
    await runDailyReminders({ ...base, now, store, send });
    expect(n).toBe(2);
  });
  it("a sender that throws is treated as a failure, not a crash", async () => {
    const store = new FakeStore();
    store.add(1);
    const boom: Sender = async () => { throw new Error("socket hang up"); };
    const r = await runDailyReminders({ ...base, now: at("2026-12-19T13:30:00Z"), store, send: boom });
    expect(r.failed).toBe(1);
  });
});

describe("expired subscriptions and bounded batches", () => {
  it("removes subscriptions the push service reports as gone", async () => {
    const store = new FakeStore();
    store.add(3);
    const send: Sender = async (s) => (s.id === "s2" ? { outcome: "expired" } : { outcome: "sent" });
    const r = await runDailyReminders({ ...base, now: at("2026-12-19T13:30:00Z"), store, send });
    expect(r).toMatchObject({ sent: 2, expired: 1, remaining: 0 });
    expect(store.subs.has("s2")).toBe(false);
  });
  it("claims in bounded batches and never above the limit", async () => {
    const store = new FakeStore();
    store.add(250);
    const r = await runDailyReminders({ ...base, now: at("2026-12-19T13:30:00Z"), store, send: ok, batchSize: 100 });
    expect(r.sent).toBe(250);
    expect(Math.max(...store.claimCalls)).toBe(100);
  });
  it("stops at the time budget and reports what is left; the next call finishes", async () => {
    const store = new FakeStore();
    store.add(50);
    let t = 0;
    const clock = () => (t += 1000);
    const now = at("2026-12-19T13:30:00Z");
    const r1 = await runDailyReminders({ ...base, now, store, send: ok, batchSize: 10, timeBudgetMs: 3500, clock });
    expect(r1.status).toBe("partial");
    expect(r1.remaining).toBeGreaterThan(0);
    const r2 = await runDailyReminders({ ...base, now, store, send: ok, batchSize: 10 });
    expect(r1.sent + r2.sent).toBe(50);
    expect(r2.status).toBe("complete");
  });
});

describe("each device gets its own time", () => {
  const send = () => {
    const seen: string[] = [];
    const fn: Sender = async (s) => (seen.push(s.id), { outcome: "sent" });
    return { seen, fn };
  };

  it("two devices with different times are notified at their own local time, once each", async () => {
    const store = new FakeStore();
    store.add(1, "ist", { timezone: "Asia/Kolkata", minute: 1140 }); // 7:00 PM IST = 13:30 UTC
    store.add(1, "ny", { timezone: "America/New_York", minute: 480 }); // 8:00 AM EST = 13:00 UTC
    const { seen, fn } = send();
    const run = (iso: string) => runDailyReminders({ ...base, now: at(iso), store, send: fn });
    await run("2026-12-20T12:30:00Z");
    expect(seen).toEqual([]);
    await run("2026-12-20T13:00:00Z");
    expect(seen).toEqual(["ny2"]);
    await run("2026-12-20T13:30:00Z");
    expect(seen).toEqual(["ny2", "ist1"]);
    // the shared scheduler runs every 30 minutes: later runs send nothing more that day
    for (const t of ["14:00", "14:30", "15:00", "18:00"]) await run(`2026-12-20T${t}:00Z`);
    expect(seen).toHaveLength(2);
  });

  it("changing a device's time changes when it is delivered", async () => {
    const store = new FakeStore();
    store.add(1, "d", { minute: 1140 });
    const { seen, fn } = send();
    await runDailyReminders({ ...base, now: at("2026-12-20T13:30:00Z"), store, send: fn });
    expect(seen).toHaveLength(1);
    store.subs.get("d1")!.minute = 1260; // moved to 9:00 PM IST = 15:30 UTC
    await runDailyReminders({ ...base, now: at("2026-12-21T13:30:00Z"), store, send: fn });
    expect(seen).toHaveLength(1); // 7 PM no longer fires
    await runDailyReminders({ ...base, now: at("2026-12-21T15:30:00Z"), store, send: fn });
    expect(seen).toHaveLength(2);
  });

  it("a device whose reminders were turned off (removed) is never notified", async () => {
    const store = new FakeStore();
    store.add(2);
    store.subs.delete("s1");
    const { seen, fn } = send();
    await runDailyReminders({ ...base, now: at("2026-12-20T13:30:00Z"), store, send: fn });
    expect(seen).toEqual(["s2"]);
  });

  it("the delivery belongs to the device's local date", async () => {
    const store = new FakeStore();
    store.add(1, "akl", { timezone: "Pacific/Auckland", minute: 1140 }); // UTC+13 in December
    const sent: string[] = [];
    await runDailyReminders({ ...base, now: at("2026-12-20T06:00:00Z"), store, send: async (s) => (sent.push(s.endpoint), { outcome: "sent" }) });
    expect([...store.deliveries.keys()]).toEqual(["2026-12-20|akl1"]);
  });

  it("every device is told about the story that is current in India", async () => {
    const store = new FakeStore();
    store.add(1, "la", { timezone: "America/Los_Angeles", minute: 1140 }); // 7 PM PST = 03:00 UTC next day = 08:30 IST
    const send2 = vi.fn(ok);
    await runDailyReminders({ ...base, now: at("2026-12-21T03:00:00Z"), store, send: send2 });
    expect(send2.mock.calls[0][1].body).toBe("Story 4: عنوان 4"); // IST date 2026-12-21 is story 4
  });
});

describe("timezone names", () => {
  it("treats a renamed zone as the same zone, but a real move as a change", async () => {
    const { zonesEquivalent, canonicalZone, isValidTimeZone, localClock } = await import("@/lib/reminder-time");
    expect(canonicalZone("Asia/Calcutta")).toBe("Asia/Kolkata");
    expect(zonesEquivalent("Asia/Calcutta", "Asia/Kolkata")).toBe(true);
    expect(zonesEquivalent("Asia/Kolkata", "America/New_York")).toBe(false);
    expect(isValidTimeZone("America/New_York")).toBe(true);
    expect(isValidTimeZone("Mars/Olympus")).toBe(false);
    expect(localClock(new Date("2026-12-26T13:30:00Z"), "Asia/Kolkata")).toEqual({ date: "2026-12-26", minute: 1140 });
  });
});
