import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MessageSquarePlus, Mic, Radio, Send, Check, CheckCheck, RotateCcw, Volume2, Square, HelpCircle, PencilLine, CornerDownRight, Lock } from 'lucide-react';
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

const KIND_META = {
  note: { label: 'Note', tone: 'br-badge-mono' },
  question: { label: 'Client question', tone: 'br-badge-user' },
  change_request: { label: 'Change request', tone: 'br-badge-unclear' }
};

function kindMeta(kind) {
  return KIND_META[kind] || KIND_META.note;
}

function sourceLabel(entry) {
  return entry.source === 'voice' ? 'Voice' : 'Text';
}

function statusTone(status) {
  if (status === 'resolved') return 'br-badge-confirmed';
  if (status === 'acknowledged') return 'br-badge-user';
  return 'br-badge-unclear';
}

/**
 * Shared feedback surface for developer suggestions and client questions.
 * Clients can ask a question or request a change; developers reply in the same
 * thread. Only the project owner can change an item's status.
 */
export default function DeveloperFeedbackPanel({
  briefId,
  authToken,
  isOwner = false,
  allowSuggestions = true,
  allowVoice = true,
  allowQuestion = false,
  allowNote = false,
  allowChangeRequest = true,
  kind = 'note',
  canReply = true,
  readOnly = false,
  replyLabel = 'Reply',
  replyPlaceholder = 'Answer the question or respond to the request.',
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
  const [entryKind, setEntryKind] = useState(allowQuestion ? 'question' : kind);
  const [submitting, setSubmitting] = useState(false);
  const [statusBusy, setStatusBusy] = useState(null);
  const [replyDrafts, setReplyDrafts] = useState({});
  const [replyBusy, setReplyBusy] = useState(null);
  const commentRef = useRef(comment);

  useEffect(() => {
    setEntryKind(allowQuestion ? (allowNote ? kind : 'question') : kind);
  }, [allowQuestion, allowNote, kind]);

  const activeKind = allowQuestion ? entryKind : kind;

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
          source,
          kind: activeKind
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

  async function handleReply(event, entry) {
    event.preventDefault();
    const text = (replyDrafts[entry.id] || '').trim();
    if (!text || !briefId || replyBusy) return;
    setReplyBusy(entry.id);
    setError(null);
    try {
      const res = await fetch(
        `/api/briefs/${briefId}/feedback/${encodeURIComponent(entry.id)}/replies`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`
          },
          body: JSON.stringify({ comment: text, source: 'text' })
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not send your reply.');
      const list = Array.isArray(data.feedback) ? data.feedback : [];
      setFeedback(list);
      onFeedbackChange?.(list);
      setReplyDrafts((current) => ({ ...current, [entry.id]: '' }));
    } catch (err) {
      setError(err.message || 'Could not send your reply.');
    } finally {
      setReplyBusy(null);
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
        {readOnly && (
          <p className="br-readonly-note" role="status">
            <Lock size={13} /> Read-only. You can follow this project conversation, but only the
            project owner can post, reply or resolve items.
          </p>
        )}
        {allowSuggestions && !readOnly && (
          <form className="br-feedback-form" onSubmit={handleSubmit}>
            {allowQuestion && (
              <div className="br-feedback-kind" role="radiogroup" aria-label="What do you want to send?">
                {allowNote && (
                  <button
                    type="button"
                    role="radio"
                    aria-checked={entryKind === 'note'}
                    className={`br-btn br-btn-sm ${entryKind === 'note' ? 'br-btn-primary' : ''}`}
                    onClick={() => setEntryKind('note')}
                  >
                    <MessageSquarePlus size={13} /> Note
                  </button>
                )}
                <button
                  type="button"
                  role="radio"
                  aria-checked={entryKind === 'question'}
                  className={`br-btn br-btn-sm ${entryKind === 'question' ? 'br-btn-primary' : ''}`}
                  onClick={() => setEntryKind('question')}
                >
                  <HelpCircle size={13} /> Ask a question
                </button>
                {allowChangeRequest && (
                  <button
                    type="button"
                    role="radio"
                    aria-checked={entryKind === 'change_request'}
                    className={`br-btn br-btn-sm ${entryKind === 'change_request' ? 'br-btn-feedback' : ''}`}
                    onClick={() => setEntryKind('change_request')}
                  >
                    <PencilLine size={13} /> Request a change
                  </button>
                )}
              </div>
            )}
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
              {activeKind === 'question' ? 'Your question' : activeKind === 'change_request' ? 'Change suggestion' : 'Feedback'}
            </label>
            <textarea
              id="feedback-comment"
              className="br-input br-textarea"
              value={comment}
              maxLength={2000}
              placeholder={
                activeKind === 'question'
                  ? 'Ask the developer to clarify a requirement, decision, or next step.'
                  : activeKind === 'change_request'
                    ? 'Describe what should change, and why.'
                    : 'Add a note the other side can reply to.'
              }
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
                  className={`br-btn br-btn-sm br-voice-launcher ${busyRecording ? 'br-btn-primary is-listening' : ''}`}
                  onClick={toggleDictation}
                  disabled={voice.fallbackBusy}
                >
                  {busyRecording ? <Radio size={13} /> : <Mic size={13} />}
                  {voice.fallbackBusy
                    ? 'Transcribing…'
                    : voice.isListening
                      ? 'Stop listening'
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
                <Send size={13} />{' '}
                {submitting
                  ? 'Sending…'
                  : allowQuestion
                    ? entryKind === 'question'
                      ? 'Send question'
                      : entryKind === 'change_request'
                        ? 'Send change request'
                        : 'Send note'
                    : submitLabel}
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
                (allowQuestion
                  ? entryKind === 'question'
                    ? 'The other side will see your question and reply in this thread. It never edits the brief.'
                    : entryKind === 'change_request'
                      ? 'Your change request goes to the project owner for review. It never edits the brief or confirmed scope.'
                      : 'Your note is saved with your name and role so the other side knows who wrote it.'
                  : source === 'voice'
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
          <p className="br-muted-note">
            {allowQuestion ? 'No questions or change requests yet.' : 'No developer feedback yet.'}
          </p>
        ) : (
          <div className="br-feedback-list">
            {feedback.map((entry) => {
              const meta = kindMeta(entry.kind);
              const kindLabel =
                entry.kind === 'question'
                  ? `${entry.authorRole === 'client' ? 'Client' : 'Developer'} question`
                  : meta.label;
              const replies = Array.isArray(entry.replies) ? entry.replies : [];
              return (
                <article
                  key={entry.id}
                  className={`br-feedback-card ${entry.status === 'resolved' ? 'is-resolved' : ''}`}
                >
                  <div className="br-feedback-meta">
                    <span className={`br-badge ${statusTone(entry.status)}`}>{entry.status}</span>
                    <span className={`br-badge ${meta.tone}`}>{kindLabel}</span>
                    <span className="br-badge br-badge-mono">{sourceLabel(entry)}</span>
                    <span className="br-badge br-badge-mono">{entry.targetSection || 'general'}</span>
                    {entry.targetItemId && <code>{entry.targetItemId}</code>}
                    <span style={{ marginLeft: 'auto' }}>
                      {entry.authorName || 'Reviewer'} · {entry.authorRole || 'developer'} ·{' '}
                      {entry.createdAt ? new Date(entry.createdAt).toLocaleString() : ''}
                    </span>
                  </div>
                  <p>{entry.comment}</p>

                  {replies.length > 0 && (
                    <div className="br-feedback-thread">
                      {replies.map((reply) => (
                        <div key={reply.id} className="br-feedback-reply-item">
                          <CornerDownRight size={13} />
                          <div>
                            <div className="br-feedback-reply-meta">
                              <strong>{reply.authorName || 'Developer'}</strong>
                              <span className="br-muted-note">
                                {reply.authorRole || 'developer'} ·{' '}
                                {reply.createdAt ? new Date(reply.createdAt).toLocaleString() : ''}
                              </span>
                            </div>
                            <p>{reply.comment}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {canReply && !readOnly && (
                    <form className="br-feedback-reply-form" onSubmit={(event) => handleReply(event, entry)}>
                      <label className="br-field-label" htmlFor={`feedback-reply-${entry.id}`}>
                        {replyLabel}
                      </label>
                      <textarea
                        id={`feedback-reply-${entry.id}`}
                        className="br-input br-textarea"
                        rows={2}
                        maxLength={2000}
                        value={replyDrafts[entry.id] || ''}
                        placeholder={replyPlaceholder}
                        onChange={(event) =>
                          setReplyDrafts((current) => ({ ...current, [entry.id]: event.target.value }))
                        }
                      />
                      <div className="br-feedback-actions">
                        <button
                          type="submit"
                          className="br-btn br-btn-sm br-btn-primary"
                          disabled={replyBusy === entry.id || !(replyDrafts[entry.id] || '').trim()}
                        >
                          <CornerDownRight size={13} />{' '}
                          {replyBusy === entry.id ? 'Sending…' : 'Send reply'}
                        </button>
                      </div>
                    </form>
                  )}

                  {isOwner && !readOnly && (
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
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
