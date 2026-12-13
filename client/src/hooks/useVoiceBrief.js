import { useCallback, useEffect, useRef, useState } from 'react';
import SpeechRecognition, { useSpeechRecognition } from 'react-speech-recognition';
import EasySpeech from 'easy-speech';
import {
  createVoiceSession,
  DEFAULT_NO_SPEECH_TIMEOUT_MS,
  DEFAULT_SILENCE_TIMEOUT_MS
} from '../utils/voiceSession.js';

const MAX_AUDIO_BYTES = 5 * 1024 * 1024;
const DELIVERY_GRACE_MS = 650;

const ERROR_COPY = {
  'not-allowed': 'Microphone permission was denied. Allow microphone access or type your answer.',
  'service-not-allowed':
    'Speech recognition is blocked in this browser. Allow microphone access or type your answer.',
  'audio-capture': 'No microphone was found. Connect a microphone or type your answer.',
  network: 'Speech recognition lost its network connection. Try again or type your answer.',
  'no-speech': 'I did not catch the update. Try again or type your answer.',
  aborted: ''
};

/**
 * Voice guidance hook: browser speech-to-text, cross-browser text-to-speech,
 * and a MediaRecorder + server transcription fallback for unsupported browsers.
 *
 * Speech is delivered once per listening session, after a deterministic
 * silence window. This prevents the browser's continuous recognizer from
 * firing the same status or fallback over and over.
 */
