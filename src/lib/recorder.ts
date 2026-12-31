/**
 * One user-controlled recording session.
 *
 * Audio (MediaRecorder) and speech-to-text (SpeechRecognition) are two separate things:
 * recording runs from Start until the user presses Stop, whatever recognition does.
 * Recognition is best effort. It may stop on a pause or fail; the recording carries on and the
 * transcript can be typed instead. Audio stays in memory on this device and is never uploaded.
 *
 * Everything the browser provides is injected, so the behaviour can be tested without a browser.
 */
import { SPEECH_LOCALES, isLocaleError, transcriptFrom, type RecognitionCtor, type RecognitionLike } from "./speech";

export type RecState = "idle" | "requesting" | "recording" | "stopped" | "error";
export type RecognitionState = "unsupported" | "off" | "listening" | "restarting" | "ended" | "failed";
export type StopReason = "user" | "left-screen" | "mic-lost" | "error";

export type TrackLike = { stop(): void; addEventListener(type: "ended", cb: () => void): void; readyState?: string };
export type StreamLike = { getTracks(): TrackLike[] };
export type MediaRecorderLike = {
  state: string;
  mimeType: string;
  ondataavailable: ((e: { data: { size: number } & Blob }) => void) | null;
  onstop: (() => void) | null;
  onerror: ((e: unknown) => void) | null;
  start(timeslice?: number): void;
  stop(): void;
};
export type MediaRecorderCtor = (new (stream: StreamLike, opts?: { mimeType?: string }) => MediaRecorderLike) & {
  isTypeSupported?: (t: string) => boolean;
};

export type RecorderDeps = {
  getUserMedia: () => Promise<StreamLike>;
  MediaRecorder: MediaRecorderCtor | null;
  Recognition: RecognitionCtor | null;
  makeUrl: (blob: Blob) => string;
  revokeUrl: (url: string) => void;
  now: () => number;
  setTimeout: (cb: () => void, ms: number) => unknown;
  clearTimeout: (h: unknown) => void;
  setInterval: (cb: () => void, ms: number) => unknown;
  clearInterval: (h: unknown) => void;
};

export type RecorderSnapshot = {
  state: RecState;
  recognition: RecognitionState;
  elapsedMs: number;
  audioUrl: string | null;
  mimeType: string;
  transcript: string; // what the browser heard so far (committed + interim)
  error: string;
  stopReason: StopReason | null;
};

const MIME_CANDIDATES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"];
const MAX_RESTARTS = 40;

export function describeMicError(e: unknown): string {
  const name = (e as { name?: string } | null)?.name ?? "";
  if (name === "NotAllowedError" || name === "SecurityError")
    return "Microphone permission was denied. Allow microphone access for this site in your browser settings, then try again.";
  if (name === "NotFoundError" || name === "OverconstrainedError") return "No microphone was found on this device.";
  if (name === "NotReadableError" || name === "AbortError") return "The microphone is busy or unavailable. Close other apps that use it and try again.";
  return "Couldn’t start recording on this device.";
}

export class RecordingSession {
  private d: RecorderDeps;
  private listeners = new Set<() => void>();
  private snap: RecorderSnapshot = {
    state: "idle", recognition: "off", elapsedMs: 0, audioUrl: null, mimeType: "", transcript: "", error: "", stopReason: null,
  };
  private stream: StreamLike | null = null;
  private recorder: MediaRecorderLike | null = null;
  private chunks: Blob[] = [];
  private tick: unknown = null;
  private startedAt = 0;
  private recog: RecognitionLike | null = null;
  private localeIdx = 0;
  private committed = "";
  private current = "";
  private restarts = 0;
  private restartTimer: unknown = null;
  private wanted = false; // true while the user wants recording to continue
  private generation = 0;
  private edited: string | null = null;

  constructor(deps: RecorderDeps) {
    this.d = deps;
    this.snap.recognition = deps.Recognition ? "off" : "unsupported";
  }

  subscribe = (cb: () => void) => {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  };
  getSnapshot = () => this.snap;
  private set(patch: Partial<RecorderSnapshot>) {
    this.snap = { ...this.snap, ...patch };
    this.listeners.forEach((l) => l());
  }

  get canRecord(): boolean {
    return !!this.d.MediaRecorder;
  }

