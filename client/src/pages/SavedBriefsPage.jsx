import ConfirmDialog from '../components/ConfirmDialog.jsx';
import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  History,
  Trash2,
  ArrowRight,
  LogIn,
  UserPlus,
  RefreshCw,
  CheckCircle2,
  Clock,
  Search,
  Settings,
  X
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { groupHistory, formatHistoryTime } from '../utils/historyGroups.js';
import ProjectSettingsModal from '../components/ProjectSettingsModal.jsx';
import ShareModal from '../components/ShareModal.jsx';
import {
  PROJECT_TYPES,
  PROJECT_TYPE_LABELS,
  PROJECT_STATUSES,
  PROJECT_STATUS_LABELS,
  deriveProjectSummary
} from '../../../shared/projectMeta.js';

const RESUME_KEY = 'briefready_resume_v1';

function summarize(brief) {
  const meta = deriveProjectSummary(brief);
  return {
    ...brief,
    publicId: meta.publicId,
    projectType: meta.projectType,
    projectTypeLabel: meta.projectTypeLabel,
    projectStatus: meta.projectStatus,
    projectStatusLabel: meta.projectStatusLabel,
    versionTag: meta.versionTag,
    tags: meta.tags,
    openCount: meta.openCount
  };
}

function statusTone(status) {
  if (status === 'shared') return 'br-badge-user';
  if (status === 'archived') return 'br-badge-missing';
  if (status === 'in_review') return 'br-badge-unclear';
  return 'br-badge-mono';
}

/**
 * Project library: search and filters first, then a compact resume card, then
 * grouped projects. Full briefs are fetched only when a project is opened, so
 * the list stays lightweight even with a long history.
 */
