/**
 * Browser speech recognition helpers (Web Speech API).
 * The app only uses SpeechRecognition. It never calls getUserMedia or MediaRecorder,
 * so no raw audio is ever captured, kept or uploaded by this code.
 */

/** Tried in order if the browser reports a locale is not supported. */
export const SPEECH_LOCALES = ["ar-SA", "ar-EG", "ar"] as const;

export type RecognitionResultLike = { 0: { transcript: string }; isFinal: boolean; length: number };
export type RecognitionEventLike = { resultIndex: number; results: ArrayLike<RecognitionResultLike> };
export type RecognitionLike = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  /** Chrome 139+ accepts the microphone track to listen to, so recording and recognition share one capture. */
  start(track?: unknown): void;
  stop(): void;
  abort(): void;
  onstart: (() => void) | null;
  onresult: ((e: RecognitionEventLike) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};
export type RecognitionCtor = new () => RecognitionLike;

export function getRecognitionCtor(w: unknown): RecognitionCtor | null {
  const win = w as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor } | undefined;
  return win?.SpeechRecognition ?? win?.webkitSpeechRecognition ?? null;
}

/** Joins every result chunk into one transcript string. */
export function transcriptFrom(e: RecognitionEventLike): { text: string; final: boolean } {
  let text = "";
  let final = true;
  for (let i = 0; i < e.results.length; i++) {
    text += e.results[i][0].transcript;
    if (!e.results[i].isFinal) final = false;
  }
  return { text: text.trim(), final };
}

export function isLocaleError(code: string): boolean {
  return code === "language-not-supported";
}

/** Plain-language message for each SpeechRecognition error code. */
export function describeSpeechError(code: string): string {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "Microphone permission was denied. Allow microphone access for this site in your browser settings, or type your answer.";
    case "no-speech":
      return "I didn’t hear anything. Tap Speak and try again, or type your answer.";
    case "audio-capture":
      return "No microphone was found. Check that one is connected, or type your answer.";
    case "network":
      return "The browser’s speech service couldn’t be reached. Check your connection, or type your answer.";
    case "language-not-supported":
      return "This browser can’t recognise Arabic speech. Please type your answer.";
    case "aborted":
      return "";
    default:
      return "Voice input failed. Please try again, or type your answer.";
  }
}
