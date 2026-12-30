import { z } from "zod";
import { TIME_RE, isValidTimeZone } from "./reminder-time";

/**
 * The server will POST to whatever endpoint a client registers, so only the real browser push
 * services are accepted. This closes the "make the server call any URL" hole.
 */
const ALLOWED_PUSH_HOSTS = [
  "fcm.googleapis.com", // Chrome, Edge, Samsung Internet, Android browsers
  "push.services.mozilla.com", // Firefox
  "push.apple.com", // Safari / iOS Home Screen apps
  "notify.windows.com", // Windows Notification Service (Edge)
];

export function isAllowedPushEndpoint(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:") return false;
    if (u.username || u.password) return false;
    if (u.port && u.port !== "443") return false;
    const host = u.hostname.toLowerCase();
    return ALLOWED_PUSH_HOSTS.some((h) => host === h || host.endsWith("." + h));
  } catch {
    return false;
  }
}

const key = z
  .string()
  .min(8)
  .max(256)
  .regex(/^[A-Za-z0-9_\-+/=]+$/);

const timeField = z.string().regex(TIME_RE, "Pick a time on the hour or half hour.");
const zoneField = z.string().refine(isValidTimeZone, "Unknown timezone.");

export const subscribeBody = z.object({
  // Optional so a device that subscribed before this feature (or an older page) keeps working.
  time: timeField.optional(),
  timezone: zoneField.optional(),
  /** Set by the service worker when the browser rotates a subscription: carry over the old one's time and timezone. */
  replaces: z.object({ endpoint: z.string().max(2048).refine(isAllowedPushEndpoint), auth: key }).optional(),
  subscription: z.object({
    endpoint: z.string().max(2048).refine(isAllowedPushEndpoint, "unsupported push service"),
    keys: z.object({ p256dh: key, auth: key }),
  }),
});

/** Unsubscribe and test-reminder calls prove they own a subscription by knowing both its endpoint and auth secret. */
export const identifyBody = z.object({
  endpoint: z.string().max(2048).refine(isAllowedPushEndpoint, "unsupported push service"),
  auth: key,
});

export const settingsBody = z.object({
  endpoint: z.string().max(2048).refine(isAllowedPushEndpoint, "unsupported push service"),
  auth: key,
  time: timeField,
  timezone: zoneField,
});
