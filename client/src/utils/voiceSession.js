/**
 * Small, framework-free voice session controller.
 *
 * The browser speech API can stay open indefinitely and can fire repeated
 * final segments. This controller enforces two deterministic stops:
 *   1. no speech within `noSpeechTimeoutMs` -> no-speech callback;
 *   2. speech followed by `silenceTimeoutMs` of quiet -> silence callback.
 *
 * It is intentionally timer-only and side-effect free so the behavior can be
 * unit-tested with fake timers independently of the microphone.
 */

export const DEFAULT_NO_SPEECH_TIMEOUT_MS = 7000;
export const DEFAULT_SILENCE_TIMEOUT_MS = 7000;

export function createVoiceSession({
  noSpeechTimeoutMs = DEFAULT_NO_SPEECH_TIMEOUT_MS,
  silenceTimeoutMs = DEFAULT_SILENCE_TIMEOUT_MS,
  onNoSpeech,
  onSilence
} = {}) {
  let active = false;
  let speechDetected = false;
  let noSpeechTimer = null;
  let silenceTimer = null;

  function clearNoSpeechTimer() {
    if (noSpeechTimer) {
      clearTimeout(noSpeechTimer);
      noSpeechTimer = null;
    }
  }

  function clearSilenceTimer() {
    if (silenceTimer) {
      clearTimeout(silenceTimer);
      silenceTimer = null;
    }
  }

  function clearTimers() {
    clearNoSpeechTimer();
    clearSilenceTimer();
  }

  function finish(reason) {
    if (!active) return false;
    active = false;
    clearTimers();
    if (reason === 'no-speech') onNoSpeech?.();
    else onSilence?.(reason);
    return true;
  }

  function start() {
    clearTimers();
    active = true;
    speechDetected = false;
    noSpeechTimer = setTimeout(() => {
      noSpeechTimer = null;
      if (active && !speechDetected) finish('no-speech');
    }, noSpeechTimeoutMs);
  }

  function noteActivity(hasText = true) {
    if (!active) return;
    if (!hasText) return;
    if (!speechDetected) {
      speechDetected = true;
      clearNoSpeechTimer();
    }
    clearSilenceTimer();
    silenceTimer = setTimeout(() => {
      silenceTimer = null;
      if (active && speechDetected) finish('silence');
    }, silenceTimeoutMs);
  }

  function stop() {
    active = false;
    clearTimers();
  }

  return {
    start,
    noteActivity,
    stop,
    finish,
    isActive: () => active,
    hasSpeech: () => speechDetected
  };
}
