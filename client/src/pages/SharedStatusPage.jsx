import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, RefreshCw, ShieldCheck } from 'lucide-react';
import SharedBriefView from '../components/SharedBriefView.jsx';
import { exportBriefAsPdf, exportBriefAsDocx } from '../utils/exportBrief.js';

export default function SharedStatusPage() {
  const { token } = useParams();
  const [payload, setPayload] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [exporting, setExporting] = useState(false);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/share/${encodeURIComponent(token)}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'This share link is invalid or has been revoked.');
      setPayload(data.share || null);
    } catch (err) {
      setError(err.message || 'Could not load this shared brief.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  async function handleExport(kind) {
    if (!payload || exporting) return;
    setExporting(true);
    try {
      if (kind === 'pdf') {
        await exportBriefAsPdf(payload, payload.userOverrides, payload.assumptionLedger, {
          version: payload.currentVersion,
          questions: payload.questions
        });
      } else {
        await exportBriefAsDocx(payload, payload.userOverrides, payload.assumptionLedger, {
          version: payload.currentVersion,
          questions: payload.questions
        });
      }
    } finally {
      setExporting(false);
    }
  }

  if (loading) {
    return (
      <div className="br-page br-page-airy">
        <div className="br-card" style={{ maxWidth: 560, margin: '40px auto', padding: 24, textAlign: 'center' }} role="status">
          <RefreshCw size={18} /> Loading shared status…
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="br-page br-page-airy">
        <div className="br-card" style={{ maxWidth: 560, margin: '40px auto', padding: 28 }}>
          <span className="br-mono-tag">LINK UNAVAILABLE</span>
          <h1 className="br-page-title" style={{ fontSize: '1.5rem' }}>
            <AlertTriangle size={20} /> Shared brief not available
          </h1>
          <p className="br-muted-note">{error}</p>
          <p className="br-muted-note">
            Ask the team to regenerate the share link, or contact them directly for the latest brief.
          </p>
          <div className="br-hero-ctas" style={{ marginTop: 12 }}>
            <button type="button" className="br-btn br-btn-primary" onClick={load}>
              <RefreshCw size={14} /> Try again
            </button>
            <Link to="/" className="br-btn">
              Go to BriefReady
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="br-page br-page-airy">
      <div className="br-shared-banner">
        <ShieldCheck size={15} />
        <span>Read-only client view. Evidence quotes come from the original request; team decisions are labelled.</span>
      </div>
      <SharedBriefView payload={payload} onExport={exporting ? undefined : handleExport} />
    </div>
  );
}
