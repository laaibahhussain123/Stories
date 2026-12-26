"use client";

import { useCallback, useEffect, useState } from "react";
import { buildDailyReminderIcs, googleCalendarUrl } from "@/lib/ics";

type View = "loading" | "unsupported" | "ios-install" | "unconfigured" | "off" | "on" | "denied";

const VAPID = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

function keyToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function isIos() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}
function isStandalone() {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

async function post(path: string, body: unknown) {
  const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  return { ok: res.ok, status: res.status, error: data.error };
}

export function ReminderCard({ calendarStart }: { calendarStart: string }) {
  const [view, setView] = useState<View>("loading");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [gcal, setGcal] = useState("");

  useEffect(() => {
    setGcal(googleCalendarUrl({ startDate: calendarStart, siteUrl: window.location.origin }));
    (async () => {
      // iPhone and iPad only allow web push for an app added to the Home Screen.
      if (isIos() && !isStandalone()) return setView("ios-install");
      if (!window.isSecureContext || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        return setView("unsupported");
      }
      if (!VAPID) return setView("unconfigured");
      if (Notification.permission === "denied") return setView("denied");
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = reg ? await reg.pushManager.getSubscription() : null;
        setView(sub && Notification.permission === "granted" ? "on" : "off");
      } catch {
        setView("off");
      }
    })();
  }, [calendarStart]);

  const turnOn = useCallback(async () => {
    setBusy(true);
    setNote("");
    try {
      // Must be the first await so the browser treats it as a response to the tap.
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setView(permission === "denied" ? "denied" : "off");
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(VAPID!) });
      const r = await post("/api/push/subscribe", { subscription: sub.toJSON() });
      if (!r.ok) {
        await sub.unsubscribe(); // keep the device and server in agreement
        setNote(r.error ?? "Couldn’t save your reminder. Reading still works; try again later.");
        return;
      }
      setView("on");
      setNote("Reminders are on. You’ll get one every evening at 7 p.m. India time.");
    } catch {
      setNote("Couldn’t turn reminders on in this browser. You can use the calendar reminder below instead.");
    } finally {
      setBusy(false);
    }
  }, []);

  const turnOff = useCallback(async () => {
    setBusy(true);
    setNote("");
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      if (sub) {
        const json = sub.toJSON();
        await sub.unsubscribe();
        if (json.endpoint && json.keys?.auth) await post("/api/push/unsubscribe", { endpoint: json.endpoint, auth: json.keys.auth });
      }
      setView("off");
      setNote("Reminders are off on this device.");
    } catch {
      setNote("Couldn’t turn reminders off. Try again.");
    } finally {
      setBusy(false);
    }
  }, []);

  const sendTest = useCallback(async () => {
    setBusy(true);
    setNote("");
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      const json = sub?.toJSON();
      if (!json?.endpoint || !json.keys?.auth) return setNote("This device isn’t subscribed yet.");
      const r = await post("/api/push/test", { endpoint: json.endpoint, auth: json.keys.auth });
      setNote(r.ok ? "Sent. It should appear in a few seconds." : (r.error ?? "The test didn’t go through."));
    } catch {
      setNote("The test didn’t go through.");
    } finally {
      setBusy(false);
    }
  }, []);

  const downloadIcs = () => {
    const ics = buildDailyReminderIcs({ startDate: calendarStart, siteUrl: window.location.origin });
    const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "daily-arabic-story.ics";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section className="card reminder" aria-labelledby="rem-h">
      <h2 id="rem-h">Daily reminder, 7 p.m. India time</h2>

      {view === "loading" && <p className="muted">Checking this device…</p>}

      {view === "off" && (
        <>
          <p className="muted">Get a notification each evening when a new story is out. You can switch it off any time.</p>
          <button className="btn primary" onClick={turnOn} disabled={busy}>
            Turn on reminders
          </button>
        </>
      )}

      {view === "on" && (
        <div className="stack">
          <p>Reminders are on for this device.</p>
          <button className="btn" onClick={sendTest} disabled={busy}>
            Send me a test reminder
          </button>
          <button className="btn" onClick={turnOff} disabled={busy}>
            Turn off reminders
          </button>
        </div>
      )}

      {view === "ios-install" && (
        <>
          <p>On iPhone and iPad, reminders work once this app is on your Home Screen:</p>
          <ol className="steps">
            <li>Open this page in Safari and tap the Share button.</li>
            <li>Choose “Add to Home Screen”, then tap Add.</li>
            <li>Open “Arabic Story” from your Home Screen and come back to this card.</li>
          </ol>
        </>
      )}

      {view === "denied" && (
        <p>
          Notifications are blocked for this site. Allow them in your browser or phone settings for this site, then reload this page. You can
          also use the calendar reminder below.
        </p>
      )}
      {view === "unsupported" && <p className="muted">This browser can’t receive web reminders. Use the calendar reminder below.</p>}
      {view === "unconfigured" && <p className="muted">Push reminders aren’t switched on for this app yet. The calendar reminder below works now.</p>}

      {note && (
        <p role="status" aria-live="polite" className="note">
          {note}
        </p>
      )}

      <details className="fallback">
        <summary>Calendar reminder instead</summary>
        <p className="muted small">Works on any device. Adds a repeating 7 p.m. India-time event with a link to this app.</p>
        <div className="row">
          <button className="btn" onClick={downloadIcs}>
            Download .ics
          </button>
          {gcal && (
            <a className="btn" href={gcal} target="_blank" rel="noopener noreferrer">
              Google Calendar
            </a>
          )}
        </div>
      </details>
    </section>
  );
}
