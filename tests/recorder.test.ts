import { describe, it, expect } from "vitest";
import { RecordingSession, type RecorderDeps, type StreamLike, type MediaRecorderLike } from "@/lib/recorder";
import type { RecognitionLike } from "@/lib/speech";

/** Fakes for the browser pieces. Time is driven by hand. */
function setup(opts: { withRecognition?: boolean; denyMic?: boolean } = {}) {
  let clock = 0;
  const timers: { cb: () => void; at: number; every?: number; id: number }[] = [];
  let tid = 0;
  const trackStops: number[] = [];
  const trackEnded: (() => void)[] = [];
  const stream: StreamLike = {
    getTracks: () => [
      {
        kind: "audio",
        stop: () => trackStops.push(1),
        addEventListener: (_t: "ended", cb: () => void) => trackEnded.push(cb),
      },
    ],
  };
  const recorders: FakeRecorder[] = [];
  class FakeRecorder implements MediaRecorderLike {
    state = "inactive";
    mimeType = "audio/webm";
    ondataavailable: MediaRecorderLike["ondataavailable"] = null;
    onstop: (() => void) | null = null;
    onerror: ((e: unknown) => void) | null = null;
    constructor() {
      recorders.push(this);
    }
    start() {
      this.state = "recording";
      this.ondataavailable?.({ data: new Blob(["abc"]) } as never);
    }
    stop() {
      this.state = "inactive";
      this.ondataavailable?.({ data: new Blob(["def"]) } as never);
      this.onstop?.();
    }
    static isTypeSupported = () => true;
  }
  const recogs: FakeRecog[] = [];
  class FakeRecog implements RecognitionLike {
    lang = "";
    interimResults = false;
    continuous = false;
    maxAlternatives = 1;
    onstart: (() => void) | null = null;
    onresult: RecognitionLike["onresult"] = null;
    onerror: RecognitionLike["onerror"] = null;
    onend: (() => void) | null = null;
    started = false;
    constructor() {
      recogs.push(this);
    }
    startArgs: unknown[] = [];
    start(...args: unknown[]) {
      this.startArgs = args;
      this.started = true;
      this.onstart?.();
    }
    stop() {
      this.started = false;
      this.onend?.();
    }
    abort() {
      this.stop();
    }
    hear(text: string, final = true) {
      this.onresult?.({ resultIndex: 0, results: [{ 0: { transcript: text }, isFinal: final, length: 1 }] });
    }
    /** The browser ends recognition on its own, e.g. after a pause. */
    endByItself() {
      this.started = false;
      this.onend?.();
    }
  }
  const revoked: string[] = [];
  const deps: RecorderDeps = {
    getUserMedia: async () => {
      if (opts.denyMic) throw Object.assign(new Error("no"), { name: "NotAllowedError" });
      return stream;
    },
    MediaRecorder: FakeRecorder as never,
    Recognition: opts.withRecognition === false ? null : (FakeRecog as never),
    makeUrl: () => "blob:fake",
    revokeUrl: (u) => revoked.push(u),
    now: () => clock,
    setTimeout: (cb, ms) => (timers.push({ cb, at: clock + ms, id: ++tid }), tid),
    clearTimeout: (h) => void timers.splice(0, timers.length, ...timers.filter((t) => t.id !== h)),
    setInterval: (cb, ms) => (timers.push({ cb, at: clock + ms, every: ms, id: ++tid }), tid),
    clearInterval: (h) => void timers.splice(0, timers.length, ...timers.filter((t) => t.id !== h)),
  };
  const advance = (ms: number) => {
    const end = clock + ms;
    for (;;) {
      const next = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      clock = next.at;
      if (next.every) next.at += next.every;
      else timers.splice(timers.indexOf(next), 1);
      next.cb();
    }
    clock = end;
  };
  return { session: new RecordingSession(deps), advance, recorders, recogs, trackStops, trackEnded, revoked };
}

