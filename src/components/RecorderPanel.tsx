"use client";

import { useEffect, useRef } from "react";
import { formatElapsed, type StopReason } from "@/lib/recorder";
import { useRecorder } from "@/lib/useRecorder";
import { MicIcon, PlayIcon, StopIcon } from "./Icons";

const STOP_NOTE: Record<StopReason, string> = {
  user: "",
  "left-screen": "Recording stopped because you left the screen. What you recorded so far is kept.",
  "mic-lost": "The microphone was disconnected or taken by another app, so recording stopped. What you recorded so far is kept.",
  error: "The browser interrupted the recording. What you recorded so far is kept.",
};

type Props = {
  disabled?: boolean;
  /** Called whenever the browser's transcript changes. Optional: recognition is best effort. */
  onTranscript?: (text: string) => void;
  /** Called once when a recording has been stopped and is ready to play. */
  onRecorded?: (hasAudio: boolean) => void;
  startLabel?: string;
};

/**
 * Start / Stop recording with a clear indicator, elapsed time and playback.
 * Recording continues through pauses until Stop. Audio stays in this tab's memory only.
 */
export function RecorderPanel({ disabled, onTranscript, onRecorded, startLabel = "Start recording" }: Props) {
  const { session, snap, canRecord } = useRecorder();
  const lastTranscript = useRef("");
  const notified = useRef(false);

  useEffect(() => {
    if (snap.transcript !== lastTranscript.current) {
      lastTranscript.current = snap.transcript;
      onTranscript?.(snap.transcript);
    }
  }, [snap.transcript, onTranscript]);

  useEffect(() => {
    if (snap.state === "stopped" && !notified.current) {
      notified.current = true;
      onRecorded?.(!!snap.audioUrl);
    }
    if (snap.state === "recording") notified.current = false;
  }, [snap.state, snap.audioUrl, onRecorded]);

  if (!session) return null;

  const recording = snap.state === "recording";
  const recognitionNote =
    snap.recognition === "unsupported"
      ? "This browser can’t turn speech into text, so your recording can’t be checked automatically. Type what you said instead."
      : snap.recognition === "failed"
        ? "The browser’s speech-to-text stopped. Your recording is still safe. Type what you said below."
        : snap.state === "stopped" && !snap.transcript
          ? "The browser didn’t catch any words. Type what you said below."
          : "";

  return (
    <div className="recorder" data-state={snap.state}>
      {snap.state === "idle" || snap.state === "error" ? (
        <button type="button" className="btn rec-start" onClick={() => session.start()} disabled={disabled || !canRecord}>
          <MicIcon /> {startLabel}
        </button>
      ) : null}

      {snap.state === "requesting" && (
        <p className="rec-line" role="status">
          Waiting for microphone permission… Choose “Allow” in your browser.
        </p>
      )}

      {recording && (
        <div className="rec-live" role="status" aria-live="polite">
          <span className="rec-badge">
            <span className="dot" aria-hidden /> Recording <b className="rec-time">{formatElapsed(snap.elapsedMs)}</b>
          </span>
          <button type="button" className="btn rec-stop" onClick={() => session.stop("user")}>
            <StopIcon /> Stop
          </button>
          <p className="hint">Take your time. Pauses are fine: it keeps recording until you press Stop.</p>
          {snap.recognition === "restarting" && <p className="hint">Waiting for you to speak…</p>}
        </div>
      )}

      {snap.state === "stopped" && (
        <div className="rec-done">
          {snap.audioUrl ? (
            <>
              <p className="rec-line">
                <PlayIcon size={16} /> Your recording · {formatElapsed(snap.elapsedMs)}
              </p>
              <audio controls src={snap.audioUrl} preload="metadata" className="rec-audio" />
            </>
          ) : null}
          <button type="button" className="btn" onClick={() => session.reset()} disabled={disabled}>
            <MicIcon size={18} /> Re-record
          </button>
        </div>
      )}

      {snap.stopReason && snap.stopReason !== "user" && <p className="note">{STOP_NOTE[snap.stopReason]}</p>}
      {snap.error && (
        <p className="note" role="alert">
          {snap.error}
        </p>
      )}
      {recognitionNote && <p className="hint">{recognitionNote}</p>}
      {!canRecord && snap.state === "idle" && <p className="hint">This browser can’t record audio. You can type your answer instead.</p>}
      <p className="hint">
        Audio stays on this device, is never uploaded or saved, and the microphone switches off when you press Stop or leave. Speech-to-text
        uses your browser’s own service (for example Google on Chrome).
      </p>
    </div>
  );
}
