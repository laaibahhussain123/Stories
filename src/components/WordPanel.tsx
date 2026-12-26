"use client";

import { useEffect, useMemo, useState } from "react";
import type { Story } from "@/lib/schema";
import { tokenizeParagraph, sentenceText } from "@/lib/words";
import { addDictionaryEntry, hasDictionaryEntry, useProgress } from "@/lib/progress";
import { NO_VOICE_MESSAGE, useArabicSpeech } from "@/lib/tts";
import { BookmarkIcon, CheckIcon, CloseIcon, SpeakerIcon, StarIcon } from "./Icons";

export type WordRef = { paragraph: number; token: number };

export function WordPanel({ story, at, onClose }: { story: Story; at: WordRef; onClose: () => void }) {
  const p = story.paragraphs[at.paragraph];
  const words = useMemo(() => tokenizeParagraph(p.ar), [p.ar]);
  const token = words.tokens[at.token];
  const meaning = p.gloss[at.token];
  const vocab = token.vocabId ? story.vocab.find((v) => v.id === token.vocabId) : undefined;
  const [useExample, setUseExample] = useState(false);
  const progress = useProgress();
  const { speak, speaking, noVoice, status } = useArabicSpeech();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const sentenceAr = sentenceText(words, token.sentence);
  const sentenceEn = p.sentencesEn[token.sentence];
  const showExample = vocab && useExample;
  const exAr = showExample ? vocab.exampleAr : sentenceAr;
  const exEn = showExample ? vocab.exampleEn : sentenceEn;
  const saved = hasDictionaryEntry(progress.dictionary, token.core, meaning);

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={`Meaning of ${token.core}`} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          {vocab ? (
            <span className="tag featured">
              <StarIcon size={12} /> Featured word
            </span>
          ) : (
            <span className="tag">Word</span>
          )}
          <button className="icon-btn" onClick={onClose} aria-label="Close" autoFocus>
            <CloseIcon />
          </button>
        </div>

        <div className="sheet-word">
          <p className="ar big" dir="rtl" lang="ar">
            {token.core}
          </p>
          <button
            className={speaking ? "icon-btn round on" : "icon-btn round"}
            onClick={() => speak(token.core)}
            disabled={noVoice}
            aria-label={`Listen to ${token.core}`}
          >
            <SpeakerIcon />
          </button>
        </div>
        {noVoice && <p className="hint">{status === "unsupported" ? "This browser can’t read aloud." : NO_VOICE_MESSAGE}</p>}

        <p className="sheet-en">{meaning}</p>
        <p className="eyebrow">{showExample ? "Another example" : "In this story"}</p>
        <p className="ar sheet-ex" dir="rtl" lang="ar">
          {showExample
            ? exAr
            : words.tokens
                .filter((t) => t.sentence === token.sentence)
                .map((t, i, a) => {
                  const hit = words.tokens.indexOf(t) === at.token;
                  return (
                    <span key={i}>
                      {hit ? <mark>{t.raw}</mark> : t.raw}
                      {i < a.length - 1 ? t.sep : ""}
                    </span>
                  );
                })}
        </p>
        <p className="muted">{exEn}</p>
        {vocab && (
          <button className="link" onClick={() => setUseExample((x) => !x)}>
            {useExample ? "Show the story sentence" : "Show another example"}
          </button>
        )}

        <button
          className={saved ? "btn wide saved" : "btn primary wide"}
          disabled={saved}
          onClick={() =>
            addDictionaryEntry({ ar: token.core, meaning, sentenceAr: exAr, sentenceEn: exEn, storyId: story.id, featured: !!vocab })
          }
        >
          {saved ? (
            <>
              <CheckIcon size={18} /> In your Dictionary
            </>
          ) : (
            <>
              <BookmarkIcon size={18} /> Add to Dictionary
            </>
          )}
        </button>
      </div>
    </div>
  );
}
