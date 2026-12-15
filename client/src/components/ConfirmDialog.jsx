import React, { useEffect, useId, useRef } from 'react';

export default function ConfirmDialog({ title, children, confirmLabel, onCancel, onConfirm }) {
  const ref = useRef(null);
  const titleId = useId();
  const descriptionId = useId();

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
        <div className="br-filter-options">
          <button type="button" className="br-btn" autoFocus onClick={onCancel}>Cancel</button>
          <button type="button" className="br-btn br-btn-danger" onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </dialog>
  );
}