  /** The user pressed Start: one session that continues through pauses until Stop. */
  async start(): Promise<void> {
    if (this.snap.state === "recording" || this.snap.state === "requesting") return;
    this.discardAudio();
    const gen = ++this.generation;
    this.committed = this.current = "";
    this.edited = null;
    this.restarts = 0;
    this.localeIdx = 0;
    this.set({ state: "requesting", error: "", stopReason: null, elapsedMs: 0, transcript: "", mimeType: "", recognition: this.d.Recognition ? "off" : "unsupported" });

    if (!this.d.MediaRecorder) {
      this.set({ state: "error", error: "This browser can’t record audio. You can type your answer instead." });
      return;
    }
    let stream: StreamLike;
    try {
      stream = await this.d.getUserMedia();
    } catch (e) {
      if (gen === this.generation) this.set({ state: "error", error: describeMicError(e) });
      return;
    }
    if (gen !== this.generation) {
      // The user left or pressed Stop while the permission prompt was open: release at once.
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    this.stream = stream;
    stream.getTracks().forEach((t) => t.addEventListener("ended", () => this.stop("mic-lost")));

    try {
      const MR = this.d.MediaRecorder;
      const mime = MIME_CANDIDATES.find((m) => MR.isTypeSupported?.(m));
      const rec = new MR(stream, mime ? { mimeType: mime } : undefined);
      this.chunks = [];
      rec.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) this.chunks.push(e.data);
      };
      rec.onerror = () => this.stop("error");
      rec.onstop = () => this.finish(rec.mimeType || mime || "audio/webm");
      this.recorder = rec;
      this.wanted = true;
      rec.start(1000);
    } catch {
      this.releaseStream();
      this.set({ state: "error", error: "Couldn’t start recording on this device." });
      return;
    }

