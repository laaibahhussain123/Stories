import { describe, it, expect } from "vitest";
import { buildDailyReminderIcs, googleCalendarUrl } from "@/lib/ics";

describe("calendar fallback", () => {
  const ics = buildDailyReminderIcs({ startDate: "2026-12-18", siteUrl: "https://arabic-story.vercel.app", now: new Date("2026-12-17T00:00:00Z") });
  it("repeats daily at 19:00 on the phone's own clock by default", () => {
    expect(ics).toContain("DTSTART:20261218T190000"); // floating: the phone's own clock
    expect(ics).toContain("RRULE:FREQ=DAILY");
    expect(ics).not.toContain("TZID");
  });
  it("is a valid-looking calendar with CRLF lines and short lines", () => {
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    for (const l of ics.split("\r\n")) expect(l.length).toBeLessThanOrEqual(75);
  });
  it("uses the time the reader chose", () => {
    const c = buildDailyReminderIcs({ startDate: "2026-12-18", siteUrl: "https://arabic-story.vercel.app", time: "07:30" });
    expect(c).toContain("DTSTART:20261218T073000");
    const u = new URL(googleCalendarUrl({ startDate: "2026-12-18", siteUrl: "https://x.app", time: "23:45".replace("45", "30") }));
    expect(u.searchParams.get("dates")).toBe("20261218T233000/20261218T234500");
  });
  it("links back to the app", () => expect(ics).toContain("URL:https://arabic-story.vercel.app"));
  it("builds a Google Calendar link with the same schedule", () => {
    const u = new URL(googleCalendarUrl({ startDate: "2026-12-18", siteUrl: "https://arabic-story.vercel.app" }));
    expect(u.searchParams.get("dates")).toBe("20261218T190000/20261218T191500");
    expect(u.searchParams.has("ctz")).toBe(false);
    expect(u.searchParams.get("recur")).toBe("RRULE:FREQ=DAILY");
  });
});
