"use client";

import { useCallback, useEffect, useState } from "react";
import { buildDailyReminderIcs, googleCalendarUrl } from "@/lib/ics";
import { DEFAULT_REMINDER_TIME, TIME_OPTIONS, canonicalZone, formatTime, zonesEquivalent } from "@/lib/reminder-time";

type View = "loading" | "unsupported" | "ios-install" | "unconfigured" | "off" | "on" | "denied";
type Saved = { time: string; timezone: string };

const CACHE_KEY = "kahani:reminder";
const deviceZone = () => {
  try {
    return canonicalZone(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
  } catch {
    return "UTC";
  }
};
const readCache = (): Saved | null => {
  try {
    const v = JSON.parse(window.localStorage.getItem(CACHE_KEY) ?? "null") as Saved | null;
    return v && typeof v.time === "string" && typeof v.timezone === "string" ? v : null;
  } catch {
    return null;
  }
};
const writeCache = (v: Saved | null) => {
  try {
    if (v) window.localStorage.setItem(CACHE_KEY, JSON.stringify(v));
    else window.localStorage.removeItem(CACHE_KEY);
  } catch {
    /* storage blocked: the server copy is still the truth */
  }
};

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
  const data = (await res.json().catch(() => ({}))) as { error?: string; active?: boolean; time?: string; timezone?: string };
  return { ok: res.ok, status: res.status, error: data.error, data };
}

async function currentSub() {
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? await reg.pushManager.getSubscription() : null;
}