export function useVoiceBrief({
  onFinalTranscript,
  onNoSpeech,
  authToken = '',
  language: initialLanguage = 'en-US',
  silenceTimeoutMs = DEFAULT_SILENCE_TIMEOUT_MS,
  noSpeechTimeoutMs = DEFAULT_NO_SPEECH_TIMEOUT_MS
} = {}) {
  const {
    transcript,
    interimTranscript,
    listening,
    resetTranscript,
    browserSupportsSpeechRecognition
  } = useSpeechRecognition();

  const [language, setLanguage] = useState(initialLanguage);
  const [muted, setMuted] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [ttsSupported, setTtsSupported] = useState(false);
  const [micError, setMicError] = useState(null);
  const [voiceState, setVoiceState] = useState('idle');
  const [fallbackRecording, setFallbackRecording] = useState(false);
  const [fallbackBusy, setFallbackBusy] = useState(false);

  const easySpeechReady = useRef(false);
  const transcriptRef = useRef('');
  const interimRef = useRef('');
  const lastHandled = useRef('');
  const lastSpokenRef = useRef({ text: '', at: 0 });
  const sessionRef = useRef(0);
  const sessionActiveRef = useRef(false);
  const deliveredSessionRef = useRef(0);
  const noSpeechSessionRef = useRef(0);
  const controllerRef = useRef(null);
  const finalizeTimerRef = useRef(null);
  const recognitionErrorHandlerRef = useRef(null);
  const onFinalTranscriptRef = useRef(onFinalTranscript);
  const onNoSpeechRef = useRef(onNoSpeech);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const streamRef = useRef(null);

  useEffect(() => {
    onFinalTranscriptRef.current = onFinalTranscript;
  }, [onFinalTranscript]);

  useEffect(() => {
    onNoSpeechRef.current = onNoSpeech;
  }, [onNoSpeech]);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      setTtsSupported(true);
    }
  }, []);

  useEffect(() => {
    transcriptRef.current = transcript;
    if (!sessionActiveRef.current) return;
    const hasText = Boolean((transcript || '').trim());
    if (hasText) controllerRef.current?.noteActivity(true);
  }, [transcript]);

  useEffect(() => {
    interimRef.current = interimTranscript;
    if (!sessionActiveRef.current) return;
    const hasText = Boolean((interimTranscript || '').trim());
    if (hasText) controllerRef.current?.noteActivity(true);
  }, [interimTranscript]);

  const beginStop = useCallback((reason) => {
    if (!sessionActiveRef.current) return;
    sessionActiveRef.current = false;
    if (finalizeTimerRef.current) {
      clearTimeout(finalizeTimerRef.current);
      finalizeTimerRef.current = null;
    }
    try {
      SpeechRecognition.stopListening();
    } catch {
      // Nothing to stop.
    }

    const session = sessionRef.current;

    if (reason === 'no-speech') {
      if (noSpeechSessionRef.current === session) return;
      noSpeechSessionRef.current = session;
      setVoiceState('no-speech');
      setMicError(null);
      onNoSpeechRef.current?.();
      return;
    }

    setVoiceState('processing');
    finalizeTimerRef.current = setTimeout(() => {
      finalizeTimerRef.current = null;
      const text = (transcriptRef.current || interimRef.current || '').trim();
      if (!text) {
        if (noSpeechSessionRef.current !== session) {
          noSpeechSessionRef.current = session;
          setVoiceState('no-speech');
          onNoSpeechRef.current?.();
        }
        return;
      }
      if (deliveredSessionRef.current === session) return;
      deliveredSessionRef.current = session;
      if (lastHandled.current === text) return;
      lastHandled.current = text;
      setVoiceState('idle');
      onFinalTranscriptRef.current?.(text);
    }, DELIVERY_GRACE_MS);
  }, []);

  const attachRecognitionErrorHandler = useCallback(() => {
    const recognition = SpeechRecognition.getRecognition?.();
    if (!recognition?.addEventListener) return;
    if (recognitionErrorHandlerRef.current) {
      recognition.removeEventListener?.('error', recognitionErrorHandlerRef.current);
    }
    const handler = (event) => {
      const code = event?.error || 'unknown';
      if (code === 'aborted') return;
      if (code === 'no-speech') {
        beginStop('no-speech');
        return;
      }
      controllerRef.current?.stop();
      sessionActiveRef.current = false;
      setVoiceState('error');
      setMicError(ERROR_COPY[code] || 'Speech recognition stopped unexpectedly. Try again or type.');
      try {
        SpeechRecognition.abortListening();
      } catch {
        // Nothing to abort.
      }
    };
    recognition.addEventListener('error', handler);
    recognitionErrorHandlerRef.current = handler;
  }, [beginStop]);

  const startListening = useCallback(async () => {
    setMicError(null);
    setVoiceState('listening');
    if (!browserSupportsSpeechRecognition) {
      setVoiceState('error');
      setMicError('This browser does not support live speech recognition. Use the microphone fallback or type your answer.');
      return false;
    }
    try {
      if (finalizeTimerRef.current) {
        clearTimeout(finalizeTimerRef.current);
        finalizeTimerRef.current = null;
      }
      sessionRef.current += 1;
      sessionActiveRef.current = false;
      transcriptRef.current = '';
      interimRef.current = '';
      lastHandled.current = '';
      noSpeechSessionRef.current = 0;
      resetTranscript();
      controllerRef.current = createVoiceSession({
        noSpeechTimeoutMs,
        silenceTimeoutMs,
        onNoSpeech: () => beginStop('no-speech'),
        onSilence: (reason) => beginStop(reason)
      });
      await SpeechRecognition.startListening({ continuous: true, language });
      attachRecognitionErrorHandler();
      sessionActiveRef.current = true;
      controllerRef.current.start();
      if (transcriptRef.current.trim() || interimRef.current.trim()) {
        controllerRef.current.noteActivity(true);
      }
      setVoiceState('listening');
      return true;
    } catch {
      sessionActiveRef.current = false;
      controllerRef.current?.stop();
      setVoiceState('error');
      setMicError('Microphone permission was denied. Allow microphone access or type your answer instead.');
      return false;
    }
  }, [
    attachRecognitionErrorHandler,
    beginStop,
    browserSupportsSpeechRecognition,
    language,
    noSpeechTimeoutMs,
    resetTranscript,
    silenceTimeoutMs
  ]);

  const stopListening = useCallback(async () => {
    const controller = controllerRef.current;
    if (controller?.isActive()) {
      controller.finish('manual');
      return;
    }
    beginStop('manual');
  }, [beginStop]);

  useEffect(() => {
    if (!listening && sessionActiveRef.current) {
      beginStop('ended');
    }
  }, [listening, beginStop]);

  const clearTranscript = useCallback(() => {
    resetTranscript();
    transcriptRef.current = '';
    interimRef.current = '';
    lastHandled.current = '';
    if (sessionActiveRef.current) controllerRef.current?.start();
  }, [resetTranscript]);

  const initEasySpeech = useCallback(async () => {
    if (easySpeechReady.current) return true;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
    try {
      await EasySpeech.init({ maxTimeout: 4000, interval: 200 });
      easySpeechReady.current = true;
      return true;
    } catch {
      return false;
    }
  }, []);

  const stopSpeaking = useCallback(() => {
    try {
      EasySpeech.cancel();
    } catch {
      // Ignore.
    }
    setIsSpeaking(false);
  }, []);

  const speak = useCallback(
    async (text) => {
      const clean = typeof text === 'string' ? text.trim() : '';
      if (!clean || muted) return false;
      const now = Date.now();
      if (lastSpokenRef.current.text === clean && now - lastSpokenRef.current.at < 1400) {
        return false;
      }
      const ready = await initEasySpeech();
      if (!ready) return false;
      try {
        EasySpeech.cancel();
        const voices = EasySpeech.voices() || [];
        const voice =
          voices.find((candidate) => candidate.lang?.toLowerCase().startsWith(language.slice(0, 2).toLowerCase())) ||
          voices[0] ||
          null;
        lastSpokenRef.current = { text: clean, at: now };
        setIsSpeaking(true);
        await EasySpeech.speak({
          text: clean.slice(0, 1200),
          voice: voice || undefined,
          pitch: 1,
          rate: 1,
          volume: 1,
          end: () => setIsSpeaking(false),
          error: () => setIsSpeaking(false)
        });
        return true;
      } catch {
        setIsSpeaking(false);
        return false;
      }
    },
    [initEasySpeech, language, muted]
  );

  const stopFallbackRecording = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // Ignore.
      }
    }
  }, []);

  const startFallbackRecording = useCallback(async () => {
    setMicError(null);
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setMicError('Audio recording is not available in this browser. Please type your answer.');
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = async () => {
        setFallbackRecording(false);
        streamRef.current?.getTracks().forEach((track) => track.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        if (blob.size === 0) {
          setMicError(ERROR_COPY['no-speech']);
          onNoSpeechRef.current?.();
          return;
        }
        if (blob.size > MAX_AUDIO_BYTES) {
          setMicError('That recording was too long. Keep voice notes under 5 MB.');
          return;
        }
        if (!authToken) {
          setMicError('Sign in again to use server transcription.');
          return;
        }
        setFallbackBusy(true);
        try {
          const buffer = await blob.arrayBuffer();
          let binary = '';
          const bytes = new Uint8Array(buffer);
          for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
          const audio = btoa(binary);
          const res = await fetch('/api/voice/transcribe', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
            body: JSON.stringify({ audio, mimeType: blob.type || 'audio/webm', language: language.slice(0, 2) })
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(data.error || 'Transcription failed.');
          const text = (data.text || '').trim();
          if (text && typeof onFinalTranscriptRef.current === 'function') {
            onFinalTranscriptRef.current(text);
          }
          if (!text) {
            setMicError(ERROR_COPY['no-speech']);
            onNoSpeechRef.current?.();
          }
        } catch (err) {
          setMicError(err.message || 'Transcription failed. Please type your answer.');
        } finally {
          setFallbackBusy(false);
        }
      };
      recorder.start();
      setFallbackRecording(true);
      return true;
    } catch {
      setMicError('Microphone permission was denied. Allow microphone access or type your answer.');
      return false;
    }
  }, [authToken, language]);

  useEffect(
    () => () => {
      controllerRef.current?.stop();
      if (finalizeTimerRef.current) clearTimeout(finalizeTimerRef.current);
      const recognition = SpeechRecognition.getRecognition?.();
      if (recognitionErrorHandlerRef.current) {
        recognition?.removeEventListener?.('error', recognitionErrorHandlerRef.current);
      }
      try {
        SpeechRecognition.abortListening();
      } catch {
        // Ignore.
      }
      try {
        EasySpeech.cancel();
      } catch {
        // Ignore.
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
    },
    []
  );

  return {
    sttSupported: Boolean(browserSupportsSpeechRecognition),
    ttsSupported,
    isListening: Boolean(listening),
    isSpeaking,
    transcript,
    interimTranscript,
    micError,
    voiceState,
    silenceTimeoutMs,
    noSpeechTimeoutMs,
    language,
    setLanguage,
    muted,
    toggleMuted: () => {
      setMuted((current) => {
        if (!current) stopSpeaking();
        return !current;
      });
    },
    startListening,
    stopListening,
    resetTranscript: clearTranscript,
    speak,
    stopSpeaking,
    fallbackSupported:
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== 'undefined',
    fallbackRecording,
    fallbackBusy,
    startFallbackRecording,
    stopFallbackRecording,
    setMicError
  };
}

export default useVoiceBrief;
