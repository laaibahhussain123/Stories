import { SCHEDULE } from "./config";

const TZ = SCHEDULE.reminderTimeZone;
const pad = (n: number) => String(n).padStart(2, "0");
const compact = (ymd: string) => ymd.replace(/-/g, "");

function fold(line: string): string {
  // RFC 5545: lines are limited to 75 octets; all text here is ASCII.
  const parts: string[] = [];
  let rest = line;
  while (rest.length > 74) {
    parts.push(rest.slice(0, 74));
    rest = " " + rest.slice(74);
  }
  parts.push(rest);
  return parts.join("\r\n");
}

const escapeText = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");

export const REMINDER_TITLE = "Read today's Arabic story";

/** A repeating daily 7 p.m. India-time event, for devices that cannot receive web push. */
export function buildDailyReminderIcs(opts: { startDate: string; siteUrl: string; now?: Date }): string {
  const now = opts.now ?? new Date();
  const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;
  const hh = pad(SCHEDULE.reminderHour);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Daily Arabic Story//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VTIMEZONE",
    `TZID:${TZ}`,
    "BEGIN:STANDARD",
    "DTSTART:19451015T000000",
    "TZOFFSETFROM:+0530",
    "TZOFFSETTO:+0530",
    "TZNAME:IST",
    "END:STANDARD",
    "END:VTIMEZONE",
    "BEGIN:VEVENT",
    "UID:daily-arabic-story-reminder@" + new URL(opts.siteUrl).hostname,
    `DTSTAMP:${stamp}`,
    `DTSTART;TZID=${TZ}:${compact(opts.startDate)}T${hh}0000`,
    "DURATION:PT15M",
    "RRULE:FREQ=DAILY",
    `SUMMARY:${escapeText(REMINDER_TITLE)}`,
    `DESCRIPTION:${escapeText("Open " + opts.siteUrl)}`,
    `URL:${opts.siteUrl}`,
    "BEGIN:VALARM",
    "TRIGGER:PT0M",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeText(REMINDER_TITLE)}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

export function googleCalendarUrl(opts: { startDate: string; siteUrl: string }): string {
  const hh = pad(SCHEDULE.reminderHour);
  const day = compact(opts.startDate);
  const p = new URLSearchParams({
    action: "TEMPLATE",
    text: REMINDER_TITLE,
    details: `Open ${opts.siteUrl}`,
    dates: `${day}T${hh}0000/${day}T${hh}1500`,
    ctz: TZ,
    recur: "RRULE:FREQ=DAILY",
  });
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}