export function ReminderCard({ calendarStart }: { calendarStart: string }) {
  const [view, setView] = useState<View>("loading");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [gcal, setGcal] = useState("");
  const [saved, setSaved] = useState<Saved | null>(null);
  const [zone, setZone] = useState("");
  const [picking, setPicking] = useState<null | "on" | "edit">(null);
  const [choice, setChoice] = useState(DEFAULT_REMINDER_TIME);
  const [loadFailed, setLoadFailed] = useState(false);

  const shownTime = saved?.time ?? choice;

  const refresh = useCallback(async (endpoint: string, auth: string) => {
    try {
      const r = await post("/api/push/status", { endpoint, auth });
      if (r.ok && r.data.active && r.data.time && r.data.timezone) {
        const s = { time: r.data.time, timezone: r.data.timezone };
        setSaved(s);
        writeCache(s);
        setLoadFailed(false);
        return true;
      }
      if (r.ok) return false; // server has no record of this device
    } catch {
      /* offline */
    }
    const cached = readCache();
    setSaved(cached);
    setLoadFailed(true);
    return true;
  }, []);

  useEffect(() => {
    setZone(deviceZone());
    (async () => {
      // iPhone and iPad only allow web push for an app added to the Home Screen.
      if (isIos() && !isStandalone()) return setView("ios-install");
      if (!window.isSecureContext || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        return setView("unsupported");
      }
      if (!VAPID) return setView("unconfigured");
      if (Notification.permission === "denied") return setView("denied");
      try {
        const sub = await currentSub();
        const json = sub?.toJSON();
        if (sub && json?.endpoint && json.keys?.auth && Notification.permission === "granted") {
          const known = await refresh(json.endpoint, json.keys.auth);
          return setView(known ? "on" : "off");
        }
        writeCache(null);
        setView("off");
      } catch {
        setView("off");
      }
    })();
  }, [refresh]);

  useEffect(() => {
    setGcal(googleCalendarUrl({ startDate: calendarStart, siteUrl: window.location.origin, time: shownTime }));
  }, [calendarStart, shownTime]);

  /** After the person confirms the time: ask for permission, subscribe, save time + timezone. */
  const confirmOn = useCallback(async () => {
    setBusy(true);
    setNote("");
    const timezone = deviceZone();
    try {
      // Must be the first await so the browser treats it as a response to the tap.
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setPicking(null);
        setView(permission === "denied" ? "denied" : "off");
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
      await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(VAPID!) });
      const r = await post("/api/push/subscribe", { subscription: sub.toJSON(), time: choice, timezone });
      if (!r.ok) {
        await sub.unsubscribe(); // keep the device and server in agreement
        setNote(r.error ?? "Couldn’t save your reminder. Reading still works; try again later.");
        return;
      }
      const s = { time: choice, timezone };
      setSaved(s);
      writeCache(s);
      setLoadFailed(false);
      setPicking(null);
      setView("on");
      setNote(`Reminders are on. You’ll get one every day at ${formatTime(choice)} (${timezone}).`);
    } catch {
      setNote("Couldn’t turn reminders on in this browser. You can use the calendar reminder below instead.");
    } finally {
      setBusy(false);
    }
  }, [choice]);

  /** Changing the time never asks for permission again: it only updates the saved time. */
  const saveTime = useCallback(
    async (time: string, timezone: string) => {
      setBusy(true);
      setNote("");
      try {
        const sub = await currentSub();
        const json = sub?.toJSON();
        if (!json?.endpoint || !json.keys?.auth) return setNote("This device isn’t subscribed yet. Turn reminders on first.");
        const r = await post("/api/push/settings", { endpoint: json.endpoint, auth: json.keys.auth, time, timezone });
        if (!r.ok) return setNote(r.error ?? "Couldn’t save the new time. Try again.");
        const s = { time, timezone };
        setSaved(s);
        writeCache(s);
        setLoadFailed(false);
        setPicking(null);
        setNote(`Saved. Your reminder is now ${formatTime(time)} (${timezone}).`);
      } catch {
        setNote("Couldn’t save the new time. Check your connection and try again.");
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  const turnOff = useCallback(async () => {
    setBusy(true);
    setNote("");
    try {
      const sub = await currentSub();
      if (sub) {
        const json = sub.toJSON();
        await sub.unsubscribe();
        if (json.endpoint && json.keys?.auth) await post("/api/push/unsubscribe", { endpoint: json.endpoint, auth: json.keys.auth });
      }
      writeCache(null);
      setSaved(null);
      setPicking(null);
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
      const sub = await currentSub();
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
    const ics = buildDailyReminderIcs({ startDate: calendarStart, siteUrl: window.location.origin, time: shownTime });
    const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "daily-arabic-story.ics";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const zoneChanged = view === "on" && saved && zone && !zonesEquivalent(saved.timezone, zone);

  const picker = (mode: "on" | "edit") => (
    <div className="time-picker">
      <label className="field-label" htmlFor="rem-time">
        What time should the reminder arrive?
      </label>
      <div className="row">
        <select id="rem-time" className="select" value={choice} onChange={(e) => setChoice(e.target.value)} disabled={busy}>
          {TIME_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <span className="muted small">Your time zone: {zone || "…"}</span>
      </div>
      <p className="hint">The story itself still appears at midnight India time. This only changes when your phone nudges you.</p>
      <div className="row">
        {mode === "on" ? (
          <button className="btn primary" onClick={confirmOn} disabled={busy}>
            Confirm {formatTime(choice)}
          </button>
        ) : (
          <button className="btn primary" onClick={() => saveTime(choice, zone || saved?.timezone || "UTC")} disabled={busy}>
            Save {formatTime(choice)}
          </button>
        )}
        <button className="btn" onClick={() => setPicking(null)} disabled={busy}>
          Cancel
        </button>
      </div>
      {mode === "on" && <p className="hint">Next, your browser will ask to allow notifications.</p>}
    </div>
  );

  return (
    <section className="card reminder" aria-labelledby="rem-h">
      <h2 id="rem-h">Daily reminder</h2>

      {view === "loading" && <p className="muted">Checking this device…</p>}

      {view === "off" && !picking && (
        <>
          <p className="muted">Get a notification each day when it’s time to read. You choose the time, and can switch it off any time.</p>
          <button
            className="btn primary"
            onClick={() => {
              setChoice(DEFAULT_REMINDER_TIME);
              setPicking("on");
            }}
            disabled={busy}
          >
            Turn on reminders
          </button>
        </>
      )}
      {view === "off" && picking === "on" && picker("on")}

      {view === "on" && (
        <div className="stack">
          <p className="reminder-now">
            Reminders are on for this device at <strong>{saved ? formatTime(saved.time) : "…"}</strong>
            {saved && <span className="muted"> ({saved.timezone})</span>}.
          </p>
          {loadFailed && <p className="hint">Couldn’t reach the server to confirm the saved time. Showing what this device last saved.</p>}
          {zoneChanged && (
            <p className="note">
              This device’s time zone is now {zone}, but your reminder follows {saved!.timezone}.{" "}
              <button className="link" onClick={() => saveTime(saved!.time, zone)} disabled={busy}>
                Use {zone}
              </button>
            </p>
          )}
          {picking === "edit" ? (
            picker("edit")
          ) : (
            <button
              className="btn"
              onClick={() => {
                setChoice(saved?.time ?? DEFAULT_REMINDER_TIME);
                setPicking("edit");
              }}
              disabled={busy}
            >
              Change time
            </button>
          )}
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
        <p className="muted small">
          Works on any device. Adds a repeating event at {formatTime(shownTime)} on your phone’s own clock, with a link to this app.
        </p>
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
