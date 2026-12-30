import { DEFAULT_REMINDER_TIME } from "./reminder-time";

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

/**
 * A repeating daily event at `time` on the phone's own clock ("floating" time: no timezone attached),
 * for devices that cannot receive web push. Travelling or daylight saving keep it at the same local time.
 */
export function buildDailyReminderIcs(opts: { startDate: string; siteUrl: string; time?: string; now?: Date }): string {
  const now = opts.now ?? new Date();
  const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}Z`;
  const hhmm = (opts.time ?? DEFAULT_REMINDER_TIME).replace(":", "");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Daily Arabic Story//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    "UID:daily-arabic-story-reminder@" + new URL(opts.siteUrl).hostname,
    `DTSTAMP:${stamp}`,
    `DTSTART:${compact(opts.startDate)}T${hhmm}00`,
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

export function googleCalendarUrl(opts: { startDate: string; siteUrl: string; time?: string }): string {
  const hhmm = (opts.time ?? DEFAULT_REMINDER_TIME).replace(":", "");
  const endMin = (Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(2)) + 15) % 1440;
  const end = `${pad(Math.floor(endMin / 60))}${pad(endMin % 60)}`;
  const day = compact(opts.startDate);
  const p = new URLSearchParams({
    action: "TEMPLATE",
    text: REMINDER_TITLE,
    details: `Open ${opts.siteUrl}`,
    dates: `${day}T${hhmm}00/${day}T${end}00`, // no ctz: Google uses the calendar owner's own timezone
    recur: "RRULE:FREQ=DAILY",
  });
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}
