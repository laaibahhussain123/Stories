import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/push-store", () => ({
  saveSubscription: vi.fn(),
  updateSettings: vi.fn(),
  getSettings: vi.fn(),
  removeSubscription: vi.fn(),
  findSubscription: vi.fn(),
  claimTestSlot: vi.fn(),
  SupabasePushStore: class {},
}));
const sendMock = vi.fn();
vi.mock("@/lib/sender", () => ({ makeSender: () => sendMock }));

import * as store from "@/lib/push-store";
import { POST as subscribe } from "@/app/api/push/subscribe/route";
import { POST as unsubscribe } from "@/app/api/push/unsubscribe/route";
import { POST as testPush } from "@/app/api/push/test/route";
import { POST as settings } from "@/app/api/push/settings/route";
import { POST as status } from "@/app/api/push/status/route";
import { POST as cron } from "@/app/api/cron/daily/route";

const endpoint = "https://fcm.googleapis.com/fcm/send/abc123";
const keys = { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" };
const req = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("http://localhost/x", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

beforeEach(() => vi.clearAllMocks());

describe("subscribe / unsubscribe", () => {
  it("stores a valid subscription", async () => {
    vi.mocked(store.saveSubscription).mockResolvedValue("ok");
    const res = await subscribe(req({ subscription: { endpoint, keys } }));
    expect(res.status).toBe(200);
    expect(store.saveSubscription).toHaveBeenCalledWith({ endpoint, keys }, null, { time: undefined, timezone: undefined });
  });
  it("refuses endpoints that are not real browser push services", async () => {
    for (const bad of ["https://evil.example.com/hook", "http://fcm.googleapis.com/x", "https://169.254.169.254/latest", "not a url"]) {
      const res = await subscribe(req({ subscription: { endpoint: bad, keys } }));
      expect(res.status).toBe(400);
    }
    expect(store.saveSubscription).not.toHaveBeenCalled();
  });
  it("reports when the friend limit is reached", async () => {
    vi.mocked(store.saveSubscription).mockResolvedValue("full");
    expect((await subscribe(req({ subscription: { endpoint, keys } }))).status).toBe(503);
  });
  it("opts out only with the matching endpoint and auth secret, and is repeatable", async () => {
    vi.mocked(store.removeSubscription).mockResolvedValue();
    expect((await unsubscribe(req({ endpoint, auth: keys.auth }))).status).toBe(200);
    expect((await unsubscribe(req({ endpoint, auth: keys.auth }))).status).toBe(200);
    expect(store.removeSubscription).toHaveBeenCalledWith(endpoint, keys.auth);
    expect((await unsubscribe(req({ endpoint }))).status).toBe(400);
  });
  it("answers with a safe message when the server is not configured", async () => {
    vi.mocked(store.saveSubscription).mockRejectedValue(new (await import("@/lib/env")).ConfigError("SUPABASE_URL is not set"));
    const res = await subscribe(req({ subscription: { endpoint, keys } }));
    expect(res.status).toBe(503);
    expect(JSON.stringify(await res.json())).not.toContain("SUPABASE_URL");
  });
});

describe("reminder time per device", () => {
  it("saves the chosen time and timezone when subscribing", async () => {
    vi.mocked(store.saveSubscription).mockResolvedValue("ok");
    const res = await subscribe(req({ subscription: { endpoint, keys }, time: "07:30", timezone: "America/New_York" }));
    expect(res.status).toBe(200);
    expect(store.saveSubscription).toHaveBeenCalledWith({ endpoint, keys }, null, { time: "07:30", timezone: "America/New_York" });
  });
  it("keeps the chosen time when the browser rotates its subscription", async () => {
    vi.mocked(store.saveSubscription).mockResolvedValue("ok");
    vi.mocked(store.getSettings).mockResolvedValue({ time: "21:30", timezone: "Europe/London" });
    vi.mocked(store.removeSubscription).mockResolvedValue();
    const oldEndpoint = "https://fcm.googleapis.com/fcm/send/old";
    const res = await subscribe(req({ subscription: { endpoint, keys }, replaces: { endpoint: oldEndpoint, auth: keys.auth } }));
    expect(res.status).toBe(200);
    expect(store.saveSubscription).toHaveBeenCalledWith({ endpoint, keys }, null, { time: "21:30", timezone: "Europe/London" });
    expect(store.removeSubscription).toHaveBeenCalledWith(oldEndpoint, keys.auth);
  });
  it("rejects times that are not on the hour or half hour, and unknown timezones", async () => {
    for (const body of [{ time: "19:15" }, { time: "7pm" }, { time: "24:00" }, { timezone: "Mars/Olympus" }, { timezone: "x".repeat(80) }]) {
      expect((await subscribe(req({ subscription: { endpoint, keys }, ...body }))).status).toBe(400);
    }
    expect(store.saveSubscription).not.toHaveBeenCalled();
  });
  it("changes the time of one device, proving ownership with endpoint + auth", async () => {
    vi.mocked(store.updateSettings).mockResolvedValue(true);
    const res = await settings(req({ endpoint, auth: keys.auth, time: "21:00", timezone: "Asia/Kolkata" }));
    expect(res.status).toBe(200);
    expect(store.updateSettings).toHaveBeenCalledWith(endpoint, keys.auth, "21:00", "Asia/Kolkata");
    expect((await settings(req({ endpoint, time: "21:00", timezone: "Asia/Kolkata" }))).status).toBe(400);
    expect((await settings(req({ endpoint, auth: keys.auth, time: "21:10", timezone: "Asia/Kolkata" }))).status).toBe(400);
  });
  it("says so when the device isn't subscribed", async () => {
    vi.mocked(store.updateSettings).mockResolvedValue(false);
    expect((await settings(req({ endpoint, auth: keys.auth, time: "21:00", timezone: "Asia/Kolkata" }))).status).toBe(404);
  });
  it("reports the saved time so Settings survives a reload", async () => {
    vi.mocked(store.getSettings).mockResolvedValue({ time: "21:00", timezone: "Asia/Kolkata" });
    const res = await status(req({ endpoint, auth: keys.auth }));
    expect(await res.json()).toEqual({ active: true, time: "21:00", timezone: "Asia/Kolkata" });
    vi.mocked(store.getSettings).mockResolvedValue(null);
    expect(await (await status(req({ endpoint, auth: keys.auth }))).json()).toEqual({ active: false });
  });
});

describe("test reminder is limited to the current device", () => {
  const me = { id: "me", endpoint, p256dh: keys.p256dh, auth: keys.auth };
  it("sends exactly one message, to the subscription named in the request", async () => {
    vi.mocked(store.findSubscription).mockResolvedValue(me);
    vi.mocked(store.claimTestSlot).mockResolvedValue(true);
    sendMock.mockResolvedValue({ outcome: "sent" });
    const res = await testPush(req({ endpoint, auth: keys.auth }));
    expect(res.status).toBe(200);
    expect(sendMock).toHaveBeenCalledTimes(1);
    expect(sendMock.mock.calls[0][0]).toBe(me);
    expect(store.findSubscription).toHaveBeenCalledWith(endpoint, keys.auth);
  });
  it("404s for an unknown device and sends nothing", async () => {
    vi.mocked(store.findSubscription).mockResolvedValue(null);
    expect((await testPush(req({ endpoint, auth: keys.auth }))).status).toBe(404);
    expect(sendMock).not.toHaveBeenCalled();
  });
  it("rate-limits repeated taps", async () => {
    vi.mocked(store.findSubscription).mockResolvedValue(me);
    vi.mocked(store.claimTestSlot).mockResolvedValue(false);
    expect((await testPush(req({ endpoint, auth: keys.auth }))).status).toBe(429);
    expect(sendMock).not.toHaveBeenCalled();
  });
  it("cleans up an expired subscription", async () => {
    vi.mocked(store.findSubscription).mockResolvedValue(me);
    vi.mocked(store.claimTestSlot).mockResolvedValue(true);
    sendMock.mockResolvedValue({ outcome: "expired" });
    expect((await testPush(req({ endpoint, auth: keys.auth }))).status).toBe(410);
    expect(store.removeSubscription).toHaveBeenCalled();
  });
});

describe("scheduler route authentication", () => {
  const secret = "a-long-random-secret-value-1234567890";
  it("rejects missing, wrong and empty credentials", async () => {
    vi.stubEnv("CRON_SECRET", secret);
    expect((await cron(req({}))).status).toBe(401);
    expect((await cron(req({}, { authorization: "Bearer nope" }))).status).toBe(401);
    expect((await cron(req({}, { authorization: "Bearer " }))).status).toBe(401);
    expect((await cron(req({}, { authorization: secret }))).status).toBe(401);
  });
  it("never authorises when the secret is not configured", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await cron(req({}, { authorization: "Bearer " }))).status).toBe(401);
    expect((await cron(req({}, { authorization: "Bearer undefined" }))).status).toBe(401);
  });
  it("accepts the right secret; with no new story it skips without needing any database", async () => {
    vi.stubEnv("CRON_SECRET", secret);
    vi.stubEnv("LAUNCH_DATE", "2999-01-01");
    const res = await cron(req({}, { authorization: `Bearer ${secret}` }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: "skipped", reason: "before-launch" });
  });
});
