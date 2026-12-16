import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Eye, ExternalLink, Code2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import SharedBriefView from '../components/SharedBriefView.jsx';

/**
 * Standalone, read-only client view. Developers open this in a separate window
 * to check exactly what a client sees without switching their own workspace
 * identity. Clients who land here get the same read-only status view.
 */
export default function ClientViewPage() {
  const { id } = useParams();
  const { authToken, currentUser } = useAuth();
  const [payload, setPayload] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!authToken || !id) return undefined;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    setPayload(null);

    async function load() {
      // Owners get the sanitized saved preview. Invited clients fall back to
      // their private review draft, which is the same read-only payload.
      const attempts = [
        `/api/briefs/${encodeURIComponent(id)}/share-preview`,
        `/api/briefs/${encodeURIComponent(id)}/client-review`
      ];
      let lastError = 'Could not open the client view.';
      for (const endpoint of attempts) {
        try {
          const res = await fetch(endpoint, {
            headers: { Authorization: `Bearer ${authToken}` },
            signal: controller.signal
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) {
            lastError = data.error || lastError;
            continue;
          }
          const view = data.share || data.draft;
          if (view) {
            if (!controller.signal.aborted) setPayload(view);
            return;
          }
        } catch (err) {
          if (controller.signal.aborted) return;
          lastError = err.message || lastError;
        }
      }
      if (!controller.signal.aborted) setError(lastError);
    }

    load().finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [authToken, id]);

  const isClient = currentUser?.role === 'client';

  return (
    <main className="br-page br-page-airy">
      <section className="br-page-hero">
        <div className="br-card-header-row">
          <div>
            <span className="br-mono-tag">CLIENT VIEW · READ-ONLY</span>
            <h1 className="br-page-title">
              <Eye size={22} /> Client status view
            </h1>
            <p className="br-page-lead">
              This is the sanitized view a client sees. It never exposes internal notes, owner
              identities, or API keys, and it cannot edit the brief.
            </p>
          </div>
          <div className="br-hero-ctas">
            {!isClient && (
              <Link
                to={`/project/${encodeURIComponent(id)}/developer`}
                target="_blank"
                rel="noreferrer"
                className="br-btn br-btn-sm"
              >
                <Code2 size={14} /> Developer view
              </Link>
            )}
            <Link to={isClient ? '/dashboard' : '/briefs'} className="br-btn br-btn-sm">
              <ArrowLeft size={14} /> Back
            </Link>
          </div>
        </div>
      </section>

      {loading && (
        <div className="br-card" style={{ padding: 24 }}>
          <p role="status">Loading client view…</p>
        </div>
      )}

      {error && (
        <div className="br-banner br-banner-error" role="alert">
          <span>{error}</span>
        </div>
      )}

      {payload && (
        <div className="br-client-view">
          <SharedBriefView payload={payload} />
          {isClient && (
            <p className="br-muted-note br-client-view-foot">
              Need to answer a developer or ask for a change? Use your{' '}
              <Link to={`/review/${encodeURIComponent(id)}`}>
                client workspace <ExternalLink size={11} />
              </Link>
              .
            </p>
          )}
        </div>
      )}
    </main>
  );
}
