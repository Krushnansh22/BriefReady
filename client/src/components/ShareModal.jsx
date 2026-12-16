import SharedBriefView from './SharedBriefView.jsx';
import ModalFrame from './ModalFrame.jsx';
import React, { useCallback, useEffect, useState } from 'react';
import {
  X,
  Copy,
  Check,
  QrCode,
  RefreshCw,
  ShieldOff,
  Link2,
  AlertTriangle,
  UserPlus,
  Trash2,
  Users
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';

function roleBadgeClass(role) {
  return role === 'developer' ? 'br-badge-user' : 'br-badge-mono';
}

function roleLabel(role) {
  if (role === 'developer') return 'Developer';
  if (role === 'client') return 'Client';
  if (role === 'admin') return 'Admin';
  return 'Client';
}

export default function ShareModal({
  isOpen,
  onClose,
  briefId,
  authToken,
  shareEnabled,
  shareToken,
  shareUpdatedAt,
  onShareChange,
  onAccessChange
}) {
  const [preview, setPreview] = useState(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewError, setPreviewError] = useState(null);
  const [previewAttempt, setPreviewAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);
  const [localEnabled, setLocalEnabled] = useState(Boolean(shareEnabled));
  const [localToken, setLocalToken] = useState(shareToken || '');
  const [access, setAccess] = useState([]);
  const [accessLoading, setAccessLoading] = useState(false);
  const [accessError, setAccessError] = useState(null);
  const [grantEmail, setGrantEmail] = useState('');
  const [granting, setGranting] = useState(false);
  const [revokingId, setRevokingId] = useState(null);

  useEffect(() => {
    setLocalEnabled(Boolean(shareEnabled));
    setLocalToken(shareToken || '');
    setError(null);
    setCopied(false);
    setAccessError(null);
    setGrantEmail('');
  }, [isOpen, shareEnabled, shareToken]);

  const loadAccess = useCallback(async () => {
    if (!briefId || !authToken) return;
    setAccessLoading(true);
    setAccessError(null);
    try {
      const res = await fetch(`/api/briefs/${briefId}/access`, {
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not load project access.');
      setAccess(Array.isArray(data.access) ? data.access : []);
    } catch (err) {
      setAccessError(err.message || 'Could not load project access.');
    } finally {
      setAccessLoading(false);
    }
  }, [briefId, authToken]);

  useEffect(() => {
    if (isOpen && briefId) loadAccess();
  }, [isOpen, briefId, loadAccess]);

  useEffect(() => {
    if (!isOpen) setPreviewOpen(false);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !briefId || !previewOpen) return;
    const controller = new AbortController();
    setPreview(null);
    setPreviewError(null);
    async function loadPreview() {
      try {
        const res = await fetch(`/api/briefs/${encodeURIComponent(briefId)}/share-preview`, {
          headers: { Authorization: `Bearer ${authToken}` },
          signal: controller.signal
        });
        if (!res.ok) throw new Error('Could not load the saved preview.');
        const { share } = await res.json();
        if (!controller.signal.aborted) setPreview(share);
      } catch {
        if (!controller.signal.aborted) setPreviewError('Could not load the saved preview.');
      }
    }
    loadPreview();
    return () => controller.abort();
  }, [isOpen, briefId, authToken, previewOpen, previewAttempt, shareUpdatedAt]);

  if (!isOpen) return null;

  const shareUrl = localToken
    ? `${typeof window !== 'undefined' ? window.location.origin : ''}/share/${localToken}`
    : '';

  function updateAccess(next) {
    setAccess(next);
    onAccessChange?.(next);
  }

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
      if (!data.shareEnabled) updateAccess([]);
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

  async function grantAccess(event) {
    event.preventDefault();
    const email = grantEmail.trim();
    if (!email || !briefId) return;
    setGranting(true);
    setAccessError(null);
    try {
      const res = await fetch(`/api/briefs/${briefId}/access`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({ email })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not grant access.');
      updateAccess(Array.isArray(data.access) ? data.access : []);
      setGrantEmail('');
    } catch (err) {
      setAccessError(err.message || 'Could not grant access.');
    } finally {
      setGranting(false);
    }
  }

  async function revokeAccess(entry) {
    if (!briefId || revokingId) return;
    setRevokingId(String(entry.userId));
    setAccessError(null);
    try {
      const res = await fetch(
        `/api/briefs/${briefId}/access/${encodeURIComponent(entry.userId)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${authToken}` }
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not revoke access.');
      updateAccess(Array.isArray(data.access) ? data.access : []);
    } catch (err) {
      setAccessError(err.message || 'Could not revoke access.');
    } finally {
      setRevokingId(null);
    }
  }

  return (
    <ModalFrame label="Share client status link" onClose={onClose}>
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
                Anyone with the link can see the latest saved brief, including selected client quotes,
                team decisions, and open questions. Future saves update what they see.
              </p>

              <button type="button" className="br-btn br-btn-sm" aria-expanded={previewOpen}
                aria-controls="br-saved-share-preview"
                onClick={() => setPreviewOpen((open) => !open)}>
                {previewOpen ? 'Hide client preview' : 'Preview saved brief as client'}
              </button>
              {previewOpen && (
                <section id="br-saved-share-preview" className="br-share-preview" aria-label="Saved public preview">
                  {previewError ? (
                    <div role="alert">
                      <p>{previewError}</p>
                      <button type="button" className="br-btn br-btn-sm"
                        onClick={() => setPreviewAttempt((attempt) => attempt + 1)}>Retry preview</button>
                    </div>
                  ) : preview ? <SharedBriefView payload={preview} /> : <p role="status">Loading saved preview…</p>}
                </section>
              )}

              <div className="br-share-toggle">
                <button
                  type="button"
                  className={`br-btn ${localEnabled ? 'br-btn-danger' : 'br-btn-share'}`}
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
                  <QRCodeSVG value={shareUrl} size={148} bgColor="#ffffff" fgColor="#0b1b3a" level="M" />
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

              <div className="br-review-invite">
                <strong>Private project review</strong>
                <p className="br-muted-note">
                  Grant access below to a registered developer or client account, then send them this
                  link. Either role can answer questions in the project thread after signing in.
                </p>
                <input className="br-input" readOnly aria-label="Private client review link"
                  value={`${window.location.origin}/review/${encodeURIComponent(briefId)}`}
                  onFocus={(event) => event.target.select()} />
                <a className="br-btn br-btn-sm" href={`/review/${encodeURIComponent(briefId)}`}
                  target="_blank" rel="noreferrer">Open client review</a>
              </div>

              <div style={{ marginTop: '1rem' }}>
                <div className="br-card-header-row">
                  <strong style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <Users size={15} /> Shared project access
                  </strong>
                  <button
                    type="button"
                    className="br-btn br-btn-sm br-icon-btn"
                    onClick={loadAccess}
                    disabled={accessLoading}
                    aria-label="Refresh access list"
                    title="Refresh access list"
                  >
                    <RefreshCw size={13} />
                  </button>
                </div>
                <p className="br-muted-note" style={{ marginTop: '0.25rem' }}>
                  Signed-in people who opened the link are listed here. You can also grant access directly by email.
                </p>

                {accessLoading ? (
                  <div className="br-access-empty">Loading access list…</div>
                ) : access.length === 0 ? (
                  <div className="br-access-empty">No one else has opened this project yet.</div>
                ) : (
                  <div className="br-access-list">
                    {access.map((entry) => (
                      <div key={entry.userId} className="br-access-row">
                        <div className="br-access-identity">
                          <strong>{entry.name || 'Signed-in user'}</strong>
                          <span>
                            {entry.email || 'No email on record'}
                            {entry.grantedVia === 'direct' ? ' · granted directly' : ' · via share link'}
                          </span>
                        </div>
                        <span className={`br-badge ${roleBadgeClass(entry.role)}`}>{roleLabel(entry.role)}</span>
                        <button
                          type="button"
                          className="br-btn br-btn-sm br-btn-danger br-icon-btn"
                          onClick={() => revokeAccess(entry)}
                          disabled={revokingId === String(entry.userId)}
                          aria-label={`Revoke access for ${entry.name || entry.email}`}
                          title="Revoke access"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <form className="br-grant-form" onSubmit={grantAccess}>
                  <input
                    className="br-input"
                    type="email"
                    placeholder="developer@studio.com or client@example.com"
                    value={grantEmail}
                    onChange={(event) => setGrantEmail(event.target.value)}
                    aria-label="Grant access by email"
                    required
                  />
                  <button type="submit" className="br-btn br-btn-sm br-btn-primary" disabled={granting}>
                    <UserPlus size={14} /> {granting ? 'Granting…' : 'Grant access'}
                  </button>
                </form>

                {accessError && (
                  <div className="br-banner br-banner-error" role="alert" style={{ marginTop: '0.5rem' }}>
                    <span>{accessError}</span>
                  </div>
                )}
              </div>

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
    </ModalFrame>
  );
}