describe("RecordingSession", () => {
  it("hands the recording's own microphone track to the recogniser, so they share one capture", async () => {
    const t = setup();
    await t.session.start();
    expect(t.recogs[0].startArgs).toHaveLength(1);
    expect((t.recogs[0].startArgs[0] as { kind: string }).kind).toBe("audio");
  });

  it("one session runs from Start until Stop, with an elapsed timer and a playable result", async () => {
    const t = setup();
    await t.session.start();
    expect(t.session.getSnapshot().state).toBe("recording");
    t.advance(5000);
    expect(t.session.getSnapshot().elapsedMs).toBeGreaterThanOrEqual(4750);
    t.session.stop();
    const s = t.session.getSnapshot();
    expect(s.state).toBe("stopped");
    expect(s.audioUrl).toBe("blob:fake");
    expect(s.stopReason).toBe("user");
  });

  it("a pause (speech recognition ending by itself) does NOT end the recording", async () => {
    const t = setup();
    await t.session.start();
    t.recogs[0].hear("مرحبا");
    t.recogs[0].endByItself(); // long pause: the browser stops listening
    t.advance(20_000);
    expect(t.session.getSnapshot().state).toBe("recording");
    expect(t.recorders[0].state).toBe("recording");
    // recognition came back on its own, and the earlier words are kept
    expect(t.recogs.length).toBeGreaterThan(1);
    t.recogs[t.recogs.length - 1].hear("كيف حالك");
    expect(t.session.getSnapshot().transcript).toBe("مرحبا كيف حالك");
  });

  it("recognition failing leaves the recording running and editable text available", async () => {
    const t = setup();
    await t.session.start();
    t.recogs[0].onerror?.({ error: "network" });
    t.recogs[0].endByItself();
    expect(t.session.getSnapshot().recognition).toBe("failed");
    expect(t.session.getSnapshot().state).toBe("recording");
    t.session.setTranscript("ما قلته");
    t.session.stop();
    expect(t.session.getSnapshot().state).toBe("stopped");
    expect(t.session.getSnapshot().transcript).toBe("ما قلته");
  });

  it("works with no speech recognition at all", async () => {
    const t = setup({ withRecognition: false });
    expect(t.session.getSnapshot().recognition).toBe("unsupported");
    await t.session.start();
    t.session.stop();
    expect(t.session.getSnapshot().audioUrl).toBe("blob:fake");
  });

  it("releases the microphone on Stop, when the user leaves, and when the mic is lost", async () => {
    const a = setup();
    await a.session.start();
    a.session.stop();
    expect(a.trackStops.length).toBe(1);

    const b = setup();
    await b.session.start();
    b.session.stop("left-screen");
    expect(b.trackStops.length).toBe(1);
    expect(b.session.getSnapshot().stopReason).toBe("left-screen");
    expect(b.session.getSnapshot().audioUrl).toBe("blob:fake"); // what was recorded is kept

    const c = setup();
    await c.session.start();
    c.trackEnded[0](); // another app took the microphone
    expect(c.session.getSnapshot().stopReason).toBe("mic-lost");
    expect(c.trackStops.length).toBe(1);

    const d = setup();
    await d.session.start();
    d.session.dispose(); // component unmounted
    expect(d.trackStops.length).toBe(1);
    expect(d.recorders[0].state).toBe("inactive");
  });

  it("explains a denied microphone and stays usable", async () => {
    const t = setup({ denyMic: true });
    await t.session.start();
    const s = t.session.getSnapshot();
    expect(s.state).toBe("error");
    expect(s.error).toMatch(/permission/i);
  });

  it("re-record discards the old audio and revokes its URL", async () => {
    const t = setup();
    await t.session.start();
    t.session.stop();
    t.session.reset();
    expect(t.revoked).toEqual(["blob:fake"]);
    expect(t.session.getSnapshot().audioUrl).toBeNull();
    await t.session.start();
    expect(t.session.getSnapshot().state).toBe("recording");
  });

  it("pressing Stop while the permission prompt is open cancels the start and releases the mic", async () => {
    const t = setup();
    const p = t.session.start();
    t.session.stop();
    await p;
    expect(t.session.getSnapshot().state).toBe("idle");
    expect(t.trackStops.length).toBe(1);
  });
});
