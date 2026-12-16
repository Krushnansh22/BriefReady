import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import {
  ArrowRight,
  Briefcase,
  CheckCheck,
  CheckCircle2,
  Clock,
  Code2,
  Eye,
  FolderKanban,
  HelpCircle,
  LayoutDashboard,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  Share2,
  Trash2,
  Users,
  X
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { deriveProjectSummary } from '../../../shared/projectMeta.js';
import { formatHistoryTime } from '../utils/historyGroups.js';
import ModalFrame from '../components/ModalFrame.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import ShareModal from '../components/ShareModal.jsx';

function summarize(brief) {
  const meta = deriveProjectSummary(brief);
  return { ...brief, ...meta };
}

function formatWhen(value) {
  if (!value) return 'Recently';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Recently';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

const EMPTY_PROJECT = { projectTitle: '', rawPrompt: '', projectType: 'general', targetDeadline: '', budget: '' };

/**
 * Client home. Clients can own projects, invite developers, review shared
 * briefs, and answer developer questions without gaining developer editing
 * privileges. Their workspace stays separate from the developer workspace.
 */
export default function ClientDashboardPage() {
  const { currentUser, authToken } = useAuth();
  const [briefs, setBriefs] = useState([]);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [threads, setThreads] = useState([]);
  const [threadsLoading, setThreadsLoading] = useState(false);
  const [threadError, setThreadError] = useState('');
  const [replyDrafts, setReplyDrafts] = useState({});
  const [replyBusy, setReplyBusy] = useState(null);
  const [statusBusy, setStatusBusy] = useState(null);
  const [showNewProject, setShowNewProject] = useState(false);
  const [newProject, setNewProject] = useState(EMPTY_PROJECT);
  const [newProjectBusy, setNewProjectBusy] = useState(false);
  const [newProjectError, setNewProjectError] = useState('');
  const [shareBrief, setShareBrief] = useState(null);
  const [projectToDelete, setProjectToDelete] = useState(null);
  const [deletingProjectId, setDeletingProjectId] = useState(null);
  const [projectDeleteError, setProjectDeleteError] = useState('');

  const load = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    setError(null);
    try {
      const [briefRes, requestRes] = await Promise.all([
        fetch('/api/briefs', { headers: { Authorization: `Bearer ${authToken}` } }),
        fetch('/api/client-requests/mine', { headers: { Authorization: `Bearer ${authToken}` } })
      ]);
      const briefData = await briefRes.json().catch(() => ({}));
      const requestData = await requestRes.json().catch(() => ({}));
      if (!briefRes.ok) throw new Error(briefData.error || 'Could not load your projects.');
      setBriefs((Array.isArray(briefData.briefs) ? briefData.briefs : []).map(summarize));
      setRequests(Array.isArray(requestData.requests) ? requestData.requests : []);
    } catch (err) {
      setError(err.message || 'Could not load your client dashboard.');
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    load();
  }, [load]);

  const loadThreads = useCallback(async () => {
    if (!authToken || briefs.length === 0) {
      setThreads([]);
      return;
    }
    setThreadsLoading(true);
    setThreadError('');
    try {
      const results = await Promise.all(
        briefs.map(async (brief) => {
          const res = await fetch(`/api/briefs/${encodeURIComponent(brief._id)}/feedback`, {
            headers: { Authorization: `Bearer ${authToken}` }
          });
          const data = await res.json().catch(() => ({}));
          if (!res.ok) return [];
          return (Array.isArray(data.feedback) ? data.feedback : [])
            .filter((entry) => entry.status !== 'resolved' && entry.authorRole !== 'client')
            .map((entry) => ({ ...entry, briefId: brief._id, briefTitle: brief.projectTitle }));
        })
      );
      setThreads(results.flat());
    } catch (err) {
      setThreadError(err.message || 'Could not load questions.');
    } finally {
      setThreadsLoading(false);
    }
  }, [authToken, briefs]);

  useEffect(() => {
    loadThreads();
  }, [loadThreads]);

  const owned = useMemo(() => briefs.filter((brief) => brief.isOwner !== false), [briefs]);
  const shared = useMemo(() => briefs.filter((brief) => brief.isOwner === false), [briefs]);
  const openQuestions = shared.reduce((total, brief) => total + Number(brief.counts?.questions || 0), 0);
  const openFeedback = shared.reduce((total, brief) => total + Number(brief.openFeedback || 0), 0);
  const activeRequests = requests.filter((request) => request.status !== 'closed');

  async function refreshAfterChange() {
    await load();
  }

  async function sendReply(event, entry) {
    event.preventDefault();
    const text = (replyDrafts[entry.id] || '').trim();
    if (!text || !authToken || replyBusy) return;
    setReplyBusy(entry.id);
    setThreadError('');
    try {
      const res = await fetch(
        `/api/briefs/${encodeURIComponent(entry.briefId)}/feedback/${encodeURIComponent(entry.id)}/replies`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`
          },
          body: JSON.stringify({ comment: text, source: 'text' })
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not send your answer.');
      setReplyDrafts((current) => ({ ...current, [entry.id]: '' }));
      await loadThreads();
    } catch (err) {
      setThreadError(err.message || 'Could not send your answer.');
    } finally {
      setReplyBusy(null);
    }
  }

  async function resolveThread(entry, status) {
    if (!authToken || statusBusy) return;
    setStatusBusy(`${entry.id}:${status}`);
    setThreadError('');
    try {
      const res = await fetch(
        `/api/briefs/${encodeURIComponent(entry.briefId)}/feedback/${encodeURIComponent(entry.id)}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`
          },
          body: JSON.stringify({ status })
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not update this question.');
      await loadThreads();
    } catch (err) {
      setThreadError(err.message || 'Could not update this question.');
    } finally {
      setStatusBusy(null);
    }
  }

  async function createProject(event) {
    event.preventDefault();
    if (!authToken || newProjectBusy) return;
    const title = newProject.projectTitle.trim();
    const requestText = newProject.rawPrompt.trim();
    if (title.length < 3) {
      setNewProjectError('Give your project a name of at least 3 characters.');
      return;
    }
    if (requestText.length < 10) {
      setNewProjectError('Describe what you need built in at least 10 characters.');
      return;
    }
    setNewProjectBusy(true);
    setNewProjectError('');
    try {
      const res = await fetch('/api/briefs', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify({
          projectTitle: title,
          rawPrompt: requestText,
          projectType: newProject.projectType,
          targetDeadline: newProject.targetDeadline.trim() || 'To be confirmed',
          budget: newProject.budget.trim() || 'To be confirmed'
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not create this project.');
      setNewProject(EMPTY_PROJECT);
      setShowNewProject(false);
      await refreshAfterChange();
    } catch (err) {
      setNewProjectError(err.message || 'Could not create this project.');
    } finally {
      setNewProjectBusy(false);
    }
  }

  async function deleteProject(brief) {
    if (!authToken || deletingProjectId) return;
    setDeletingProjectId(brief._id);
    setProjectDeleteError('');
    try {
      const res = await fetch(`/api/briefs/${encodeURIComponent(brief._id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not delete this project.');
      setBriefs((current) => current.filter((item) => item._id !== brief._id));
      setThreads((current) => current.filter((thread) => thread.briefId !== brief._id));
      setProjectToDelete(null);
    } catch (err) {
      setProjectDeleteError(err.message || 'Could not delete this project.');
    } finally {
      setDeletingProjectId(null);
    }
  }

  async function openShare(brief) {
    if (!authToken) return;
    setShareBrief(brief);
    try {
      const res = await fetch(`/api/briefs/${encodeURIComponent(brief._id)}`, {
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.brief) setShareBrief({ ...brief, ...data.brief });
    } catch {
      // The modal can still create a share link for an owned project.
    }
  }

  function openDeveloperView(brief) {
    window.open(`/project/${encodeURIComponent(brief._id)}/developer`, '_blank', 'noopener,noreferrer');
  }

  function openClientView(brief) {
    window.open(`/project/${encodeURIComponent(brief._id)}/client`, '_blank', 'noopener,noreferrer');
  }

  if (currentUser && currentUser.role !== 'client') {
    return <Navigate to="/workspace" replace />;
  }

  return (
    <main className="br-page br-page-airy">
      <section className="br-page-hero" data-tour="dashboard-overview">
        <div className="br-card-header-row">
          <div>
            <span className="br-mono-tag">CLIENT DASHBOARD</span>
            <h1 className="br-page-title">Welcome back, {currentUser?.name || 'Client'}</h1>
            <p className="br-page-lead">
              Create and own projects, invite developers, review shared briefs, and answer developer
              questions. Your workspace is read-only for scope, so answers never silently edit the brief.
            </p>
          </div>
          <div className="br-hero-ctas">
            <button type="button" className="br-btn br-btn-sm" onClick={load} disabled={loading}>
              <RefreshCw size={14} /> Refresh
            </button>
            <button
              type="button"
              className="br-btn br-btn-sm"
              data-tour="dashboard-create"
              onClick={() => {
                setNewProjectError('');
                setShowNewProject(true);
              }}
            >
              <Plus size={14} /> New project
            </button>
            <Link to="/requests" className="br-btn br-btn-primary br-btn-sm">
              <Briefcase size={14} /> Post a request
            </Link>
          </div>
        </div>
      </section>

      {error && (
        <div className="br-banner br-banner-error" role="alert">
          <span>{error}</span>
        </div>
      )}

      <div className="br-summary-strip">
        <div className="br-stat-box">
          <div className="br-stat-num">{owned.length}</div>
          <div className="br-stat-label">Projects you own</div>
        </div>
        <div className="br-stat-box" style={{ background: 'var(--status-user-bg)' }}>
          <div className="br-stat-num">{shared.length}</div>
          <div className="br-stat-label">Shared with you</div>
        </div>
        <div className="br-stat-box" data-tour="dashboard-activity" style={{ background: 'var(--status-missing-bg)' }}>
          <div className="br-stat-num">{threads.length + openQuestions + openFeedback}</div>
          <div className="br-stat-label">Open questions &amp; feedback</div>
        </div>
        <div className="br-stat-box" style={{ background: 'var(--status-confirmed-bg)' }}>
          <div className="br-stat-num">{activeRequests.length}</div>
          <div className="br-stat-label">Active requests</div>
        </div>
      </div>

      {threads.length > 0 && (
        <section className="br-section" data-tour="dashboard-questions">
          <div className="br-card-header-row" style={{ marginBottom: '0.75rem' }}>
            <div>
              <h2 className="br-history-group-label" style={{ margin: 0 }}>
                <HelpCircle size={16} /> Questions from developers
              </h2>
              <p className="br-muted-note" style={{ margin: '0.2rem 0 0' }}>
                Answer directly here. Your reply is recorded in the project thread; the project owner
                resolves it once scope is agreed.
              </p>
            </div>
          </div>
          {threadsLoading ? (
            <div className="br-card" style={{ padding: 24 }}>
              <p role="status">Loading questions…</p>
            </div>
          ) : (
            <div className="br-item-list">
              {threads.map((entry) => (
                <article key={`${entry.briefId}:${entry.id}`} className="br-card br-card-body">
                  <div className="br-project-card-top">
                    <span className="br-badge br-badge-user">{entry.kind === 'question' ? 'Question' : 'Feedback'}</span>
                    <span className="br-badge br-badge-mono">{entry.briefTitle}</span>
                    <span className="br-badge br-badge-unclear">{entry.status}</span>
                  </div>
                  <p style={{ margin: '0.5rem 0 0.25rem' }}>{entry.comment}</p>
                  <p className="br-muted-note" style={{ marginTop: 0 }}>
                    {entry.authorName || 'Developer'} · {new Date(entry.createdAt).toLocaleString()}
                  </p>
                  {(entry.replies || []).length > 0 && (
                    <div className="br-feedback-thread" style={{ marginBottom: '0.5rem' }}>
                      {entry.replies.map((reply) => (
                        <div key={reply.id} className="br-feedback-reply-item">
                          <div>
                            <strong>{reply.authorName}</strong>
                            <span className="br-muted-note"> · {reply.authorRole}</span>
                            <p>{reply.comment}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  <form onSubmit={(event) => sendReply(event, entry)}>
                    <textarea
                      className="br-input br-textarea"
                      rows={2}
                      maxLength={2000}
                      value={replyDrafts[entry.id] || ''}
                      placeholder="Answer the developer…"
                      onChange={(event) =>
                        setReplyDrafts((current) => ({ ...current, [entry.id]: event.target.value }))
                      }
                    />
                    <div className="br-feedback-actions">
                      <button
                        type="submit"
                        className="br-btn br-btn-sm br-btn-primary"
                        disabled={replyBusy === entry.id || !(replyDrafts[entry.id] || '').trim()}
                      >
                        <Send size={13} /> {replyBusy === entry.id ? 'Sending…' : 'Send answer'}
                      </button>
                      {briefs.find((brief) => brief._id === entry.briefId)?.isOwner !== false && (
                        <button
                          type="button"
                          className="br-btn br-btn-sm"
                          onClick={() => resolveThread(entry, 'resolved')}
                          disabled={Boolean(statusBusy)}
                        >
                          <CheckCheck size={13} /> Resolve
                        </button>
                      )}
                      <Link
                        to={`/review/${encodeURIComponent(entry.briefId)}`}
                        className="br-btn br-btn-sm"
                      >
                        Open workspace
                      </Link>
                    </div>
                  </form>
                </article>
              ))}
            </div>
          )}
          {threadError && (
            <div className="br-banner br-banner-error" role="alert" style={{ marginTop: '0.5rem' }}>
              <span>{threadError}</span>
            </div>
          )}
        </section>
      )}

      <section className="br-section" data-tour="dashboard-owned">
        <div className="br-card-header-row" style={{ marginBottom: '0.75rem' }}>
          <div>
            <h2 className="br-history-group-label" style={{ margin: 0 }}>
              <FolderKanban size={16} /> Projects you own
            </h2>
            <p className="br-muted-note" style={{ margin: '0.2rem 0 0' }}>
              Projects you created. Share them with developers, then open your client workspace or
              preview the developer view in a separate window.
            </p>
          </div>
        </div>

        {loading ? (
          <div className="br-card" style={{ padding: 24 }}>
            <p role="status">Loading your projects…</p>
          </div>
        ) : owned.length === 0 ? (
          <div className="br-card br-history-empty" style={{ padding: 36 }}>
            <FolderKanban size={24} />
            <h3>No projects you own yet</h3>
            <p className="br-muted-note">
              Create a project directly, or post a request and let a developer start the verified brief.
            </p>
            <button
              type="button"
              className="br-btn br-btn-primary"
              style={{ marginTop: 14 }}
              onClick={() => setShowNewProject(true)}
            >
              <Plus size={14} /> Create a project
            </button>
          </div>
        ) : (
          <div className="br-project-grid">
            {owned.map((brief) => (
              <article key={brief._id} className="br-card br-project-card">
                <div className="br-project-card-top">
                  <span className="br-mono-tag">{brief.projectTypeLabel || 'Project'}</span>
                  <span className="br-badge br-badge-mono">{brief.publicId}</span>
                  <span className="br-badge br-badge-user">Owner · Client</span>
                </div>
                <h3>{brief.projectTitle}</h3>
                <div className="br-project-card-meta">
                  <span className="br-badge br-badge-confirmed">
                    <CheckCircle2 size={12} /> {brief.counts?.confirmed ?? 0} confirmed
                  </span>
                  <span className="br-badge br-badge-unclear">
                    <MessageSquare size={12} /> {brief.openFeedback || 0} feedback
                  </span>
                  <span className="br-badge br-badge-mono">
                    <Users size={12} /> {brief.sharedCount || 0} with access
                  </span>
                  <span className="br-muted-note">{formatHistoryTime(brief.updatedAt)}</span>
                </div>
                <div className="br-project-card-footer">
                  <Link
                    to={`/review/${encodeURIComponent(brief._id)}`}
                    className="br-btn br-btn-primary br-btn-sm"
                  >
                    Open workspace <ArrowRight size={14} />
                  </Link>
                  <button type="button" className="br-btn br-btn-sm" onClick={() => openDeveloperView(brief)}>
                    <Code2 size={14} /> Developer view
                  </button>
                  <button type="button" className="br-btn br-btn-sm" onClick={() => openClientView(brief)}>
                    <Eye size={14} /> Client view
                  </button>
                  <button type="button" className="br-btn br-btn-sm br-btn-share" onClick={() => openShare(brief)}>
                    <Share2 size={14} /> Share
                  </button>
                  <button
                    type="button"
                    className="br-btn br-btn-sm br-btn-danger"
                    onClick={() => {
                      setProjectDeleteError('');
                      setProjectToDelete(brief);
                    }}
                    aria-label={`Delete ${brief.projectTitle}`}
                  >
                    <Trash2 size={14} /> Delete
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="br-section" data-tour="dashboard-shared">
        <div className="br-card-header-row" style={{ marginBottom: '0.75rem' }}>
          <div>
            <h2 className="br-history-group-label" style={{ margin: 0 }}>
              <Briefcase size={16} /> Shared reviews
            </h2>
            <p className="br-muted-note" style={{ margin: '0.2rem 0 0' }}>
              Briefs a developer prepared for you. Open one to answer questions, ask for clarity, or
              approve the latest version, then preview the developer view.
            </p>
          </div>
          <Link to="/briefs" className="br-btn br-btn-sm">
            View all <ArrowRight size={14} />
          </Link>
        </div>

        {loading ? (
          <div className="br-card" style={{ padding: 24 }}>
            <p role="status">Loading your reviews…</p>
          </div>
        ) : shared.length === 0 ? (
          <div className="br-card br-history-empty" style={{ padding: 36 }}>
            <Briefcase size={24} />
            <h3>No shared briefs yet</h3>
            <p className="br-muted-note">
              When a developer shares a prepared brief with your account, it will appear here for review.
            </p>
          </div>
        ) : (
          <div className="br-project-grid">
            {shared.map((brief) => (
              <article key={brief._id} className="br-card br-project-card">
                <div className="br-project-card-top">
                  <span className="br-mono-tag">{brief.projectTypeLabel || 'Project'}</span>
                  <span className="br-badge br-badge-mono">{brief.publicId}</span>
                  <span className="br-badge br-badge-user">{brief.projectStatusLabel || 'Shared'}</span>
                </div>
                <h3>{brief.projectTitle}</h3>
                <div className="br-project-card-meta">
                  <span className="br-badge br-badge-confirmed">
                    <CheckCircle2 size={12} /> {brief.counts?.confirmed ?? 0} confirmed
                  </span>
                  <span className="br-badge br-badge-unclear">
                    <HelpCircle size={12} /> {brief.counts?.questions ?? 0} questions
                  </span>
                  <span className="br-badge br-badge-mono">
                    <MessageSquare size={12} /> {brief.openFeedback || 0} feedback
                  </span>
                  <span className="br-muted-note">{formatHistoryTime(brief.updatedAt)}</span>
                </div>
                <div className="br-project-card-footer">
                  <Link
                    to={`/review/${encodeURIComponent(brief._id)}`}
                    className="br-btn br-btn-primary br-btn-sm"
                  >
                    Open review <ArrowRight size={14} />
                  </Link>
                  <button type="button" className="br-btn br-btn-sm" onClick={() => openDeveloperView(brief)}>
                    <Code2 size={14} /> Developer view
                  </button>
                  <button type="button" className="br-btn br-btn-sm" onClick={() => openClientView(brief)}>
                    <Eye size={14} /> Client view
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="br-section" data-tour="dashboard-requests">
        <div className="br-card-header-row" style={{ marginBottom: '0.75rem' }}>
          <div>
            <h2 className="br-history-group-label" style={{ margin: 0 }}>
              <Briefcase size={16} /> Your project requests
            </h2>
            <p className="br-muted-note" style={{ margin: '0.2rem 0 0' }}>
              Requests you posted for developers to browse. Developers start the verified brief; you
              never create the analysed brief yourself.
            </p>
          </div>
          <Link to="/requests" className="br-btn br-btn-sm">
            Request board <ArrowRight size={14} />
          </Link>
        </div>

        {requests.length === 0 ? (
          <div className="br-card br-history-empty" style={{ padding: 36 }}>
            <LayoutDashboard size={24} />
            <h3>No project requests yet</h3>
            <p className="br-muted-note">Post a short brief so developers know what you need built.</p>
            <Link to="/requests" className="br-btn br-btn-primary" style={{ marginTop: 14 }}>
              <Plus size={14} /> Post a request
            </Link>
          </div>
        ) : (
          <div className="br-item-list">
            {requests.map((request) => (
              <article key={request.id} className="br-req-card">
                <div className="br-req-top">
                  <span className="br-badge br-badge-mono">
                    {(request.status || 'open').replace('_', ' ')}
                  </span>
                  <span className="br-badge br-badge-user">
                    <Users size={12} /> {request.activeDeveloperCount || 0} active
                  </span>
                  <span className="br-muted-note">
                    <Clock size={12} /> {formatWhen(request.createdAt)}
                  </span>
                </div>
                <h3 className="br-req-title">{request.projectTitle}</h3>
                <p className="br-req-desc">{request.summary}</p>
              </article>
            ))}
          </div>
        )}
      </section>

      {showNewProject && (
        <ModalFrame label="Create a client project" onClose={() => setShowNewProject(false)}>
          <div className="br-modal">
            <div className="br-card-header">
              <div>
                <span className="br-mono-tag">CLIENT-OWNED PROJECT</span>
                <strong style={{ display: 'block' }}>Create a project</strong>
              </div>
              <button type="button" className="br-btn br-btn-sm" onClick={() => setShowNewProject(false)} aria-label="Close">
                <X size={14} />
              </button>
            </div>
            <form className="br-card-body" onSubmit={createProject}>
              <p className="br-muted-note" style={{ marginTop: 0 }}>
                You become the owner and can share this project with developers. A client-owned project
                keeps the client workspace read-only for confirmed scope.
              </p>
              <label className="br-field-label" htmlFor="client-project-title">Project name</label>
              <input
                id="client-project-title"
                className="br-input"
                value={newProject.projectTitle}
                maxLength={200}
                onChange={(event) => setNewProject((current) => ({ ...current, projectTitle: event.target.value }))}
                required
              />
              <label className="br-field-label" htmlFor="client-project-type">Project type</label>
              <select
                id="client-project-type"
                className="br-input br-select"
                value={newProject.projectType}
                onChange={(event) => setNewProject((current) => ({ ...current, projectType: event.target.value }))}
              >
                <option value="general">General project</option>
                <option value="website">Website</option>
                <option value="mobile_app">Mobile app</option>
                <option value="ui_ux_design">UI/UX design</option>
                <option value="api_backend">API / backend</option>
                <option value="ai_ml">AI / ML</option>
              </select>
              <label className="br-field-label" htmlFor="client-project-request">What do you need built?</label>
              <textarea
                id="client-project-request"
                className="br-input br-textarea"
                rows={5}
                maxLength={25000}
                value={newProject.rawPrompt}
                onChange={(event) => setNewProject((current) => ({ ...current, rawPrompt: event.target.value }))}
                required
              />
              <div className="br-project-settings-grid">
                <div>
                  <label className="br-field-label" htmlFor="client-project-deadline">Target deadline</label>
                  <input
                    id="client-project-deadline"
                    className="br-input"
                    value={newProject.targetDeadline}
                    maxLength={160}
                    placeholder="e.g. 15 March 2026"
                    onChange={(event) => setNewProject((current) => ({ ...current, targetDeadline: event.target.value }))}
                  />
                </div>
                <div>
                  <label className="br-field-label" htmlFor="client-project-budget">Budget</label>
                  <input
                    id="client-project-budget"
                    className="br-input"
                    value={newProject.budget}
                    maxLength={160}
                    placeholder="e.g. ₹1,50,000"
                    onChange={(event) => setNewProject((current) => ({ ...current, budget: event.target.value }))}
                  />
                </div>
              </div>
              {newProjectError && (
                <div className="br-banner br-banner-red" role="alert">
                  <span>{newProjectError}</span>
                </div>
              )}
              <div className="br-wizard-actions">
                <button type="button" className="br-btn br-btn-sm" onClick={() => setShowNewProject(false)}>
                  Cancel
                </button>
                <button type="submit" className="br-btn br-btn-primary" disabled={newProjectBusy}>
                  <Plus size={14} /> {newProjectBusy ? 'Creating…' : 'Create project'}
                </button>
              </div>
            </form>
          </div>
        </ModalFrame>
      )}

      {projectToDelete && (
        <ConfirmDialog
          title="Delete project?"
          confirmLabel="Delete project"
          onCancel={() => {
            setProjectDeleteError('');
            setProjectToDelete(null);
          }}
          onConfirm={() => deleteProject(projectToDelete)}
          confirmationText={projectToDelete.projectTitle}
          busy={deletingProjectId === projectToDelete._id}
          error={projectDeleteError}
        >
          “{projectToDelete.projectTitle}” and its versions will be permanently deleted.
        </ConfirmDialog>
      )}

      <ShareModal
        isOpen={Boolean(shareBrief)}
        onClose={() => setShareBrief(null)}
        briefId={shareBrief?._id}
        authToken={authToken}
        shareEnabled={Boolean(shareBrief?.shareEnabled)}
        shareToken={shareBrief?.shareToken || ''}
        shareUpdatedAt={shareBrief?.shareUpdatedAt || null}
        onShareChange={(next) =>
          setShareBrief((current) => (current ? { ...current, ...next } : current))
        }
        onAccessChange={(next) => {
          setBriefs((current) =>
            current.map((brief) =>
              brief._id === shareBrief?._id
                ? { ...brief, sharedCount: next.length, sharedWith: next }
                : brief
            )
          );
        }}
      />
    </main>
  );
}
