import React, { useEffect, useState } from 'react';
import { X, Copy, Check, QrCode, RefreshCw, ShieldOff, Link2, AlertTriangle } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';

export default function ShareModal({
  isOpen,
  onClose,
  briefId,
  authToken,
  shareEnabled,
  shareToken,
  shareUpdatedAt,
  onShareChange
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);
  const [localEnabled, setLocalEnabled] = useState(Boolean(shareEnabled));
  const [localToken, setLocalToken] = useState(shareToken || '');

  useEffect(() => {
    setLocalEnabled(Boolean(shareEnabled));
    setLocalToken(shareToken || '');
    setError(null);
    setCopied(false);
  }, [isOpen, shareEnabled, shareToken]);

  if (!isOpen) return null;

  const shareUrl = localToken
    ? `${typeof window !== 'undefined' ? window.location.origin : ''}/share/${localToken}`
    : '';

  async function toggle(enabled) {
    if (!briefId) {
      setError('Save this brief to your account before sharing it.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/briefs/${briefId}/share`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({ enabled })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not update the share link.');
      setLocalEnabled(Boolean(data.shareEnabled));
      setLocalToken(data.shareToken || '');
      onShareChange?.({
        shareEnabled: Boolean(data.shareEnabled),
        shareToken: data.shareToken || null,
        shareUpdatedAt: data.shareUpdatedAt || null
      });
    } catch (err) {
      setError(err.message || 'Could not update the share link.');
    } finally {
      setBusy(false);
    }
  }

  async function copyLink() {
    if (!shareUrl) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      } else {
        throw new Error('Clipboard unavailable');
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Clipboard permission was denied. Select the link below and copy it manually.');
    }
  }

  return (
    <div className="br-modal-backdrop" role="dialog" aria-modal="true" aria-label="Share client status link">
      <div className="br-modal br-share-modal">
        <div className="br-card-header">
          <div>
            <span className="br-mono-tag">CLIENT VIEW</span>
            <strong style={{ display: 'block' }}>Share status link</strong>
          </div>
          <button type="button" className="br-btn br-btn-sm" onClick={onClose} aria-label="Close share window">
            <X size={14} />
          </button>
        </div>

        <div className="br-card-body">
          {!briefId ? (
            <div className="br-banner br-banner-amber" role="status">
              <AlertTriangle size={16} />
              <span>Save this brief first. A share link always points to a saved revision.</span>
            </div>
          ) : (
            <>
              <p className="br-muted-note" style={{ marginTop: 0 }}>
                Anyone with this link sees a read-only status page with verified client quotes, team decisions, and open
                questions. No account details or API keys are exposed.
              </p>

              <div className="br-share-toggle">
                <button
                  type="button"
                  className={`br-btn ${localEnabled ? 'br-btn-primary' : ''}`}
                  onClick={() => toggle(!localEnabled)}
                  disabled={busy}
                >
                  {busy ? <RefreshCw size={14} /> : localEnabled ? <ShieldOff size={14} /> : <Link2 size={14} />}
                  {busy ? 'Updating…' : localEnabled ? 'Revoke link' : 'Create share link'}
                </button>
                <span className={`br-badge ${localEnabled ? 'br-badge-confirmed' : 'br-badge-mono'}`}>
                  {localEnabled ? 'Sharing enabled' : 'Private'}
                </span>
              </div>

              {localEnabled && shareUrl && (
                <div className="br-share-link-row">
                  <input
                    className="br-input"
                    readOnly
                    value={shareUrl}
                    onFocus={(event) => event.target.select()}
                    aria-label="Shareable status link"
                  />
                  <button type="button" className="br-btn br-btn-sm" onClick={copyLink}>
                    {copied ? <Check size={14} /> : <Copy size={14} />}
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              )}

              {localEnabled && shareUrl && (
                <div className="br-qr-wrap">
                  <QRCodeSVG value={shareUrl} size={148} bgColor="#ffffff" fgColor="#111111" level="M" />
                  <div>
                    <strong>Scan on mobile</strong>
                    <p className="br-muted-note" style={{ margin: 0 }}>
                      The QR code is generated locally in your browser — no third-party request.
                    </p>
                    <a className="br-btn br-btn-sm" href={shareUrl} target="_blank" rel="noreferrer">
                      <QrCode size={14} /> Open client view
                    </a>
                  </div>
                </div>
              )}

              {shareUpdatedAt && (
                <p className="br-muted-note" style={{ marginBottom: 0 }}>
                  Last share change: {new Date(shareUpdatedAt).toLocaleString()}
                </p>
              )}
            </>
          )}

          {error && (
            <div className="br-banner br-banner-error" role="alert">
              <span>{error}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
