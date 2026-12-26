/** Reminder time helpers shared by the settings UI and the server. Times are "HH:MM" in 30-minute steps. */

export const DEFAULT_REMINDER_TIME = "19:00";
export const DEFAULT_REMINDER_MINUTE = 19 * 60;
export const LEGACY_TIME_ZONE = "Asia/Kolkata"; // what every subscription made before this feature uses

export const TIME_RE = /^([01]\d|2[0-3]):(00|30)$/;

export function timeToMinute(t: string): number {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

export function minuteToTime(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

/** "19:00" -> "7:00 PM" */
export function formatTime(t: string): string {
  const [h, m] = t.split(":").map(Number);
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

/** The 48 choices shown in the dropdown. */
export const TIME_OPTIONS: { value: string; label: string }[] = Array.from({ length: 48 }, (_, i) => {
  const value = minuteToTime(i * 30);
  return { value, label: formatTime(value) };
});

export function isValidTimeZone(tz: string): boolean {
  if (!tz || tz.length > 64 || !/^[A-Za-z0-9_+\-/]+$/.test(tz)) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** The local calendar date and minute-of-day of `now` in `timeZone`. Mirrors the SQL scheduler. */
export function localClock(now: Date, timeZone: string): { date: string; minute: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return { date: `${get("year")}-${get("month")}-${get("day")}`, minute: Number(get("hour")) * 60 + Number(get("minute")) };
}

/** Old names that browsers still report for zones that were renamed. The new name is what we store and show. */
const ALIASES: Record<string, string> = {
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Rangoon": "Asia/Yangon",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Europe/Kiev": "Europe/Kyiv",
  "America/Buenos_Aires": "America/Argentina/Buenos_Aires",
};
export const canonicalZone = (tz: string): string => ALIASES[tz] ?? tz;

/** True when two zone names keep the same local clock all year (so a rename is not a "change of timezone"). */
export function zonesEquivalent(a: string, b: string): boolean {
  if (canonicalZone(a) === canonicalZone(b)) return true;
  try {
    const year = new Date().getUTCFullYear();
    return [Date.UTC(year, 0, 15, 12), Date.UTC(year, 6, 15, 12)].every((t) => {
      const x = localClock(new Date(t), a);
      const y = localClock(new Date(t), b);
      return x.date === y.date && x.minute === y.minute;
    });
  } catch {
    return false;
  }
}
