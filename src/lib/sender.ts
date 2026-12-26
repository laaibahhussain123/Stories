import { setVapidDetails, sendNotification } from "web-push";
import { vapidEnv } from "./env";
import type { Sender } from "./reminders";

/** Sends one Web Push message. 404/410 from the push service mean the subscription is gone. */
export function makeSender(): Sender {
  const { publicKey, privateKey, subject } = vapidEnv();
  setVapidDetails(subject, publicKey, privateKey);
  return async (sub, payload, { topic, ttlSeconds }) => {
    try {
      await sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        JSON.stringify(payload),
        { TTL: ttlSeconds, urgency: "normal", topic },
      );
      return { outcome: "sent" };
    } catch (e) {
      const err = e as { statusCode?: number; message?: string };
      if (err.statusCode === 404 || err.statusCode === 410) return { outcome: "expired" };
      return { outcome: "failed", error: `${err.statusCode ?? "error"}: ${err.message ?? "send failed"}`.slice(0, 200) };
    }
  };
}
