import React, { useEffect, useId, useRef, useState } from 'react';

export default function ConfirmDialog({
  title,
  children,
  confirmLabel,
  onCancel,
  onConfirm,
  confirmationText,
  busy = false,
  error = ''
}) {
  const ref = useRef(null);
  const titleId = useId();
  const descriptionId = useId();
  const inputId = useId();
  const [enteredText, setEnteredText] = useState('');
  const requiresExactText = typeof confirmationText === 'string';
  const canConfirm = !busy && (!requiresExactText || enteredText === confirmationText);

  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog ref={ref} className="br-confirm-dialog br-modal" aria-labelledby={titleId}
      aria-describedby={descriptionId} onCancel={onCancel}>
      <div className="br-card-body">
        <h2 id={titleId}>{title}</h2>
        <p id={descriptionId}>{children}</p>
        {requiresExactText && (
          <div className="br-confirm-name-field">
            <label className="br-field-label" htmlFor={inputId}>
              Type <strong>{confirmationText}</strong> to confirm
            </label>
            <input
              id={inputId}
              className="br-input"
              value={enteredText}
              onChange={(event) => setEnteredText(event.target.value)}
              autoComplete="off"
              autoFocus
            />
          </div>
        )}
        {error && <p className="br-banner br-banner-error" role="alert">{error}</p>}
        <div className="br-filter-options">
          <button type="button" className="br-btn" autoFocus={!requiresExactText} onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className="br-btn br-btn-danger"
            onClick={onConfirm}
            disabled={!canConfirm}
          >
            {busy ? 'Deleting…' : confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
