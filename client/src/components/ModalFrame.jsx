import React, { useEffect, useRef } from 'react';

export default function ModalFrame({ label, className = '', onClose, children }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    const opener = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      requestAnimationFrame(() => {
        if (opener instanceof HTMLElement && opener.isConnected && !dialog.open) {
          opener.focus({ preventScroll: true });
        }
      });
    };
  }, []);

  return (
    <dialog ref={dialogRef} aria-label={label} className={`br-modal-backdrop br-native-modal ${className}`}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}>
      {children}
    </dialog>
  );
}