export default function SavedBriefsPage() {
  const { authToken, currentUser, authLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const justSaved = Boolean(location.state?.justSaved);
  const [projectToDelete, setProjectToDelete] = useState(null);
  const [deletingProjectId, setDeletingProjectId] = useState(null);
  const [briefs, setBriefs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [sort, setSort] = useState('recent');
  const [openingId, setOpeningId] = useState(null);
  const [settingsBrief, setSettingsBrief] = useState(null);
  const [shareBrief, setShareBrief] = useState(null);
  const [archivedProject, setArchivedProject] = useState(null);
  const [savingMeta, setSavingMeta] = useState(false);
  const [metaError, setMetaError] = useState(null);

  const fetchBriefs = useCallback(async () => {
    if (!authToken) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/briefs', {
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load your projects.');
      setBriefs((data.briefs || []).map(summarize));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    if (authToken) fetchBriefs();
    else setBriefs([]);
  }, [authToken, fetchBriefs]);

  async function handleDelete(brief) {
    if (!authToken || deletingProjectId) return;
    setDeletingProjectId(brief._id);
    setError(null);
    try {
      const res = await fetch(`/api/briefs/${brief._id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` }
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'Could not delete this project.');
      }
      setBriefs((prev) => prev.filter((item) => item._id !== brief._id));
      setProjectToDelete(null);
      try {
        const raw = localStorage.getItem(RESUME_KEY);
        if (raw && JSON.parse(raw)?.id === brief._id) localStorage.removeItem(RESUME_KEY);
      } catch {
        // Ignore storage errors.
      }
    } catch (err) {
      setError(err.message || 'Failed to delete project.');
    } finally {
      setDeletingProjectId(null);
    }
  }

  async function handleSaveMeta(patch, target = settingsBrief) {
    if (!authToken || !target || savingMeta) return;
    setSavingMeta(true);
    setMetaError(null);
    try {
      const res = await fetch(`/api/briefs/${target._id}/meta`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`
        },
        body: JSON.stringify(patch)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not update this project.');
      const record = data.brief || {};
      setBriefs((prev) =>
        prev.map((brief) =>
          brief._id === target._id
            ? summarize({
                ...brief,
                projectTitle: record.projectTitle || brief.projectTitle,
                projectType: record.projectType || brief.projectType,
                projectStatus: record.projectStatus || brief.projectStatus,
                archived: record.archived ?? brief.archived,
                tags: record.tags ?? brief.tags,
                targetDeadline: record.targetDeadline ?? brief.targetDeadline,
                budget: record.budget ?? brief.budget,
                definitionOfDone: record.definitionOfDone ?? brief.definitionOfDone,
                workspaceSettings: record.workspaceSettings ?? brief.workspaceSettings,
                updatedAt: record.updatedAt || brief.updatedAt
              })
            : brief
        )
      );
      if (record.archived && !target.archived) setArchivedProject(target);
      else if (archivedProject?._id === target._id) setArchivedProject(null);
      setSettingsBrief(null);
    } catch (err) {
      if (settingsBrief) setMetaError(err.message || 'Could not update this project.');
      else setError(err.message || 'Could not restore this project.');
    } finally {
      setSavingMeta(false);
    }
  }

  async function handleLoadIntoWorkspace(brief) {
    if (!authToken || openingId) return;
    if (currentUser?.role === 'client') {
      navigate(`/review/${encodeURIComponent(brief._id)}`);
      return;
    }
    if (!brief.isOwner && brief.canClientReview) {
      navigate(`/review/${encodeURIComponent(brief._id)}`);
      return;
    }
    if (!brief.isOwner && currentUser?.role === 'developer') {
      navigate(`/project/${encodeURIComponent(brief._id)}/developer`);
      return;
    }
    setOpeningId(brief._id);
    setError(null);
    try {
      const res = await fetch(`/api/briefs/${brief._id}`, {
        headers: { Authorization: `Bearer ${authToken}` }
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not open this project.');
      navigate(`/workspace?brief=${encodeURIComponent(brief._id)}`, {
        state: { loadedBrief: data.brief }
      });
    } catch (err) {
      setError(err.message || 'Could not open this project.');
    } finally {
      setOpeningId(null);
    }
  }

  function openDeveloperView(brief) {
    window.open(`/project/${encodeURIComponent(brief._id)}/developer`, '_blank', 'noopener,noreferrer');
  }

  function openClientView(brief) {
    window.open(`/project/${encodeURIComponent(brief._id)}/client`, '_blank', 'noopener,noreferrer');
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
      // The share modal can still load and create a link for an owned project.
    }
  }

  const filtersActive = Boolean(search.trim()) || typeFilter !== 'all' || statusFilter !== 'all';

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    let list = briefs.filter((brief) => {
      if (typeFilter !== 'all' && brief.projectType !== typeFilter) return false;
      if (statusFilter !== 'all' && brief.projectStatus !== statusFilter) return false;
      if (!query) return true;
      const haystack = [
        brief.projectTitle,
        brief.rawPrompt,
        (brief.domains || []).join(' '),
        (brief.tags || []).join(' '),
        brief.projectTypeLabel,
        brief.versionTag
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });

    if (sort === 'name') {
      list = [...list].sort((a, b) =>
        String(a.projectTitle || '').localeCompare(String(b.projectTitle || ''), undefined, {
          sensitivity: 'base'
        })
      );
    } else if (sort === 'version') {
      list = [...list].sort(
        (a, b) => (b.currentVersion || 1) - (a.currentVersion || 1)
      );
    } else {
      list = [...list].sort(
        (a, b) =>
          new Date(b.updatedAt || b.createdAt || 0).getTime() -
          new Date(a.updatedAt || a.createdAt || 0).getTime()
      );
    }
    return list;
  }, [briefs, search, typeFilter, statusFilter, sort]);

  const groups = useMemo(() => groupHistory(filtered), [filtered]);
  const mostRecent = !filtersActive && briefs[0] ? briefs[0] : null;

  if (authLoading) {
    return (
      <div className="br-page br-page-airy">
        <div className="br-card" style={{ maxWidth: 480, margin: '40px auto', textAlign: 'center', padding: 24 }}>
          <p>Checking session…</p>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <div className="br-page br-page-airy">
        <div className="br-card br-empty-auth-card">
          <span className="br-mono-tag">SIGN IN REQUIRED</span>
          <h1><History size={22} /> Your Projects</h1>
          <p className="br-muted-note">
            Sign in to browse every project you have worked on and continue where you left off.
          </p>
          <div className="br-hero-ctas">
            <Link to="/signin" state={{ from: '/briefs' }} className="br-btn br-btn-primary">
              <LogIn size={15} /> Sign In
            </Link>
            <Link to="/register" state={{ from: '/briefs' }} className="br-btn">
              <UserPlus size={15} /> Register
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="br-page br-page-airy">
      <section className="br-page-hero">
        <div className="br-card-header-row">
          <div>
            <span className="br-mono-tag">YOUR WORKSPACE</span>
            <h1 className="br-page-title">Projects</h1>
            <p className="br-page-lead">
              {currentUser?.role === 'client'
                ? 'Briefs shared with you for review — open one to answer questions or check status.'
                : 'Every brief you analyze, save, or autosave — resume any of them.'}
            </p>
          </div>
          <div className="br-hero-ctas">
            <button type="button" className="br-btn br-btn-sm" onClick={fetchBriefs} disabled={loading}>
              <RefreshCw size={14} /> Refresh
            </button>
            {currentUser?.role === 'client' ? (
              <Link to="/requests" className="br-btn br-btn-primary br-btn-sm">
                Post a project request <ArrowRight size={14} />
              </Link>
            ) : (
              <Link to="/workspace?new=1" className="br-btn br-btn-primary br-btn-sm">
                New project <ArrowRight size={14} />
              </Link>
            )}
          </div>
        </div>
      </section>

      <section className="br-section" style={{ paddingTop: 0 }}>
        <div className="br-filter-bar" role="search">
          <div className="br-history-search">
            <Search size={15} />
            <input
              type="search"
              className="br-input"
              placeholder="Search projects by name, type, or tag…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label="Search projects"
            />
          </div>
          <div className="br-filter-controls">
            <select
              className="br-input br-select"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              aria-label="Filter by project type"
            >
              <option value="all">All types</option>
              {PROJECT_TYPES.map((value) => (
                <option key={value} value={value}>
                  {PROJECT_TYPE_LABELS[value]}
                </option>
              ))}
            </select>
            <select
              className="br-input br-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by status"
            >
              <option value="all">All statuses</option>
              {PROJECT_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {PROJECT_STATUS_LABELS[value]}
                </option>
              ))}
            </select>
            <select
              className="br-input br-select"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              aria-label="Sort projects"
            >
              <option value="recent">Recently updated</option>
              <option value="name">Name A–Z</option>
              <option value="version">Latest version</option>
            </select>
            {filtersActive && (
              <button
                type="button"
                className="br-btn br-btn-sm"
                onClick={() => {
                  setSearch('');
                  setTypeFilter('all');
                  setStatusFilter('all');
                }}
              >
                <X size={13} /> Clear
              </button>
            )}
          </div>
          <span className="br-mono-tag br-filter-count">{filtered.length} SHOWN</span>
        </div>

        {mostRecent && (
          <div className="br-card br-history-resume-hero">
            <div>
              <span className="br-mono-tag">CONTINUE WHERE YOU LEFT OFF</span>
              <h2>{mostRecent.projectTitle}</h2>
              <p className="br-muted-note">
                {mostRecent.versionTag || `v${mostRecent.currentVersion || 1}`}
                {mostRecent.updatedAt ? ` · ${formatHistoryTime(mostRecent.updatedAt)}` : ''}
              </p>
            </div>
            <button
              type="button"
              className="br-btn br-btn-primary"
              onClick={() => handleLoadIntoWorkspace(mostRecent)}
              disabled={openingId === mostRecent._id}
            >
              {openingId === mostRecent._id ? 'Opening…' : 'Resume'} <ArrowRight size={14} />
            </button>
          </div>
        )}

        {archivedProject && (
          <div className="br-banner br-banner-green" role="status">
            <span>Archived {archivedProject.projectTitle}.</span>
            <button type="button" className="br-btn br-btn-sm" disabled={savingMeta}
              onClick={() => handleSaveMeta({ archived: false, projectStatus: archivedProject.projectStatus },
                { ...archivedProject, archived: true })}>Undo archive</button>
          </div>
        )}

        {justSaved && (
          <div className="br-banner br-banner-green" role="status" style={{ marginBottom: '1rem' }}>
            <CheckCircle2 size={16} />
            <span>Project saved to your account.</span>
          </div>
        )}

        {error && (
          <div className="br-banner br-banner-error" role="alert">
            <span>{error}</span>
          </div>
        )}

        {loading && briefs.length === 0 ? (
          <div className="br-card" style={{ padding: 24 }}>
            <p>Loading your projects…</p>
          </div>
        ) : groups.length === 0 ? (
          <div className="br-card br-history-empty" style={{ padding: 36 }}>
            <Clock size={24} />
            <h3>{filtersActive ? 'No matching projects' : 'No projects yet'}</h3>
            <p className="br-muted-note">
              {filtersActive
                ? 'Try a different search or clear the filters.'
                : 'Analyze a request to create your first project.'}
            </p>
            <Link
              to={currentUser?.role === 'client' ? '/requests' : '/workspace'}
              className="br-btn br-btn-primary"
              style={{ marginTop: 14 }}
            >
              {currentUser?.role === 'client' ? 'Post a project request' : 'Open Workspace'}{' '}
              <ArrowRight size={15} />
            </Link>
          </div>
        ) : (
          <div className="br-history-page-groups">
            {groups.map((group) => (
              <section key={group.id} className="br-history-group">
                <h2 className="br-history-group-label">{group.label}</h2>
                <div className="br-project-grid">
                  {group.items.map((brief) => (
                    <article key={brief._id} className="br-card br-project-card">
                      <div className="br-project-card-top">
                        <span className="br-mono-tag">{brief.projectTypeLabel}</span>
                        <span className="br-badge br-badge-mono">{brief.publicId}</span>
                        <span className={`br-badge ${statusTone(brief.projectStatus)}`}>
                          {brief.projectStatusLabel}
                        </span>
                      </div>
                      <h3>{brief.projectTitle}</h3>
                      <div className="br-project-card-meta">
                        <span className="br-badge br-badge-mono">
                          {brief.versionTag || `v${brief.currentVersion || 1}`}
                        </span>
                        <span className="br-badge br-badge-mono">
                          {brief.isOwner === false
                            ? `Shared · ${brief.accessRole === 'developer' ? 'Developer' : 'Client'}`
                            : `Owner · ${brief.ownerRole === 'client' ? 'Client' : 'Developer'}`}
                        </span>
                        {brief.openFeedback > 0 && (
                          <span className="br-badge br-badge-unclear">
                            {brief.openFeedback} feedback
                          </span>
                        )}
                        {brief.sharedCount > 0 && (
                          <span className="br-badge br-badge-mono">
                            {brief.sharedCount} with access
                          </span>
                        )}
                      </div>
                      <div className="br-project-card-meta">
                        <span className="br-badge br-badge-confirmed">
                          {brief.counts?.confirmed ?? 0} confirmed
                        </span>
                        <span className="br-badge br-badge-missing">
                          {brief.openCount ?? (brief.counts?.missing ?? 0) + (brief.counts?.unclear ?? 0)} open
                        </span>
                        {brief.targetDeadline && (
                          <span className="br-badge br-badge-mono">{brief.targetDeadline}</span>
                        )}
                        {brief.budget && <span className="br-badge br-badge-mono">{brief.budget}</span>}
                        <span className="br-muted-note">{formatHistoryTime(brief.updatedAt)}</span>
                      </div>
                      {brief.tags?.length > 0 && (
                        <div className="br-project-tags">
                          {brief.tags.map((tag) => (
                            <span key={tag} className="br-tag">
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="br-project-card-footer">
                        <button
                          type="button"
                          className="br-btn br-btn-primary br-btn-sm"
                          onClick={() => handleLoadIntoWorkspace(brief)}
                          disabled={Boolean(openingId)}
                        >
                          {openingId === brief._id
                            ? 'Opening…'
                            : currentUser?.role === 'client'
                              ? 'Open review'
                              : brief.isOwner === false && currentUser?.role === 'developer'
                                ? 'Open Developer View'
                                : 'Open Workspace'}{' '}
                          <ArrowRight size={14} />
                        </button>
                        {currentUser?.role !== 'client' && (
                          <button
                            type="button"
                            className="br-btn br-btn-sm"
                            onClick={() => openDeveloperView(brief)}
                          >
                            Developer View
                          </button>
                        )}
                        <button
                          type="button"
                          className="br-btn br-btn-sm"
                          onClick={() => openClientView(brief)}
                        >
                          Client View
                        </button>
                        <div className="br-saved-actions">
                          {brief.isOwner !== false && (
                            <>
                              <button
                                type="button"
                                className="br-btn br-btn-sm br-btn-share"
                                onClick={() => openShare(brief)}
                              >
                                Share
                              </button>
                              <button
                                type="button"
                                className="br-btn br-btn-sm br-icon-btn"
                                onClick={() => {
                                  setMetaError(null);
                                  setSettingsBrief(brief);
                                }}
                                aria-label={`Manage ${brief.projectTitle}`}
                                title="Project settings"
                              >
                                <Settings size={14} />
                              </button>
                              <button
                                type="button"
                                className="br-btn br-btn-sm br-btn-danger br-icon-btn"
                                onClick={() => {
                                  setError(null);
                                  setProjectToDelete(brief);
                                }}
                                aria-label={`Delete ${brief.projectTitle}`}
                              >
                                <Trash2 size={14} />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </section>

      {projectToDelete && (
        <ConfirmDialog title="Delete project?" confirmLabel="Delete project"
          onCancel={() => setProjectToDelete(null)}
          onConfirm={() => handleDelete(projectToDelete)}
          confirmationText={projectToDelete.projectTitle}
          busy={deletingProjectId === projectToDelete._id}
          error={error}>
          “{projectToDelete.projectTitle}” and its versions will be permanently deleted.
        </ConfirmDialog>
      )}

      <ProjectSettingsModal
        isOpen={Boolean(settingsBrief)}
        project={settingsBrief}
        saving={savingMeta}
        error={metaError}
        onClose={() => setSettingsBrief(null)}
        onSave={handleSaveMeta}
      />

      <ShareModal
        isOpen={Boolean(shareBrief)}
        onClose={() => setShareBrief(null)}
        briefId={shareBrief?._id}
        authToken={authToken}
        shareEnabled={Boolean(shareBrief?.shareEnabled)}
        shareToken={shareBrief?.shareToken || ''}
        shareUpdatedAt={shareBrief?.shareUpdatedAt || null}
      />
    </div>
  );
}
