import ModalFrame from './ModalFrame.jsx';
import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';

function ScopePreview({ preview }) {
  const { base, candidate, diff } = preview;
  const candidateIds = new Set(candidate.items.map((item) => item.id));
  const removed = base.items.filter((item) => !candidateIds.has(item.id));
  const reopened = diff.updated.filter((item) => item.from !== 'unclear' && item.to === 'unclear');
  const changed = diff.updated.filter((item) => !reopened.includes(item));
  const previousConflicts = new Set((base.conflicts || []).map((item) =>
    JSON.stringify([item.itemAId, item.itemBId, item.detailA, item.detailB])));
  const conflicts = (candidate.conflicts || []).filter((item) =>
    !previousConflicts.has(JSON.stringify([item.itemAId, item.itemBId, item.detailA, item.detailB])));
  const priorQuestions = new Set((base.questions || []).map((item) => item.question));
  const nextQuestions = new Set((candidate.questions || []).map((item) => item.question));
  const changes = [
    ['Added', diff.added.map((item) => `${item.text} (${item.status.replaceAll('_', ' ')})`)],
    ['Reopened', reopened.map((item) => item.text)],
    ['Updated', changed.map((item) => item.text)],
    ['Resolved', diff.resolved.filter((item) => candidateIds.has(item.id) || item.from === 'missing').map((item) => item.text)],
    ['Removed', removed.map((item) => item.description)],
    ['Questions to ask', [...nextQuestions].filter((question) => !priorQuestions.has(question))],
    ['Questions no longer listed', [...priorQuestions].filter((question) => !nextQuestions.has(question))],
    ['New conflicts', [...new Set(conflicts.map((item) => item.question))]],
    ['Brief fields', diff.fieldChanges.map((item) => `${item.label}: ${item.previous} → ${item.current}`)]
  ].filter(([, items]) => items.length);

  return (
    <div className="br-card-body">
      <p>Review these proposed changes before applying them to the draft.</p>
      {changes.length === 0 && <p>No changes to scope were found. You can still keep the reply in the brief’s source history.</p>}
      {changes.map(([label, items]) => (
        <section key={label}>
          <h3>{label} ({items.length})</h3>
          <ul>{items.map((text, index) => <li key={index}>{text}</li>)}</ul>
        </section>
      ))}
    </div>
  );
}

export default function FollowUpRecheckModal({
  isOpen, onClose, onSubmit, busy, error, incomingReply, preview, onApply, onEdit
}) {
  const [replyText, setReplyText] = useState('');
  useEffect(() => {
    if (!isOpen) setReplyText('');
  }, [isOpen]);

  if (!isOpen) return null;

  const text = incomingReply?.text ?? replyText;
  const title = preview ? 'Review scope changes' : 'Check a client reply';
  return (
    <ModalFrame label={title} onClose={onClose}>
      <div className="br-modal" style={{ maxWidth: 660 }}>
        <div className="br-card-header">
          <h2>{title}</h2>
          <button type="button" className="br-btn br-btn-sm" onClick={onClose} disabled={busy} aria-label="Close reply review">
            <X size={14} />
          </button>
        </div>

        {incomingReply && <div className="br-card-body">
          <strong>{incomingReply.question}</strong>
          <p className="br-reply-text">{incomingReply.text}</p>
          <p className="br-muted-note">Submitted by {incomingReply.authorName}</p>
        </div>}

        {preview ? <>
          <ScopePreview preview={preview} />
          <div className="br-card-footer br-wizard-actions">
            <button type="button" className="br-btn" onClick={onEdit}>Back to reply</button>
            <button type="button" className="br-btn br-btn-primary" onClick={onApply}>Apply to draft</button>
          </div>
        </> : (
          <form className="br-card-body" onSubmit={(event) => {
            event.preventDefault();
            if (text.trim() && !busy && !incomingReply?.applied) onSubmit(text.trim());
          }}>
            {!incomingReply && <>
              <label className="br-field-label" htmlFor="followup-reply">Client reply</label>
              <textarea id="followup-reply" className="br-textarea" value={replyText}
                onChange={(event) => setReplyText(event.target.value)} required maxLength={12000}
                placeholder="Paste the client’s answer or follow-up message" />
            </>}
            {incomingReply?.applied && <p>This answer is already in the saved brief.</p>}
            {error && <p className="br-banner br-banner-error" role="alert">{error}</p>}
            <div className="br-wizard-actions">
              <button type="button" className="br-btn br-btn-sm" onClick={onClose} disabled={busy}>Cancel</button>
              <button type="submit" className="br-btn br-btn-primary" disabled={busy || !text.trim() || incomingReply?.applied}>
                {busy ? 'Checking evidence…' : 'Check reply and preview changes'}
              </button>
            </div>
          </form>
        )}
      </div>
    </ModalFrame>
  );
}
