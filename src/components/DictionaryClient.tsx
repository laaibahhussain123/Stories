"use client";

import Link from "next/link";
import { removeDictionaryEntry, useProgress } from "@/lib/progress";
import { NO_VOICE_MESSAGE, useArabicSpeech } from "@/lib/tts";
import { SpeakerIcon, StarIcon, TrashIcon } from "./Icons";

export function DictionaryClient() {
  const { dictionary } = useProgress();
  const { speak, speaking, noVoice, status } = useArabicSpeech();

  if (dictionary.length === 0) {
    return (
      <section className="card center empty">
        <p>No saved words yet.</p>
        <p className="muted">Open a story, tap a word, then choose “Add to Dictionary”.</p>
        <Link href="/" className="btn primary">
          Read today’s story
        </Link>
      </section>
    );
  }

  return (
    <>
      {noVoice && <p className="note">{status === "unsupported" ? "This browser can’t read aloud." : NO_VOICE_MESSAGE}</p>}
      <ul className="list dict">
        {dictionary.map((e) => (
          <li key={e.id} className="card dict-item">
            <div className="dict-top">
              <div className="grow">
                <p className="ar big" dir="rtl" lang="ar">
                  {e.ar}
                  {e.featured && (
                    <span className="star inline" aria-label="featured word">
                      <StarIcon size={12} />
                    </span>
                  )}
                </p>
                <p className="dict-meaning">{e.meaning}</p>
              </div>
              <button className="icon-btn round" onClick={() => speak(e.ar)} disabled={noVoice} aria-label={`Listen to ${e.ar}`} data-on={speaking}>
                <SpeakerIcon />
              </button>
            </div>
            <p className="ar sheet-ex" dir="rtl" lang="ar">
              {e.sentenceAr}
            </p>
            <p className="muted small">{e.sentenceEn}</p>
            <div className="row between">
              <Link href={`/story/${e.storyId}`} className="link small">
                Open the story
              </Link>
              <button className="btn danger" onClick={() => removeDictionaryEntry(e.id)} aria-label={`Remove ${e.ar}`}>
                <TrashIcon size={18} /> Remove
              </button>
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
