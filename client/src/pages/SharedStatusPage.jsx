import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertTriangle, RefreshCw, ShieldCheck } from 'lucide-react';
import SharedBriefView from '../components/SharedBriefView.jsx';
import { exportBriefAsPdf, exportBriefAsDocx } from '../utils/exportBrief.js';
import { useAuth } from '../context/AuthContext.jsx';

export default function SharedStatusPage() {
  const { token } = useParams();
  const { authToken, currentUser } = useAuth();
  const [payload, setPayload] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [exporting, setExporting] = useState(false);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      // Signed-in viewers are recorded for the owner's access list; anonymous
      // visitors keep the same read-only public response.
      const res = await fetch(`/api/share/${encodeURIComponent(token)}`, {
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined
      });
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
  }, [token, authToken]);

  async function handleSubmitAnswers({ answers, respondentName }) {
    const res = await fetch(`/api/share/${encodeURIComponent(token)}/responses`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {})
      },
      body: JSON.stringify({ answers, respondentName })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Could not send your answers.');
    }
    if (data.share) setPayload(data.share);
    return data.share || null;
  }

  async function handleExport(kind) {
    if (!payload || exporting) return;
    setExporting(true);
    const meta = {
      version: payload.currentVersion,
      versions: payload.versions,
      projectTitle: payload.projectTitle,
      questions: payload.questions
    };
    try {
      if (kind === 'pdf') {
        await exportBriefAsPdf(payload, payload.userOverrides, payload.assumptionLedger, meta);
      } else {
        await exportBriefAsDocx(payload, payload.userOverrides, payload.assumptionLedger, meta);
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
        <span>Client view · Review confirmed requirements and answer open questions below.</span>
      </div>
      <SharedBriefView
        payload={payload}
        onExport={exporting ? undefined : handleExport}
        onSubmitAnswers={handleSubmitAnswers}
        viewerName={currentUser?.name || ''}
      />
    </div>
  );
}
