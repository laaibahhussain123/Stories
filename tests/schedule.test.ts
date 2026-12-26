import { describe, it, expect } from "vitest";
import { getScheduleState, ymdInZone, addDays } from "@/lib/schedule";
import { getLaunchDate } from "@/lib/config";

// IST = UTC+5:30, so IST midnight is 18:30 UTC the previous day.
const at = (iso: string) => new Date(iso);

describe("daily rollover in Asia/Kolkata", () => {
  const launchDate = "2026-12-18";
  const s = (iso: string, total = 14) => getScheduleState({ now: at(iso), launchDate, total });

  it("shows nothing before launch day", () => {
    const r = s("2026-12-17T18:29:59Z"); // 23:59:59 IST on Dec 17
    expect(r.beforeLaunch).toBe(true);
    expect(r.published).toBe(0);
  });
  it("releases story 1 exactly at IST midnight", () => {
    const r = s("2026-12-17T18:30:00Z"); // 00:00:00 IST Dec 18
    expect(r.today).toBe("2026-12-18");
    expect(r.published).toBe(1);
    expect(r.todayOrder).toBe(1);
  });
  it("keeps the same story until the next IST midnight", () => {
    expect(s("2026-12-18T18:29:59Z").todayOrder).toBe(1);
    expect(s("2026-12-18T18:30:00Z").todayOrder).toBe(2);
  });
  it("is not fooled by UTC date: 20:00 UTC is already the next IST day", () => {
    expect(ymdInZone(at("2026-12-18T20:00:00Z"))).toBe("2026-12-19");
  });
  it("shows story 14 on day 14, then reports caught up", () => {
    const last = s("2026-12-30T18:30:00Z"); // IST Dec 31 = day index 13
    expect(last.todayOrder).toBe(14);
    expect(last.caughtUp).toBe(false);
    const after = s("2026-12-31T18:30:00Z"); // IST Jan 1
    expect(after.caughtUp).toBe(true);
    expect(after.todayOrder).toBeNull();
    expect(after.published).toBe(14);
    expect(after.nextReleaseDate).toBeNull();
  });
  it("a new batch resumes the schedule without resetting it", () => {
    const withBatch = getScheduleState({ now: at("2026-12-31T18:30:00Z"), launchDate, total: 21 });
    expect(withBatch.caughtUp).toBe(false);
    expect(withBatch.todayOrder).toBe(15);
  });
  it("addDays handles month boundaries", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
  });
});

describe("LAUNCH_DATE setting", () => {
  it("is explicit and validated", () => {
    expect(getLaunchDate({ LAUNCH_DATE: "2026-12-18" })).toBe("2026-12-18");
    expect(() => getLaunchDate({ LAUNCH_DATE: "18/12/2026" })).toThrow();
  });
  it("must be set in production so redeploys cannot reset the schedule", () => {
    expect(() => getLaunchDate({ NODE_ENV: "production" })).toThrow(/LAUNCH_DATE/);
  });
});
