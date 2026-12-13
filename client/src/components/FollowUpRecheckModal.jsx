import React, { useState } from 'react';
import { X, MessageSquareMore, RefreshCw, AlertTriangle } from 'lucide-react';

export default function FollowUpRecheckModal({ isOpen, onClose, onSubmit, busy = false, error = null, openQuestionCount = 0 }) {
  const [replyText, setReplyText] = useState('');
  const [localError, setLocalError] = useState(null);

  if (!isOpen) return null;

  async function handleSubmit(event) {
    event.preventDefault();
    if (!replyText.trim()) {
      setLocalError('Paste or type the client reply before re-checking.');
      return;
    }
    setLocalError(null);
    const ok = await onSubmit(replyText.trim());
    if (ok) setReplyText('');
  }

  return (
    <div className="br-modal-backdrop" role="dialog" aria-modal="true" aria-label="Re-check client follow-up">
      <div className="br-modal" style={{ maxWidth: 640 }}>
        <div className="br-card-header">
          <div>
            <span className="br-mono-tag">FOLLOW-UP</span>
            <strong style={{ display: 'block' }}>
              <MessageSquareMore size={16} /> Re-check a client reply
            </strong>
          </div>
          <button type="button" className="br-btn br-btn-sm" onClick={onClose} aria-label="Close follow-up window">
            <X size={14} />
          </button>
        </div>

        <form className="br-card-body" onSubmit={handleSubmit}>
          <p className="br-muted-note" style={{ marginTop: 0 }}>
            Only the new reply is verified. Existing confirmed facts and ledger entries stay untouched; new statements
            still need a verbatim quote and all verification gates to become Confirmed.
          </p>

          {openQuestionCount > 0 && (
            <p className="br-muted-note">
              {openQuestionCount} question{openQuestionCount === 1 ? '' : 's'} remain open. Paste the client&apos;s answer
              below to re-check it.
            </p>
          )}

          <label className="br-field-label" htmlFor="followup-reply">
            Client reply or follow-up note
          </label>
          <textarea
            id="followup-reply"
            className="br-textarea"
            placeholder="e.g. Budget is ₹75,000. We supply all copy and the logo. Launch by 15 April."
            value={replyText}
            onChange={(event) => {
              setReplyText(event.target.value);
              setLocalError(null);
            }}
            maxLength={12000}
          />

          {(localError || error) && (
            <div className="br-banner br-banner-error" role="alert" style={{ marginTop: '0.6rem' }}>
              <AlertTriangle size={15} />
              <span>{localError || error}</span>
            </div>
          )}

          <div className="br-wizard-actions" style={{ marginTop: '0.8rem' }}>
            <button type="button" className="br-btn br-btn-sm" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="br-btn br-btn-primary" disabled={busy}>
              {busy ? <RefreshCw size={14} /> : <MessageSquareMore size={14} />}
              {busy ? 'Re-checking…' : 'Re-check reply'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
