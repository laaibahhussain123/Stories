"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  SPEECH_LOCALES,
  describeSpeechError,
  getRecognitionCtor,
  isLocaleError,
  transcriptFrom,
  type RecognitionLike,
} from "@/lib/speech";

type Props = { disabled?: boolean; onTranscript: (text: string) => void };

/**
 * Microphone button using the browser's built-in speech recognition.
 * The transcript lands in the editable answer field; nothing is submitted automatically.
 * The typed field next to it always works, whatever happens here.
 */
export function VoiceAnswer({ disabled, onTranscript }: Props) {
  // null until mounted, so server and first client render match.
  const [supported, setSupported] = useState<boolean | null>(null);
  const [listening, setListening] = useState(false);
  const [message, setMessage] = useState("");
  const recRef = useRef<RecognitionLike | null>(null);
  const heardRef = useRef(false);
  const failedRef = useRef(false);

  useEffect(() => {
    setSupported(getRecognitionCtor(window) !== null);
    return () => recRef.current?.abort();
  }, []);

  const begin = useCallback(
    (localeIndex: number) => {
      const Ctor = getRecognitionCtor(window);
      if (!Ctor) return;
      const rec = new Ctor();
      rec.lang = SPEECH_LOCALES[localeIndex];
      rec.interimResults = true;
      rec.continuous = false;
      rec.maxAlternatives = 1;
      heardRef.current = false;
      failedRef.current = false;

      rec.onstart = () => {
        setListening(true);
        setMessage("");
      };
      rec.onresult = (e) => {
        const { text } = transcriptFrom(e);
        if (text) {
          heardRef.current = true;
          onTranscript(text);
        }
      };
      rec.onerror = (e) => {
        failedRef.current = true;
        if (isLocaleError(e.error) && localeIndex + 1 < SPEECH_LOCALES.length) {
          // This browser doesn't know that Arabic variant: try the next one.
          begin(localeIndex + 1);
          return;
        }
        setMessage(describeSpeechError(e.error));
      };
      rec.onend = () => {
        if (recRef.current === rec) {
          setListening(false);
          if (heardRef.current) setMessage("Check the text below, fix anything that’s wrong, then press Check.");
          else if (!failedRef.current) setMessage(describeSpeechError("no-speech"));
        }
      };

      recRef.current = rec;
      try {
        rec.start();
      } catch {
        setListening(false);
        setMessage(describeSpeechError("other"));
      }
    },
    [onTranscript],
  );

  const toggle = () => {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    setMessage("");
    begin(0);
  };

  if (supported === null) return null;

  if (!supported) {
    return (
      <p className="hint" role="note">
        Voice input isn’t available in this browser. Type your answer instead.
      </p>
    );
  }

  return (
    <div className="voice">
      <button
        type="button"
        className={listening ? "btn mic on" : "btn mic"}
        onClick={toggle}
        disabled={disabled}
        aria-pressed={listening}
      >
        {listening ? (
          <>
            <span className="dot" aria-hidden /> Stop
          </>
        ) : (
          "Speak"
        )}
      </button>
      <span className="status" role="status" aria-live="polite">
        {listening ? "Microphone is on. Listening…" : message}
      </span>
      <p className="hint">
        Voice input uses your browser’s own speech service, which may send your voice to its provider (for example Google on
        Chrome or Apple on Safari). This app never records or stores audio.
      </p>
    </div>
  );
}
