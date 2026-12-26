"use client";

import { useId } from "react";

type Props = {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  multiline?: boolean;
  disabled?: boolean;
  submitLabel?: string;
  /** Extra controls rendered next to the field (the microphone button). */
  extra?: React.ReactNode;
};

/** Typed Arabic answer field. Always available, with or without the microphone. */
export function AnswerBox({ value, onChange, onSubmit, multiline, disabled, submitLabel = "Check", extra }: Props) {
  const id = useId();
  const common = {
    id,
    value,
    disabled,
    dir: "rtl" as const,
    lang: "ar",
    className: "ar-input",
    placeholder: "اكتب هنا…",
    autoCapitalize: "off",
    autoCorrect: "off",
    spellCheck: false,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => onChange(e.target.value),
    "aria-label": "Your answer in Arabic",
  };
  return (
    <form
      className="answer"
      onSubmit={(e) => {
        e.preventDefault();
        if (!disabled && value.trim()) onSubmit();
      }}
    >
      {multiline ? <textarea rows={3} {...common} /> : <input type="text" {...common} />}
      <p className="hint">Type with your Arabic keyboard{extra ? ", or use the microphone" : ""}. Vowel marks are optional.</p>
      {extra}
      <div className="row">
        <button type="submit" className="btn primary" disabled={disabled || !value.trim()}>
          {submitLabel}
        </button>
      </div>
    </form>
  );
}