    this.startedAt = this.d.now();
    this.tick = this.d.setInterval(() => this.set({ elapsedMs: this.d.now() - this.startedAt }), 250);
    this.set({ state: "recording" });
    this.startRecognition();
  }

  /** Stops recording, keeps the audio and releases the microphone. Safe to call twice. */
  stop(reason: StopReason = "user"): void {
    if (this.snap.state === "requesting") {
      this.generation++; // cancels the pending start
      this.set({ state: "idle" });
      return;
    }
    if (this.snap.state !== "recording") return;
    this.wanted = false;
    this.stopRecognition();
    if (this.tick) this.d.clearInterval(this.tick);
    this.tick = null;
    this.set({ elapsedMs: this.d.now() - this.startedAt, stopReason: reason });
    try {
      if (this.recorder && this.recorder.state !== "inactive") this.recorder.stop();
      else this.finish(this.recorder?.mimeType || "audio/webm");
    } catch {
      this.finish(this.recorder?.mimeType || "audio/webm");
    }
    this.releaseStream(); // mic off immediately, even before the recorder flushes
  }

  /** Throws the recording away (Re-record). */
  reset(): void {
    this.stop("user");
    this.generation++;
    this.discardAudio();
    this.committed = this.current = "";
    this.edited = null;
    this.set({ state: "idle", elapsedMs: 0, transcript: "", error: "", stopReason: null, recognition: this.d.Recognition ? "off" : "unsupported" });
  }

  /** Called when the component goes away. Releases everything. */
  dispose(): void {
    this.wanted = false;
    this.generation++;
    this.stopRecognition();
    if (this.tick) this.d.clearInterval(this.tick);
    this.tick = null;
    try {
      if (this.recorder && this.recorder.state !== "inactive") {
        this.recorder.onstop = null;
        this.recorder.stop();
      }
    } catch {
      /* already stopped */
    }
    this.releaseStream();
    this.discardAudio();
    this.listeners.clear();
  }

  /** The user edited the transcript by hand: it replaces what recognition produced. */
  setTranscript(text: string) {
    this.edited = text;
    this.set({ transcript: text });
  }

  /* ---------- internals ---------- */

  private finish(mime: string) {
    const blob = new Blob(this.chunks, { type: mime });
    this.chunks = [];
    this.recorder = null;
    const url = blob.size > 0 ? this.d.makeUrl(blob) : null;
    this.set({ state: "stopped", audioUrl: url, mimeType: mime, error: url ? "" : "No audio was captured. Try recording again." });
  }

  private releaseStream() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
  }

  private discardAudio() {
    if (this.snap.audioUrl) this.d.revokeUrl(this.snap.audioUrl);
    this.snap = { ...this.snap, audioUrl: null };
  }

  private publishTranscript() {
    if (this.edited !== null) return;
    this.set({ transcript: [this.committed, this.current].filter(Boolean).join(" ").trim() });
  }

  private startRecognition() {
    const R = this.d.Recognition;
    if (!R || !this.wanted) return;
    if (this.restartTimer) this.d.clearTimeout(this.restartTimer);
    this.restartTimer = null;
    let rec: RecognitionLike;
    try {
      rec = new R();
    } catch {
      this.set({ recognition: "failed" });
      return;
    }
    rec.lang = SPEECH_LOCALES[this.localeIdx];
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    this.current = "";
    rec.onstart = () => this.set({ recognition: "listening" });
    rec.onresult = (e) => {
      this.current = transcriptFrom(e).text;
      this.publishTranscript();
    };
    rec.onerror = (e) => {
      if (isLocaleError(e.error) && this.localeIdx + 1 < SPEECH_LOCALES.length) {
        this.localeIdx++;
        return; // onend follows and restarts with the next locale
      }
      if (e.error === "no-speech" || e.error === "aborted") return; // a pause: onend restarts it
      // not-allowed / network / audio-capture / unsupported language: recognition is out, recording is not
      this.recog = null;
      this.set({ recognition: "failed" });
    };
    rec.onend = () => {
      if (this.recog !== rec) return;
      this.committed = [this.committed, this.current].filter(Boolean).join(" ").trim();
      this.current = "";
      this.publishTranscript();
      if (!this.wanted || this.snap.recognition === "failed") {
        this.set({ recognition: "ended" });
        return;
      }
      // Recognition ended by itself (usually after a pause). The recording keeps going; try to listen again.
      if (this.restarts >= MAX_RESTARTS) {
        this.set({ recognition: "ended" });
        return;
      }
      this.restarts++;
      this.set({ recognition: "restarting" });
      this.restartTimer = this.d.setTimeout(() => this.startRecognition(), 250);
    };
    this.recog = rec;
    // On many Android phones two separate microphone captures starve each other: the recording works and the
    // recogniser hears nothing. Handing it the recording's own track (Chrome 139+) makes them share one capture.
    // Browsers that don't know the argument ignore it, and a browser that rejects it gets the plain call.
    const track = this.stream?.getTracks().find((t) => (t as { kind?: string }).kind === "audio");
    try {
      if (track) {
        try {
          rec.start(track);
        } catch {
          rec.start();
        }
      } else rec.start();
    } catch {
      this.recog = null;
      this.set({ recognition: "failed" });
    }
  }

  private stopRecognition() {
    if (this.restartTimer) this.d.clearTimeout(this.restartTimer);
    this.restartTimer = null;
    const rec = this.recog;
    if (!rec) return;
    try {
      rec.stop(); // lets the last words arrive; onend then folds them into the transcript
    } catch {
      this.recog = null;
    }
    if (this.snap.recognition === "listening" || this.snap.recognition === "restarting") this.set({ recognition: "ended" });
  }
}

export function browserRecorderDeps(w: Window & typeof globalThis): RecorderDeps {
  const ctor = (w as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor });
  return {
    getUserMedia: () => w.navigator.mediaDevices.getUserMedia({ audio: true }) as unknown as Promise<StreamLike>,
    MediaRecorder: typeof w.MediaRecorder === "function" && !!w.navigator.mediaDevices?.getUserMedia ? (w.MediaRecorder as unknown as MediaRecorderCtor) : null,
    Recognition: ctor.SpeechRecognition ?? ctor.webkitSpeechRecognition ?? null,
    makeUrl: (b) => w.URL.createObjectURL(b),
    revokeUrl: (u) => w.URL.revokeObjectURL(u),
    now: () => Date.now(),
    setTimeout: (cb, ms) => w.setTimeout(cb, ms),
    clearTimeout: (h) => w.clearTimeout(h as number),
    setInterval: (cb, ms) => w.setInterval(cb, ms),
    clearInterval: (h) => w.clearInterval(h as number),
  };
}

export function formatElapsed(ms: number): string {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
