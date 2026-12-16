import React from 'react';
import { Mic, Volume2, Square, Radio } from 'lucide-react';
import { useVoiceBrief } from '../hooks/useVoiceBrief.js';

/**
 * Compact voice controls for inline edit forms. Dictation writes into the same
 * value field a typed edit would use; read-aloud only speaks the field label.
 */
export default function InlineEditVoice({ label = 'this decision', onTranscript, authToken = '' }) {
  const voice = useVoiceBrief({
    authToken,
    onFinalTranscript: (text) => {
      if (text) onTranscript?.(text);
    },
    onNoSpeech: () => {
      // The hook already exposes a single, non-repeating no-speech state.
    }
  });

  const listening = voice.isListening || voice.fallbackRecording;
  const transcribing = voice.fallbackBusy;
  const stateLabel = transcribing
    ? 'Transcribing'
    : voice.fallbackRecording
      ? 'Recording'
      : listening
        ? 'Listening'
        : voice.voiceState === 'processing'
          ? 'Processing'
          : voice.voiceState === 'error'
            ? 'Microphone issue'
            : 'Ready';

  function toggleDictation() {
    if (voice.isListening) {
      voice.stopListening();
      return;
    }
    if (voice.fallbackRecording) {
      voice.stopFallbackRecording();
      return;
    }
    if (voice.sttSupported) {
      voice.startListening();
    } else if (voice.fallbackSupported) {
      voice.startFallbackRecording();
    }
  }

  return (
    <>
      <div className="br-wizard-voice">
        <span
          className={`br-voice-state is-${
            transcribing ? 'transcribing' : voice.fallbackRecording ? 'recording' : listening ? 'listening' : 'idle'
          }`}
          role="status"
          aria-live="polite"
        >
          <span className="br-voice-dot" aria-hidden="true" />
          {stateLabel}
        </span>
        {(voice.sttSupported || voice.fallbackSupported) && (
          <button
            type="button"
            className={`br-btn br-btn-sm br-voice-launcher ${listening ? 'br-btn-primary is-listening' : ''}`}
            onClick={toggleDictation}
            disabled={voice.fallbackBusy || voice.voiceState === 'processing'}
          >
            {listening ? <Radio size={13} /> : <Mic size={13} />}
            {voice.fallbackBusy
              ? 'Transcribing…'
              : voice.isListening
                ? 'Stop listening'
                : voice.fallbackRecording
                  ? 'Stop & send'
                  : 'Dictate decision'}
          </button>
        )}
        <button
          type="button"
          className="br-btn br-btn-sm br-voice-read"
          onClick={() => voice.speak(`Edit ${label}`)}
          disabled={!voice.ttsSupported}
        >
          <Volume2 size={13} /> Read field aloud
        </button>
        {voice.isSpeaking && (
          <button type="button" className="br-btn br-btn-sm" onClick={voice.stopSpeaking}>
            <Square size={12} /> Stop
          </button>
        )}
      </div>
      {voice.transcript && (
        <p className="br-muted-note br-wizard-transcript">
          <strong>Heard:</strong> {voice.transcript}
        </p>
      )}
      {voice.voiceState === 'no-speech' && (
        <p className="br-muted-note" role="status">
          I did not catch the update. Try again or type the value.
        </p>
      )}
      {voice.micError && (
        <p className="br-muted-note br-voice-note" role="alert">
          {voice.micError}
        </p>
      )}
    </>
  );
}
