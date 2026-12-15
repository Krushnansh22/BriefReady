import ModalFrame from './ModalFrame.jsx';
import React, { useState, useEffect, useMemo } from 'react';
import { X, ArrowRight, SkipForward, CheckCircle2, HelpCircle, Mic, Volume2, Square, Radio } from 'lucide-react';
import { useVoiceBrief } from '../hooks/useVoiceBrief.js';
import { parseVoiceIntent, VOICE_INTENTS } from '../../../shared/voiceIntentParser.js';
import {
  INR_BUDGET_RANGES,
  CUSTOM_BUDGET_OPTION,
  formatINR,
  parseINRAmount
} from '../utils/budget.js';

const PRESET_CONFIGS = {
  gen_deadline: {
    type: 'date_dropdown',
    options: [
      'Within 2 weeks',
      'Within 1 month',
      'Within 2–3 months',
      'Flexible / Next quarter',
      'Specific date…'
    ]
  },
  gen_budget: {
    type: 'dropdown_with_custom',
    currency: 'INR',
    options: [...INR_BUDGET_RANGES, CUSTOM_BUDGET_OPTION]
  },
  gen_definition_of_done: {
    type: 'chips',
    options: [
      'Staging review & sign-off',
      'Production deployment',
      'Automated tests passing',
      'Source code handoff',
      'Documentation included'
    ]
  },
  web_pages_list: {
    type: 'chips',
    options: ['Home', 'About', 'Services / Menu', 'Pricing', 'Contact Form', 'Blog', 'Login / Dashboard']
  },
  web_content_owner: {
    type: 'dropdown_with_custom',
    options: [
      'Client provides all copy & images',
      'Client provides copy; team sources stock media',
      'Team writes copy & creates assets',
      'Shared responsibility (TBD)',
      'Custom…'
    ]
  },
  web_core_features: {
    type: 'chips',
    options: ['Contact form', 'CMS / Admin', 'User authentication', 'Online payments', 'Search & filters', 'Analytics']
  },
  mobile_platforms: {
    type: 'chips',
    options: ['iOS', 'Android', 'Cross-platform (React Native / Flutter)']
  },
  mobile_auth_offline: {
    type: 'dropdown_with_custom',
    options: [
      'Online-only with Email / OAuth login',
      'No user login required',
      'Offline support with cloud sync',
      'Custom…'
    ]
  },
  api_integrations: {
    type: 'chips',
    options: ['REST JSON API', 'OAuth2 / JWT', 'Payment gateway', 'Email / SMS notifications', 'Third-party webhooks']
  },
  api_auth_roles: {
    type: 'dropdown_with_custom',
    options: [
      'Admin & Standard User roles',
      'Single role / API key auth',
      'Multi-tenant RBAC',
      'Public read, authenticated write',
      'Custom…'
    ]
  },
  design_deliverables: {
    type: 'chips',
    options: ['Figma wireframes', 'High-fidelity UI screens', 'Interactive prototype', 'Design system / tokens', 'Developer handoff']
  },
  design_brand_kit: {
    type: 'dropdown_with_custom',
    options: [
      'Client has existing logo & brand guidelines',
      'Client has logo only; need colours & typography',
      'Need full new brand identity',
      'Custom…'
    ]
  },
  ai_data_privacy: {
    type: 'dropdown_with_custom',
    options: [
      'Zero data retention; no PII sent to models',
      'Client-owned private dataset only',
      'Anonymized / redacted inputs required',
      'Custom…'
    ]
  },
  ai_accuracy_fallback: {
    type: 'dropdown_with_custom',
    options: [
      'Human-in-the-loop review before publishing',
      'Conservative fallback when confidence is low',
      'Automated validation + manual override',
      'Custom…'
    ]
  }
};

function inferControlConfig(question) {
  if (!question) return { type: 'text', options: [] };
  if (question.fieldId && PRESET_CONFIGS[question.fieldId]) {
    return PRESET_CONFIGS[question.fieldId];
  }
  const text = `${question.question || ''} ${question.fieldId || ''}`.toLowerCase();
  if (/\b(date|deadline|launch|when|timeline|week|month|march|friday)\b/.test(text)) {
    return PRESET_CONFIGS.gen_deadline;
  }
  if (/\b(budget|cost|price|ceiling|spend|fee)\b/.test(text)) {
    return PRESET_CONFIGS.gen_budget;
  }
  if (question.source === 'conflict') {
    return {
      type: 'dropdown_with_custom',
      options: ['Use the shorter / smaller option', 'Use the larger / extended option', 'Split into Phase 1 & Phase 2', 'Custom…']
    };
  }
  return {
    type: 'chips_or_text',
    options: ['Confirmed in scope', 'Out of scope (exclude)', 'Defer to Phase 2']
  };
}

