import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Briefcase,
  CheckCircle2,
  Clock,
  Hammer,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Users
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import {
  PROJECT_TYPES,
  PROJECT_TYPE_LABELS
} from '../../../shared/projectMeta.js';

const EMPTY_FORM = {
  projectTitle: '',
  summary: '',
  projectType: 'website',
  budget: '',
  timeline: ''
};

function formatWhen(value) {
  if (!value) return 'Recently posted';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Recently posted';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export default function ClientRequestsPage() {
  const navigate = useNavigate();
  const { currentUser, authToken } = useAuth();
  const isClient = currentUser?.role === 'client';
  const isDeveloper = currentUser?.role === 'developer';

  const [requests, setRequests] = useState([]);
  const [mine, setMine] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [startingId, setStartingId] = useState(null);

  async function loadRequests({ announceFailure = false } = {}) {
    setLoading(true);
    if (announceFailure) setError(null);
    try {
      const res = await fetch('/api/client-requests');
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not load project requests.');
      setRequests(Array.isArray(data.requests) ? data.requests : []);
      setError(null);
    } catch {
      // A failed first paint should not greet visitors with a red alert. Keep
      // the board calm and only surface the problem after an explicit refresh.
      if (announceFailure) {
        setError('Could not load project requests. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  }

  async function loadMine() {
    if (!authToken || !isClient) return;
    try {
      const res = await fetch('/api/client-requests/mine', {
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.requests)) setMine(data.requests);
    } catch {
      // The public board still works even if the private list fails.
    }
  }

  useEffect(() => {
    loadRequests();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    loadMine();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authToken, isClient]);

  function updateField(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    if (!isClient || submitting) return;
    setFormError(null);
    setNotice(null);
    if (form.projectTitle.trim().length < 3) {
      setFormError('Give your project a clear title (at least 3 characters).');
      return;
    }
    if (form.summary.trim().length < 10) {
      setFormError('Describe what you want built in at least 10 characters.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch('/api/client-requests', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({
          projectTitle: form.projectTitle.trim(),
          summary: form.summary.trim(),
          projectType: form.projectType,
          budget: form.budget.trim(),
          timeline: form.timeline.trim()
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not post your project request.');
      setForm(EMPTY_FORM);
      setNotice('Your project request is live for developers to browse.');
      await loadRequests();
      await loadMine();
    } catch (err) {
      setFormError(err.message || 'Could not post your project request.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStartWork(request) {
    if (!isDeveloper || !authToken || startingId) return;
    setActionError(null);
    setStartingId(request.id);
    try {
      const res = await fetch(`/api/client-requests/${encodeURIComponent(request.id)}/start`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not start this project request.');
      const updated = data.request;
      if (updated?.id) {
        setRequests((prev) =>
          prev.map((item) => (item.id === updated.id ? { ...item, ...updated } : item))
        );
      }
      navigate(`/workspace?new=1&request=${encodeURIComponent(request.id)}`);
    } catch (err) {
      setActionError(err.message || 'Could not start this project request.');
    } finally {
      setStartingId(null);
    }
  }

  async function handleDelete(request) {
    if (!isClient || !authToken) return;
    if (!window.confirm(`Remove “${request.projectTitle}” from the request board?`)) return;
    try {
      const res = await fetch(`/api/client-requests/${encodeURIComponent(request.id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` }
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Could not remove this request.');
      }
      setNotice('Project request removed.');
      await loadRequests();
      await loadMine();
    } catch (err) {
      setFormError(err.message || 'Could not remove this request.');
    }
  }

  return (
    <div className="br-page br-page-airy">
      <section className="br-page-hero">
        <div className="br-card-header-row">
          <div>
            <span className="br-mono-tag">CLIENT REQUEST BOARD</span>
            <h1 className="br-page-title">Projects clients want built</h1>
            <p className="br-page-lead">
              Clients post a short brief. Developers browse what is needed, then create the verified
              scope in their own workspace.
            </p>
          </div>
          <div className="br-hero-ctas">
            <button
              type="button"
              className="br-btn br-btn-sm"
              onClick={() => loadRequests({ announceFailure: true })}
              disabled={loading}
            >
              <RefreshCw size={14} /> Refresh
            </button>
            {isClient ? (
              <a href="#post-request" className="br-btn br-btn-primary br-btn-sm">
                <Plus size={14} /> Post a request
              </a>
            ) : (
              <Link to="/workspace?new=1" className="br-btn br-btn-primary br-btn-sm">
                Start a brief <ArrowRight size={14} />
              </Link>
            )}
          </div>
        </div>
      </section>

      {notice && (
        <div className="br-banner br-banner-green" role="status">
          <CheckCircle2 size={16} />
          <span>{notice}</span>
        </div>
      )}

      {actionError && (
        <div className="br-banner br-banner-error" role="alert">
          <span>{actionError}</span>
        </div>
      )}

      {isClient && (
        <section className="br-section" style={{ paddingBottom: 0 }} id="post-request">
          <div className="br-card">
            <div className="br-card-header">
              <div>
                <strong>Tell developers what you need</strong>
                <div style={{ fontSize: '0.82rem', color: 'var(--ink-secondary)' }}>
                  A short, honest brief is enough — the developer will turn it into a verified scope.
                </div>
              </div>
              <span className="br-badge br-badge-user">CLIENT</span>
            </div>
            <form className="br-card-body" onSubmit={handleSubmit}>
              <label className="br-field-label" htmlFor="request-title">Project title</label>
              <input
                id="request-title"
                className="br-input"
                type="text"
                maxLength={120}
                placeholder="e.g. Bakery website with online ordering"
                value={form.projectTitle}
                onChange={(e) => updateField('projectTitle', e.target.value)}
                required
              />

              <label className="br-field-label" htmlFor="request-summary" style={{ marginTop: '0.75rem' }}>
                What do you want built?
              </label>
              <textarea
                id="request-summary"
                className="br-textarea"
                maxLength={2000}
                placeholder="Describe the pages, features, must-haves, and anything that is out of scope."
                value={form.summary}
                onChange={(e) => updateField('summary', e.target.value)}
                required
              />

              <div className="br-quick-selects" style={{ marginTop: '0.75rem' }}>
                <div>
                  <label className="br-field-label" htmlFor="request-type">Project type</label>
                  <select
                    id="request-type"
                    className="br-input br-select"
                    value={form.projectType}
                    onChange={(e) => updateField('projectType', e.target.value)}
                  >
                    {PROJECT_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {PROJECT_TYPE_LABELS[type]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="br-field-label" htmlFor="request-budget">Budget (optional)</label>
                  <input
                    id="request-budget"
                    className="br-input"
                    type="text"
                    maxLength={120}
                    placeholder="e.g. ₹1,50,000 or flexible"
                    value={form.budget}
                    onChange={(e) => updateField('budget', e.target.value)}
                  />
                </div>
                <div>
                  <label className="br-field-label" htmlFor="request-timeline">Timeline (optional)</label>
                  <input
                    id="request-timeline"
                    className="br-input"
                    type="text"
                    maxLength={120}
                    placeholder="e.g. within 6 weeks"
                    value={form.timeline}
                    onChange={(e) => updateField('timeline', e.target.value)}
                  />
                </div>
              </div>

              {formError && (
                <div className="br-banner br-banner-error" role="alert" style={{ marginTop: '0.75rem' }}>
                  <span>{formError}</span>
                </div>
              )}

              <div className="br-card-footer" style={{ paddingLeft: 0, paddingRight: 0 }}>
                <span className="br-muted-note">
                  Developers see your title, brief, budget, and timeline — never your email.
                </span>
                <button type="submit" className="br-btn br-btn-primary" disabled={submitting}>
                  <Send size={15} /> {submitting ? 'Posting…' : 'Post request'}
                </button>
              </div>
            </form>
          </div>
        </section>
      )}

      {isClient && mine.length > 0 && (
        <section className="br-section" style={{ paddingBottom: 0 }}>
          <h2 className="br-history-group-label">Your requests</h2>
          <div className="br-item-list">
            {mine.map((request) => (
              <article key={request.id} className="br-req-card">
                <div className="br-req-top">
                  <span className="br-badge br-badge-mono">{request.status.replace('_', ' ')}</span>
                  <span className="br-badge br-badge-user">
                    <Users size={12} /> {request.activeDeveloperCount || 0} active
                  </span>
                  <span className="br-muted-note">{formatWhen(request.createdAt)}</span>
                </div>
                <h3 className="br-req-title">{request.projectTitle}</h3>
                <p className="br-req-desc">{request.summary}</p>
                <div className="br-filter-options" style={{ marginTop: 8 }}>
                  <button
                    type="button"
                    className="br-btn br-btn-sm br-btn-danger"
                    onClick={() => handleDelete(request)}
                  >
                    <Trash2 size={13} /> Remove
                  </button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="br-section">
        <div className="br-card-header-row" style={{ marginBottom: '0.75rem' }}>
          <div>
            <h2 className="br-history-group-label" style={{ margin: 0 }}>Open requests</h2>
            <p className="br-muted-note" style={{ margin: '0.2rem 0 0' }}>
              Public, read-only briefs posted by clients.
            </p>
          </div>
          <span className="br-mono-tag br-filter-count">{requests.length} OPEN</span>
        </div>

        {error && (
          <div className="br-banner br-banner-error" role="alert">
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="br-card" style={{ padding: 24 }}>
            <p>Loading project requests…</p>
          </div>
        ) : requests.length === 0 ? (
          <div className="br-card br-history-empty" style={{ padding: 36 }}>
            <Briefcase size={24} />
            <h3>No open requests yet</h3>
            <p className="br-muted-note">
              {isClient
                ? 'Post the first request so developers can find your project.'
                : 'When clients post what they need, their requests appear here.'}
            </p>
          </div>
        ) : (
          <div className="br-project-grid">
            {requests.map((request) => (
              <article key={request.id} className="br-card br-req-card">
                <div className="br-req-top">
                  <span className="br-badge br-badge-user">
                    {PROJECT_TYPE_LABELS[request.projectType] || 'General Project'}
                  </span>
                  <span className="br-muted-note">{formatWhen(request.createdAt)}</span>
                </div>
                <h3 className="br-req-title">{request.projectTitle}</h3>
                <p className="br-req-desc">{request.summary}</p>
                <div className="br-project-card-footer" style={{ marginTop: 10 }}>
                  {request.budget && (
                    <span className="br-badge br-badge-mono">Budget: {request.budget}</span>
                  )}
                  {request.timeline && (
                    <span className="br-badge br-badge-mono">
                      <Clock size={12} /> {request.timeline}
                    </span>
                  )}
                  <span className="br-badge br-badge-user">
                    <Users size={12} /> {request.activeDeveloperCount || 0}{' '}
                    {request.activeDeveloperCount === 1 ? 'developer' : 'developers'} active
                  </span>
                  <span className="br-muted-note">Posted by {request.clientName}</span>
                </div>
                {request.status !== 'closed' && (
                  <div className="br-filter-options" style={{ marginTop: 10 }}>
                    {isDeveloper ? (
                      <button
                        type="button"
                        className="br-btn br-btn-sm br-btn-save"
                        disabled={startingId === request.id}
                        onClick={() => handleStartWork(request)}
                      >
                        <Hammer size={13} />
                        {startingId === request.id ? 'Starting…' : 'Work on this'}
                      </button>
                    ) : isClient ? (
                      <span className="br-muted-note">
                        Only developer accounts can start a brief from this request.
                      </span>
                    ) : (
                      <Link
                        to="/signin"
                        className="br-btn br-btn-sm"
                        state={{ from: { pathname: '/requests' } }}
                      >
                        Developer? Sign in to work on this
                      </Link>
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
