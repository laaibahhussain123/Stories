"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Picks an Arabic voice if the device has one. Pure, so it can be tested. */
export function pickArabicVoice<T extends { lang: string; default?: boolean }>(voices: readonly T[]): T | null {
  const ar = voices.filter((v) => /^ar([-_]|$)/i.test(v.lang));
  return ar.find((v) => /^ar[-_]SA$/i.test(v.lang)) ?? ar.find((v) => v.default) ?? ar[0] ?? null;
}

export type VoiceStatus = "checking" | "ready" | "unknown" | "none" | "unsupported";

export const NO_VOICE_MESSAGE =
  "This device has no Arabic voice installed, so it can’t read Arabic aloud. Add one in your phone’s text-to-speech settings (for example Google Text-to-speech on Android), or try another browser.";

/**
 * Reads Arabic aloud with the browser's own speech synthesis. No network service, no keys, no cost.
 * Voices load late on many browsers, so we wait for them before deciding there is none.
 */
export function useArabicSpeech() {
  const [status, setStatus] = useState<VoiceStatus>("checking");
  const [speaking, setSpeaking] = useState(false);
  const voiceRef = useRef<SpeechSynthesisVoice | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!("speechSynthesis" in window)) {
      setStatus("unsupported");
      return;
    }
    const synth = window.speechSynthesis;
    const check = (final: boolean) => {
      const voices = synth.getVoices();
      const v = pickArabicVoice(voices);
      voiceRef.current = v;
      if (v) setStatus("ready");
      else if (voices.length > 0) setStatus("none");
      else if (final) setStatus("unknown"); // some browsers never list voices but still speak
    };
    check(false);
    const on = () => check(false);
    synth.addEventListener("voiceschanged", on);
    const t = setTimeout(() => check(true), 1500);
    return () => {
      synth.removeEventListener("voiceschanged", on);
      clearTimeout(t);
      synth.cancel();
    };
  }, []);

  const stop = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setSpeaking(false);
  }, []);

  const speak = useCallback(
    (text: string) => {
      if (!("speechSynthesis" in window) || status === "none" || status === "unsupported") return;
      const synth = window.speechSynthesis;
      synth.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = voiceRef.current?.lang ?? "ar-SA";
      if (voiceRef.current) u.voice = voiceRef.current;
      u.rate = 0.85;
      u.onstart = () => {
        if (timer.current) clearTimeout(timer.current);
        setSpeaking(true);
      };
      u.onend = () => setSpeaking(false);
      u.onerror = () => {
        setSpeaking(false);
        setStatus((s) => (s === "ready" ? s : "none"));
      };
      // If nothing starts speaking, this browser has no usable Arabic voice.
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        if (!synth.speaking) setStatus((s) => (s === "ready" ? s : "none"));
      }, 2500);
      synth.speak(u);
    },
    [status],
  );

  return { status, speaking, speak, stop, noVoice: status === "none" || status === "unsupported" };
}