const REASON_PRESETS = [
  'Team decision — client has not confirmed this',
  'Confirmed by client (quote recorded)',
  'Standard project scope decision',
  'Technical / delivery constraint',
  'Custom reason…'
];

export default function QuestionWizardModal({
  isOpen,
  questions,
  authToken = '',
  onClose,
  onAnswerQuestion,
  onComplete
}) {
  const [stepIndex, setStepIndex] = useState(0);
  const [dropdownVal, setDropdownVal] = useState('');
  const [specificDate, setSpecificDate] = useState('');
  const [customText, setCustomText] = useState('');
  const [customAmount, setCustomAmount] = useState('');
  const [selectedChips, setSelectedChips] = useState([]);
  const [reasonPreset, setReasonPreset] = useState(REASON_PRESETS[0]);
  const [customReason, setCustomReason] = useState('');
  const [validationError, setValidationError] = useState(null);
  const [voiceHint, setVoiceHint] = useState('');

  const voice = useVoiceBrief({
    authToken,
    onFinalTranscript: (text) => {
      if (!text) return;
      const intent = parseVoiceIntent(text, { mode: 'answer', activeQuestion: currentQuestion });
      if (intent.intent === VOICE_INTENTS.SKIP_QUESTION || intent.intent === VOICE_INTENTS.NEXT_QUESTION) {
        advanceOrFinish();
        return;
      }
      if (intent.intent === VOICE_INTENTS.STOP_SPEAKING) {
        voice.stopSpeaking();
        return;
      }

      const value =
        intent.intent === VOICE_INTENTS.UPDATE_FIELD || intent.intent === VOICE_INTENTS.ANSWER_QUESTION
          ? intent.value || intent.answer || text
          : text;
      const applied = applyVoiceToControls(value, intent);
      setValidationError(null);
      setVoiceHint(applied || `Heard: ${value}`);
    },
    onNoSpeech: () => {
      setVoiceHint('I did not catch the update. Try again or type your answer.');
    }
  });

  const currentQuestion = questions[stepIndex] || null;
  const config = useMemo(() => inferControlConfig(currentQuestion), [currentQuestion]);

  useEffect(() => {
    if (!isOpen) {
      voice.stopListening();
      voice.stopSpeaking();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    setStepIndex(0);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    setStepIndex((current) => (current >= questions.length ? 0 : current));
  }, [isOpen, questions.length]);

  function readQuestionAloud() {
    if (!currentQuestion) return;
    voice.speak(`${currentQuestion.question}. ${currentQuestion.whyItMatters || ''}`);
  }

  useEffect(() => {
    if (!currentQuestion) return;
    setValidationError(null);
    setSpecificDate('');
    setCustomText('');
    setCustomAmount('');
    setSelectedChips([]);
    setReasonPreset(REASON_PRESETS[0]);
    setCustomReason('');
    setVoiceHint('');
    if (config.type === 'date_dropdown' || config.type === 'dropdown_with_custom') {
      setDropdownVal(config.options[0] || '');
    } else {
      setDropdownVal('');
    }
  }, [stepIndex, currentQuestion?.id, config]);

  if (!isOpen || !currentQuestion) return null;

  const isLast = stepIndex >= questions.length - 1;

  function toggleChip(chip) {
    setSelectedChips((prev) =>
      prev.includes(chip) ? prev.filter((c) => c !== chip) : [...prev, chip]
    );
  }

  function applyVoiceToControls(text, intent = {}) {
    const value = String(text || '').trim();
    if (!value) return '';

    if (config.type === 'dropdown_with_custom' && config.currency === 'INR') {
      const amount = value.match(/(\d[\d,]*(?:\.\d+)?)/);
      if (amount) {
        const cleanAmount = amount[1].replace(/,/g, '');
        setDropdownVal(CUSTOM_BUDGET_OPTION);
        setCustomAmount(cleanAmount);
        return `Detected budget: ${formatINR(cleanAmount)}`;
      }
    }

    if (config.type === 'date_dropdown') {
      const matchingOption = config.options.find((option) =>
        value.toLowerCase().includes(option.toLowerCase())
      );
      if (matchingOption) {
        setDropdownVal(matchingOption);
        return `Detected deadline: ${matchingOption}`;
      }
      setDropdownVal('Specific date…');
      setSpecificDate(value);
      return `Detected deadline: ${value}`;
    }

    if (config.type === 'dropdown_with_custom') {
      const matchingOption = config.options.find((option) =>
        value.toLowerCase().includes(option.toLowerCase())
      );
      if (matchingOption) {
        setDropdownVal(matchingOption);
        return `Detected: ${matchingOption}`;
      }
      setDropdownVal(CUSTOM_BUDGET_OPTION);
      setCustomText(value);
      return `Heard: ${value}`;
    }

    if (config.type === 'chips' || config.type === 'chips_or_text') {
      const matched = config.options.filter((option) =>
        value.toLowerCase().includes(option.toLowerCase())
      );
      if (matched.length > 0) {
        setSelectedChips(matched);
        return `Detected: ${matched.join(', ')}`;
      }
      setCustomText(value);
      return `Heard: ${value}`;
    }

    setCustomText(value);
    return `Heard: ${value}`;
  }

  function buildAnswerValue() {
    if (config.type === 'date_dropdown') {
      if (dropdownVal === 'Specific date…') {
        return specificDate ? `Target date: ${specificDate}` : '';
      }
      return dropdownVal;
    }
    if (config.type === 'dropdown_with_custom') {
      if (dropdownVal.startsWith('Custom')) {
        if (config.currency === 'INR') return formatINR(customAmount);
        return customText.trim();
      }
      return dropdownVal;
    }
    if (config.type === 'chips' || config.type === 'chips_or_text') {
      const parts = [...selectedChips];
      if (customText.trim()) parts.push(customText.trim());
      return parts.join(', ');
    }
    return customText.trim();
  }

  function advanceOrFinish() {
    if (isLast) {
      onComplete();
    } else {
      setStepIndex((i) => i + 1);
    }
  }

  function handleNext(e) {
    e.preventDefault();
    const answerValue = buildAnswerValue();
    if (!answerValue) {
      setValidationError(
        config.currency === 'INR' && dropdownVal === CUSTOM_BUDGET_OPTION
          ? 'Enter a valid custom amount in rupees, for example 75000.'
          : 'Please choose an option or enter a short answer (or click Skip).'
      );
      return;
    }
    const finalReason =
      reasonPreset === 'Custom reason…' ? customReason.trim() || 'Recorded by the team' : reasonPreset;

    onAnswerQuestion({
      question: currentQuestion,
      answerValue,
      reason: finalReason
    });
    advanceOrFinish();
  }

  return (
    <ModalFrame label="Clarify project details" onClose={onClose}>
      <div className="br-modal br-wizard-modal">
        <div className="br-card-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span className="br-badge br-badge-mono">
              QUESTION {stepIndex + 1} OF {questions.length}
            </span>
            <span className="br-badge br-badge-unclear">{currentQuestion.priorityBand}</span>
          </div>
          <button type="button" className="br-btn br-btn-sm" onClick={onClose} aria-label="Close question window">
            <X size={14} />
          </button>
        </div>

        <form className="br-card-body br-wizard-body" onSubmit={handleNext}>
          <div className="br-wizard-progress">
            <div
              className="br-wizard-progress-bar"
              style={{ width: `${((stepIndex + 1) / questions.length) * 100}%` }}
            />
          </div>

          <h2 className="br-wizard-question">
            <HelpCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{currentQuestion.question}</span>
          </h2>
          <p className="br-muted-note">{currentQuestion.whyItMatters}</p>

          <div className="br-wizard-voice">
            <button
              type="button"
              className={`br-btn br-btn-sm ${voice.isListening ? 'br-btn-primary' : ''}`}
              onClick={() => (voice.isListening ? voice.stopListening() : voice.startListening())}
              disabled={!voice.sttSupported}
            >
              {voice.isListening ? <Radio size={13} /> : <Mic size={13} />}
              {voice.isListening ? 'Listening… stop & record' : 'Dictate answer'}
            </button>
            <button type="button" className="br-btn br-btn-sm" onClick={readQuestionAloud} disabled={!voice.ttsSupported}>
              <Volume2 size={13} /> Read question aloud
            </button>
            {voice.isSpeaking && (
              <button type="button" className="br-btn br-btn-sm" onClick={voice.stopSpeaking}>
                <Square size={12} /> Stop
              </button>
            )}
            {(!voice.sttSupported && voice.fallbackSupported) && (
              <button
                type="button"
                className={`br-btn br-btn-sm ${voice.fallbackRecording ? 'br-btn-primary' : ''}`}
                onClick={() => (voice.fallbackRecording ? voice.stopFallbackRecording() : voice.startFallbackRecording())}
                disabled={voice.fallbackBusy}
              >
                <Mic size={13} /> {voice.fallbackBusy ? 'Transcribing…' : voice.fallbackRecording ? 'Stop & send' : 'Record note'}
              </button>
            )}
          </div>
          {voice.transcript && (
            <p className="br-muted-note br-wizard-transcript">
              <strong>Heard:</strong> {voice.transcript}
            </p>
          )}
          {voiceHint && (
            <p className="br-voice-detected" role="status">
              {voiceHint}
            </p>
          )}
          {voice.micError && (
            <div className="br-banner br-banner-amber" role="alert">
              <span>{voice.micError}</span>
            </div>
          )}

          {/* Standardized Input Control */}
          <div className="br-wizard-control">
            {(config.type === 'date_dropdown' || config.type === 'dropdown_with_custom') && (
              <>
                <label className="br-field-label" htmlFor="wizard-select">
                  Select an option
                </label>
                <select
                  id="wizard-select"
                  className="br-input br-select"
                  value={dropdownVal}
                  onChange={(e) => {
                    setDropdownVal(e.target.value);
                    setValidationError(null);
                  }}
                >
                  {config.options.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>

                {config.type === 'date_dropdown' && dropdownVal === 'Specific date…' && (
                  <div style={{ marginTop: '0.55rem' }}>
                    <label className="br-field-label" htmlFor="wizard-date-picker">
                      Pick exact date
                    </label>
                    <input
                      id="wizard-date-picker"
                      type="date"
                      className="br-input"
                      value={specificDate}
                      onChange={(e) => {
                        setSpecificDate(e.target.value);
                        setValidationError(null);
                      }}
                    />
                  </div>
                )}

                {config.type === 'dropdown_with_custom' && dropdownVal.startsWith('Custom') && (
                  <div style={{ marginTop: '0.55rem' }}>
                    {config.currency === 'INR' ? (
                      <div className="br-currency-input">
                        <span aria-hidden="true">₹</span>
                        <input
                          type="number"
                          className="br-input"
                          min="1"
                          step="1000"
                          inputMode="numeric"
                          placeholder="Enter amount in rupees, e.g. 75000"
                          aria-label="Custom budget amount in Indian rupees"
                          value={customAmount}
                          onChange={(e) => {
                            setCustomAmount(e.target.value);
                            setValidationError(null);
                          }}
                        />
                      </div>
                    ) : (
                      <input
                        type="text"
                        className="br-input"
                        placeholder="Enter specific value…"
                        value={customText}
                        onChange={(e) => {
                          setCustomText(e.target.value);
                          setValidationError(null);
                        }}
                      />
                    )}
                    {config.currency === 'INR' && parseINRAmount(customAmount) !== null && (
                      <p className="br-muted-note" style={{ marginTop: '0.35rem' }}>
                        Will be recorded as {formatINR(customAmount)}.
                      </p>
                    )}
                  </div>
                )}
              </>
            )}

            {(config.type === 'chips' || config.type === 'chips_or_text') && (
              <>
                <span className="br-field-label">Select one or more</span>
                <div className="br-chip-grid">
                  {config.options.map((chip) => {
                    const active = selectedChips.includes(chip);
                    return (
                      <button
                        key={chip}
                        type="button"
                        className={`br-chip ${active ? 'is-selected' : ''}`}
                        onClick={() => {
                          toggleChip(chip);
                          setValidationError(null);
                        }}
                      >
                        {active && <CheckCircle2 size={13} />} {chip}
                      </button>
                    );
                  })}
                </div>
                <input
                  type="text"
                  className="br-input"
                  style={{ marginTop: '0.6rem' }}
                  placeholder="Or add a short detail in one line (optional)…"
                  value={customText}
                  onChange={(e) => {
                    setCustomText(e.target.value);
                    setValidationError(null);
                  }}
                />
              </>
            )}

            {config.type === 'text' && (
              <input
                type="text"
                className="br-input"
                placeholder="Short answer…"
                value={customText}
                onChange={(e) => {
                  setCustomText(e.target.value);
                  setValidationError(null);
                }}
              />
            )}
          </div>

          {/* Standardized Reason Dropdown */}
          <div className="br-wizard-reason">
            <label className="br-field-label" htmlFor="wizard-reason">
              Decision basis (logged in Assumption Ledger)
            </label>
            <select
              id="wizard-reason"
              className="br-input br-select"
              value={reasonPreset}
              onChange={(e) => setReasonPreset(e.target.value)}
            >
              {REASON_PRESETS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            {reasonPreset === 'Custom reason…' && (
              <input
                type="text"
                className="br-input"
                style={{ marginTop: '0.45rem' }}
                placeholder="Why are we deciding this?"
                value={customReason}
                onChange={(e) => setCustomReason(e.target.value)}
              />
            )}
          </div>

          {validationError && (
            <div className="br-banner br-banner-error" role="alert">
              <span>{validationError}</span>
            </div>
          )}

          <div className="br-wizard-actions">
            <button type="button" className="br-btn br-btn-sm" onClick={advanceOrFinish}>
              <SkipForward size={14} /> Skip
            </button>
            <button type="submit" className="br-btn br-btn-primary">
              {isLast ? 'Finish & Update Brief' : 'Next'} <ArrowRight size={15} />
            </button>
          </div>
        </form>
      </div>
    </ModalFrame>
  );
}
