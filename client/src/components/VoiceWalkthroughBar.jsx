import React, { useCallback, useState } from 'react';
import { Mic, MicOff, Volume2, VolumeX, Square, Sparkles, AlertTriangle, Radio } from 'lucide-react';
import { useVoiceBrief } from '../hooks/useVoiceBrief.js';
import {
  parseVoiceIntent,
  buildSpokenStatus,
  VOICE_INTENTS
} from '../../../shared/voiceIntentParser.js';

/**
 * Compact Neo-Brutalist voice bar: live transcript, quick command chips,
 * read-aloud toggle, and graceful fallbacks for unsupported browsers.
 */
export default function VoiceWalkthroughBar({
  live,
  questions = [],
  authToken = '',
  onFieldUpdate,
  onAnswerTopQuestion,
  onAnnounce
}) {
  const [status, setStatus] = useState('');

  const handleUtterance = useCallback(
    (text) => {
      const topQuestion = questions[0] || null;
      const intent = parseVoiceIntent(text, { mode: 'command', activeQuestion: topQuestion });

      if (intent.intent === VOICE_INTENTS.ASK_OPEN) {
        const summary = buildSpokenStatus({
          counts: live?.counts,
          confirmedItems: live?.confirmedItems,
          unclearItems: live?.unclearItems,
          unresolvedMissing: live?.unresolvedMissing,
          questions
        });
        setStatus(summary);
        onAnnounce?.(summary);
        speak(summary);
        return;
      }

      if (intent.intent === VOICE_INTENTS.UPDATE_FIELD) {
        onFieldUpdate?.({ field: intent.field, label: intent.label, value: intent.value, reason: intent.reason });
        const confirmation = `${intent.label} set to ${intent.value}. Recorded in the Assumption Ledger.`;
        setStatus(confirmation);
        onAnnounce?.(confirmation);
        speak(confirmation);
        return;
      }

      if (intent.intent === VOICE_INTENTS.ANSWER_QUESTION && topQuestion) {
        onAnswerTopQuestion?.({
          question: topQuestion,
          answerValue: intent.answer,
          reason: intent.reason || 'Voice note recorded during walkthrough'
        });
        const confirmation = 'Recorded an answer to the top-priority question.';
        setStatus(confirmation);
        onAnnounce?.(confirmation);
        speak(confirmation);
        return;
      }

      if (intent.intent === VOICE_INTENTS.SKIP_QUESTION || intent.intent === VOICE_INTENTS.NEXT_QUESTION) {
        const message = 'Use the question window to move between questions.';
        setStatus(message);
        speak(message);
        return;
      }

      if (intent.intent === VOICE_INTENTS.STOP_SPEAKING) {
        stopSpeaking();
        setStatus('Read-aloud stopped.');
        return;
      }

      const fallback = 'I did not catch an update. Try “set budget to 75,000 rupees” or “what is still open?”';
      setStatus(fallback);
      speak(fallback);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [live, questions, onFieldUpdate, onAnswerTopQuestion, onAnnounce]
  );

  const {
    sttSupported,
    ttsSupported,
    isListening,
    isSpeaking,
    voiceState,
    transcript,
    interimTranscript,
    micError,
    language,
    setLanguage,
    muted,
    toggleMuted,
    startListening,
    stopListening,
    resetTranscript,
    speak,
    stopSpeaking,
    fallbackSupported,
    fallbackRecording,
    fallbackBusy,
    startFallbackRecording,
    stopFallbackRecording
  } = useVoiceBrief({
    onFinalTranscript: handleUtterance,
    onNoSpeech: () => {
      const message = 'I did not catch the update.';
      setStatus(message);
      onAnnounce?.(message);
      speak(message);
    },
    authToken,
    language: 'en-US'
  });

  const listeningNow = isListening || voiceState === 'listening';
  const transcribing = fallbackBusy;
  const processing = voiceState === 'processing' && !transcribing;
  const voiceStatus = transcribing
    ? { key: 'transcribing', label: 'Transcribing recording' }
    : processing
      ? { key: 'processing', label: 'Processing update' }
      : fallbackRecording
        ? { key: 'recording', label: 'Recording note' }
        : listeningNow
          ? { key: 'listening', label: 'Listening live' }
          : voiceState === 'error'
            ? { key: 'error', label: 'Microphone issue' }
            : voiceState === 'no-speech'
              ? { key: 'idle', label: 'Ready for a command' }
              : { key: 'idle', label: 'Ready' };

  const launcher = sttSupported ? (
    <button
      type="button"
      className={`br-btn br-btn-sm br-voice-launcher ${listeningNow ? 'br-btn-primary is-listening' : ''}`}
      onClick={() => (listeningNow ? stopListening() : startListening())}
      aria-pressed={listeningNow}
      disabled={processing || transcribing}
    >
      {listeningNow ? <Radio size={14} /> : <Mic size={14} />}
      {transcribing
        ? 'Transcribing…'
        : processing
          ? 'Processing…'
          : listeningNow
            ? 'Stop listening'
            : 'Talk to BriefReady'}
    </button>
  ) : fallbackSupported ? (
    <button
      type="button"
      className={`br-btn br-btn-sm br-voice-launcher ${fallbackRecording ? 'br-btn-primary is-listening' : ''}`}
      onClick={() => (fallbackRecording ? stopFallbackRecording() : startFallbackRecording())}
      disabled={fallbackBusy}
    >
      {fallbackRecording ? <Radio size={14} /> : <Mic size={14} />}
      {fallbackBusy ? 'Transcribing…' : fallbackRecording ? 'Stop & send note' : 'Record a voice note'}
    </button>
  ) : (
    <span className="br-badge br-badge-unclear">
      <AlertTriangle size={12} /> Voice unavailable
    </span>
  );

  return (
    <section className={`br-voice-bar br-voice-${voiceStatus.key}`} aria-label="Voice walkthrough">
      <div className="br-voice-head">
        <div className="br-voice-title">
          <Sparkles size={15} />
          <strong>Voice Walkthrough</strong>
          <span className={`br-voice-state is-${voiceStatus.key}`} role="status" aria-live="polite">
            <span className="br-voice-dot" aria-hidden="true" />
            {voiceStatus.label}
          </span>
        </div>
        <div className="br-voice-controls">
          {sttSupported && (
            <select
              className="br-input br-select br-voice-lang"
              aria-label="Speech language"
              value={language}
              onChange={(event) => setLanguage(event.target.value)}
            >
              <option value="en-US">English (US)</option>
              <option value="en-GB">English (UK)</option>
              <option value="en-IN">English (India)</option>
              <option value="hi-IN">Hindi</option>
              <option value="es-ES">Spanish</option>
            </select>
          )}
          {launcher}
          <button
            type="button"
            className={`br-btn br-btn-sm br-voice-read ${isSpeaking ? 'br-btn-primary' : ''}`}
            onClick={toggleMuted}
            aria-pressed={muted}
            title={muted ? 'Unmute read-aloud' : 'Mute read-aloud'}
          >
            {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
            {muted ? 'Muted' : 'Read aloud'}
          </button>
          {isSpeaking && (
            <button type="button" className="br-btn br-btn-sm" onClick={stopSpeaking}>
              <Square size={13} /> Stop
            </button>
          )}
        </div>
      </div>

      <div className="br-voice-chips">
        {(processing || transcribing) && (
          <span className="br-voice-state is-processing" role="status" aria-live="polite">
            <span className="br-voice-dot" aria-hidden="true" />
            {transcribing ? 'Transcribing recording…' : 'Updating the brief…'}
          </span>
        )}
        <button
          type="button"
          className="br-chip"
          onClick={() => handleUtterance('What is still open?')}
        >
          What&apos;s still open?
        </button>
        <button
          type="button"
          className="br-chip"
          onClick={() => {
            const top = questions[0];
            if (!top) {
              const message = 'No client questions are open right now.';
              setStatus(message);
              speak(message);
              return;
            }
            const spoken = `${top.question} ${top.whyItMatters || ''}`.trim();
            setStatus(spoken);
            onAnnounce?.(spoken);
            speak(spoken);
          }}
        >
          Read top question
        </button>
        {questions[0] && (
          <span className="br-muted-note br-voice-top">
            Next: {questions[0].question}
          </span>
        )}
      </div>

      {(listeningNow || transcript || interimTranscript) && (
        <div className="br-voice-transcript" role="status" aria-live="polite">
          <span className="br-mono-tag">HEARD</span>
          {transcript && <span>{transcript}</span>}
          {interimTranscript && <span className="br-voice-interim">{interimTranscript}</span>}
          {!transcript && !interimTranscript && <span className="br-muted-note">Speak a command…</span>}
          <button type="button" className="br-btn br-btn-sm" onClick={resetTranscript}>
            Clear
          </button>
        </div>
      )}

      {status && (
        <div className="br-voice-status" role="status">
          {status}
        </div>
      )}

      {!sttSupported && (
        <p className="br-muted-note br-voice-note">
          Live speech recognition is unavailable in this browser. Record a note (server transcription) or type your
          updates — everything is still logged to the Assumption Ledger.
        </p>
      )}

      {!ttsSupported && (
        <p className="br-muted-note br-voice-note">Read-aloud is unavailable in this browser.</p>
      )}

      {micError && (
        <div className="br-banner br-banner-amber" role="alert" style={{ marginTop: '0.5rem' }}>
          <AlertTriangle size={15} />
          <span>{micError}</span>
        </div>
      )}

      {!muted && !isSpeaking && ttsSupported && (
        <span className="br-voice-ready">
          <MicOff size={12} /> Spoken updates are suggestions only — confirm before relying on them.
        </span>
      )}
    </section>
  );
}
