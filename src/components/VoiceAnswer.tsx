"use client";

import { RecorderPanel } from "./RecorderPanel";

type Props = { disabled?: boolean; onTranscript: (text: string) => void };

/**
 * Voice answer for the typed-answer exercises: record, then edit the transcript in the field above.
 * The typed field always works, whatever happens here.
 */
export function VoiceAnswer({ disabled, onTranscript }: Props) {
  return (
    <div className="voice">
      <RecorderPanel
        disabled={disabled}
        onTranscript={(t) => {
          if (t) onTranscript(t);
        }}
      />
    </div>
  );
}
