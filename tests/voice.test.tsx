import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import {
  describeSpeechError,
  getRecognitionCtor,
  isLocaleError,
  transcriptFrom,
  SPEECH_LOCALES,
} from "@/lib/speech";
import { AnswerBox } from "@/components/AnswerBox";
import { VoiceAnswer } from "@/components/VoiceAnswer";

describe("speech helpers", () => {
  it("tries an Arabic locale first, with fallbacks", () => {
    expect(SPEECH_LOCALES[0]).toMatch(/^ar/);
    expect(SPEECH_LOCALES.length).toBeGreaterThan(1);
  });
  it("detects support, including the webkit prefix, and absence", () => {
    class Fake {}
    expect(getRecognitionCtor({ webkitSpeechRecognition: Fake })).toBe(Fake);
    expect(getRecognitionCtor({ SpeechRecognition: Fake })).toBe(Fake);
    expect(getRecognitionCtor({})).toBeNull();
    expect(getRecognitionCtor(undefined)).toBeNull();
  });
  it("has a clear message for denied permission, no speech, no mic, network and unsupported language", () => {
    expect(describeSpeechError("not-allowed")).toMatch(/permission/i);
    expect(describeSpeechError("service-not-allowed")).toMatch(/permission/i);
    expect(describeSpeechError("no-speech")).toMatch(/didn.t hear/i);
    expect(describeSpeechError("audio-capture")).toMatch(/microphone/i);
    expect(describeSpeechError("network")).toMatch(/connection/i);
    expect(describeSpeechError("language-not-supported")).toMatch(/Arabic/);
    expect(describeSpeechError("something-new")).toMatch(/type your answer/i);
    expect(isLocaleError("language-not-supported")).toBe(true);
    expect(isLocaleError("network")).toBe(false);
  });
  it("joins interim and final chunks into one transcript", () => {
    const r = (t: string, f: boolean) => ({ 0: { transcript: t }, isFinal: f, length: 1 });
    expect(transcriptFrom({ resultIndex: 0, results: [r("السيد ", true), r("كمال", false)] })).toEqual({
      text: "السيد كمال",
      final: false,
    });
  });
});

describe("typed fallback and voice UI", () => {
  it("always renders the typed Arabic field, with or without voice", () => {
    const noop = () => {};
    const plain = renderToStaticMarkup(<AnswerBox value="" onChange={noop} onSubmit={noop} />);
    expect(plain).toContain('dir="rtl"');
    expect(plain).toContain("<input");
    const withVoice = renderToStaticMarkup(
      <AnswerBox value="" onChange={noop} onSubmit={noop} extra={<VoiceAnswer onTranscript={noop} />} />,
    );
    expect(withVoice).toContain("<input");
  });
  it("renders no microphone markup on the server (feature-detected after mount)", () => {
    const html = renderToStaticMarkup(<VoiceAnswer onTranscript={() => {}} />);
    expect(html).not.toContain("Start recording");
    expect(html).not.toContain("<button");
  });
});
