import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MessageSquarePlus, Mic, Radio, Send, Check, CheckCheck, RotateCcw, Volume2, Square } from 'lucide-react';
import { useVoiceBrief } from '../hooks/useVoiceBrief.js';

const SECTIONS = [
  { id: 'general', label: 'General' },
  { id: 'overview', label: 'Project overview' },
  { id: 'requirements', label: 'Confirmed requirements' },
  { id: 'exclusions', label: 'Scope & exclusions' },
  { id: 'deliverables', label: 'Deliverables' },
  { id: 'technical', label: 'Technical context' },
  { id: 'questions', label: 'Open questions' }
];

function sourceLabel(entry) {
  return entry.source === 'voice' ? 'Voice' : 'Text';
}

function statusTone(status) {
  if (status === 'resolved') return 'br-badge-confirmed';
  if (status === 'acknowledged') return 'br-badge-user';
  return 'br-badge-unclear';
}

/**
 * Shared feedback surface for developer suggestions. Shared developers can add
 * text or voice-transcribed notes; only the project owner can change status.
 */
export default function DeveloperFeedbackPanel({
  briefId,
  authToken,
  isOwner = false,
  allowSuggestions = true,
  allowVoice = true,
  onFeedbackChange,
  title = 'Developer feedback',
  tag = 'REVIEW',
  submitLabel = 'Submit feedback',
  note = ''
}) {
  const [feedback, setFeedback] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [targetSection, setTargetSection] = useState('general');
  const [targetItemId, setTargetItemId] = useState('');
  const [comment, setComment] = useState('');
  const [source, setSource] = useState('text');
  const [submitting, setSubmitting] = useState(false);
  const [statusBusy, setStatusBusy] = useState(null);
  const commentRef = useRef(comment);

  useEffect(() => {
    commentRef.current = comment;
  }, [comment]);

  const voice = useVoiceBrief({
    authToken,
    onFinalTranscript: (text) => {
      if (!text) return;
      setComment((current) => (current ? `${current} ${text}` : text));
      setSource('voice');
    }
  });

  const loadFeedback = useCallback(async () => {
    if (!briefId || !authToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/briefs/${briefId}/feedback`, {
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not load feedback.');
      const list = Array.isArray(data.feedback) ? data.feedback : [];
      setFeedback(list);
      onFeedbackChange?.(list);
    } catch (err) {
      setError(err.message || 'Could not load feedback.');
    } finally {
      setLoading(false);
    }
  }, [briefId, authToken, onFeedbackChange]);

  useEffect(() => {
    loadFeedback();
  }, [loadFeedback]);

  async function handleSubmit(event) {
    event.preventDefault();
    const clean = comment.trim();
    if (!clean || !briefId || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/briefs/${briefId}/feedback`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({
          targetSection,
          targetItemId: targetItemId.trim(),
          comment: clean,
          source
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not submit feedback.');
      const list = Array.isArray(data.feedback) ? data.feedback : [];
      setFeedback(list);
      onFeedbackChange?.(list);
      setComment('');
      setTargetItemId('');
      setSource('text');
      voice.resetTranscript?.();
    } catch (err) {
      setError(err.message || 'Could not submit feedback.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStatus(entry, status) {
    if (!briefId || statusBusy) return;
    setStatusBusy(`${entry.id}:${status}`);
    setError(null);
    try {
      const res = await fetch(
        `/api/briefs/${briefId}/feedback/${encodeURIComponent(entry.id)}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`
          },
          body: JSON.stringify({ status })
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not update feedback.');
      const list = Array.isArray(data.feedback) ? data.feedback : [];
      setFeedback(list);
      onFeedbackChange?.(list);
    } catch (err) {
      setError(err.message || 'Could not update feedback.');
    } finally {
      setStatusBusy(null);
    }
  }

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

  const busyRecording = voice.isListening || voice.fallbackRecording;
  const voiceAvailable = allowVoice && (voice.sttSupported || voice.fallbackSupported);
  const openCount = feedback.filter((entry) => entry.status === 'open').length;

  return (
    <div className="br-card br-feedback-panel" aria-label={title}>
      <div className="br-card-header">
        <div>
          <span className="br-mono-tag">{tag}</span>
          <strong style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <MessageSquarePlus size={15} /> {title}
          </strong>
        </div>
        <span className="br-badge br-badge-mono">
          {openCount} open · {feedback.length} total
        </span>
      </div>

      <div className="br-card-body">
        {allowSuggestions && (
          <form className="br-feedback-form" onSubmit={handleSubmit}>
            <div className="br-project-settings-grid">
              <div>
                <label className="br-field-label" htmlFor="feedback-section">
                  Target section
                </label>
                <select
                  id="feedback-section"
                  className="br-input br-select"
                  value={targetSection}
                  onChange={(event) => setTargetSection(event.target.value)}
                >
                  {SECTIONS.map((section) => (
                    <option key={section.id} value={section.id}>
                      {section.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="br-field-label" htmlFor="feedback-item">
                  Requirement ID <span className="br-muted-note">(optional)</span>
                </label>
                <input
                  id="feedback-item"
                  className="br-input"
                  value={targetItemId}
                  maxLength={120}
                  placeholder="e.g. REQ-002"
                  onChange={(event) => setTargetItemId(event.target.value)}
                />
              </div>
            </div>

            <label className="br-field-label" htmlFor="feedback-comment">
              Change suggestion
            </label>
            <textarea
              id="feedback-comment"
              className="br-input br-textarea"
              value={comment}
              maxLength={2000}
              placeholder="Describe what should change, and why."
              onChange={(event) => {
                setComment(event.target.value);
                if (source === 'voice') setSource('text');
              }}
              required
            />

            <div className="br-feedback-actions">
              {voiceAvailable && (
                <button
                  type="button"
                  className={`br-btn br-btn-sm ${busyRecording ? 'br-btn-primary' : ''}`}
                  onClick={toggleDictation}
                  disabled={voice.fallbackBusy}
                >
                  {busyRecording ? <Radio size={13} /> : <Mic size={13} />}
                  {voice.fallbackBusy
                    ? 'Transcribing…'
                    : voice.isListening
                      ? 'Listening…'
                      : voice.fallbackRecording
                        ? 'Stop & send'
                        : 'Record voice feedback'}
                </button>
              )}
              <button
                type="button"
                className="br-btn br-btn-sm br-icon-btn"
                onClick={() => voice.speak(`New ${title.toLowerCase()}`)}
                disabled={!voice.ttsSupported}
                aria-label="Read the feedback form aloud"
                title="Read aloud"
              >
                <Volume2 size={13} />
              </button>
              {voice.isSpeaking && (
                <button type="button" className="br-btn br-btn-sm" onClick={voice.stopSpeaking}>
                  <Square size={12} /> Stop
                </button>
              )}
              <button type="submit" className="br-btn br-btn-sm br-btn-feedback" disabled={submitting}>
                <Send size={13} /> {submitting ? 'Sending…' : submitLabel}
              </button>
            </div>

            {voice.transcript && (
              <p className="br-muted-note" style={{ margin: 0 }}>
                <strong>Heard:</strong> {voice.transcript}
              </p>
            )}
            {voice.micError && (
              <p className="br-muted-note" role="status" style={{ margin: 0 }}>
                {voice.micError}
              </p>
            )}
            <p className="br-muted-note" style={{ margin: 0 }}>
              {note ||
                (source === 'voice'
                  ? 'This note will be tagged as voice feedback.'
                  : 'Feedback is saved with your name and role so the client knows who suggested it.')}
            </p>
          </form>
        )}

        {error && (
          <div className="br-banner br-banner-error" role="alert">
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <p className="br-muted-note">Loading feedback…</p>
        ) : feedback.length === 0 ? (
          <p className="br-muted-note">No developer feedback yet.</p>
        ) : (
          <div className="br-feedback-list">
            {feedback.map((entry) => (
              <article
                key={entry.id}
                className={`br-feedback-card ${entry.status === 'resolved' ? 'is-resolved' : ''}`}
              >
                <div className="br-feedback-meta">
                  <span className={`br-badge ${statusTone(entry.status)}`}>{entry.status}</span>
                  <span className="br-badge br-badge-mono">{sourceLabel(entry)}</span>
                  <span className="br-badge br-badge-mono">{entry.targetSection || 'general'}</span>
                  {entry.targetItemId && <code>{entry.targetItemId}</code>}
                  <span style={{ marginLeft: 'auto' }}>
                    {entry.authorName || 'Reviewer'} · {entry.authorRole || 'developer'} ·{' '}
                    {entry.createdAt ? new Date(entry.createdAt).toLocaleString() : ''}
                  </span>
                </div>
                <p>{entry.comment}</p>
                {isOwner && (
                  <div className="br-feedback-actions">
                    {entry.status === 'open' && (
                      <button
                        type="button"
                        className="br-btn br-btn-sm"
                        onClick={() => handleStatus(entry, 'acknowledged')}
                        disabled={Boolean(statusBusy)}
                      >
                        <Check size={13} /> Acknowledge
                      </button>
                    )}
                    {entry.status !== 'resolved' && (
                      <button
                        type="button"
                        className="br-btn br-btn-sm br-btn-primary"
                        onClick={() => handleStatus(entry, 'resolved')}
                        disabled={Boolean(statusBusy)}
                      >
                        <CheckCheck size={13} /> Resolve
                      </button>
                    )}
                    {entry.status !== 'open' && (
                      <button
                        type="button"
                        className="br-btn br-btn-sm"
                        onClick={() => handleStatus(entry, 'open')}
                        disabled={Boolean(statusBusy)}
                      >
                        <RotateCcw size={13} /> Reopen
                      </button>
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
