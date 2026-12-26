import { describe, it, expect } from "vitest";
import { buildDailyReminderIcs, googleCalendarUrl } from "@/lib/ics";

describe("calendar fallback", () => {
  const ics = buildDailyReminderIcs({ startDate: "2026-12-18", siteUrl: "https://arabic-story.vercel.app", now: new Date("2026-12-17T00:00:00Z") });
  it("repeats daily at 19:00 India time", () => {
    expect(ics).toContain("DTSTART;TZID=Asia/Kolkata:20261218T190000");
    expect(ics).toContain("RRULE:FREQ=DAILY");
    expect(ics).toContain("TZOFFSETTO:+0530");
  });
  it("is a valid-looking calendar with CRLF lines and short lines", () => {
    expect(ics.startsWith("BEGIN:VCALENDAR\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    for (const l of ics.split("\r\n")) expect(l.length).toBeLessThanOrEqual(75);
  });
  it("links back to the app", () => expect(ics).toContain("URL:https://arabic-story.vercel.app"));
  it("builds a Google Calendar link with the same schedule", () => {
    const u = new URL(googleCalendarUrl({ startDate: "2026-12-18", siteUrl: "https://arabic-story.vercel.app" }));
    expect(u.searchParams.get("dates")).toBe("20261218T190000/20261218T191500");
    expect(u.searchParams.get("ctz")).toBe("Asia/Kolkata");
    expect(u.searchParams.get("recur")).toBe("RRULE:FREQ=DAILY");
  });
});
