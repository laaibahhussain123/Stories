"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { RecordingSession, browserRecorderDeps, type RecorderSnapshot } from "./recorder";

const SERVER: RecorderSnapshot = {
  state: "idle", recognition: "off", elapsedMs: 0, audioUrl: null, mimeType: "", transcript: "", error: "", stopReason: null,
};

/**
 * React wrapper around RecordingSession. Stops and releases the microphone when the user leaves the
 * screen: tab hidden, page hidden, or the component unmounting.
 */
export function useRecorder() {
  // Created after mount, so the server HTML and the first client render are identical.
  const [session, setSession] = useState<RecordingSession | null>(null);

  useEffect(() => {
    const s = new RecordingSession(browserRecorderDeps(window));
    setSession(s);
    const leave = () => s.stop("left-screen");
    const onVis = () => {
      if (document.visibilityState === "hidden") leave();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", leave);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", leave);
      s.dispose(); // stops the recorder, releases the microphone, revokes the audio URL
    };
  }, []);

  const snap = useSyncExternalStore(
    (cb) => (session ? session.subscribe(cb) : () => {}),
    () => (session ? session.getSnapshot() : SERVER),
    () => SERVER,
  );

  return { session, snap, canRecord: session?.canRecord ?? false };
}
