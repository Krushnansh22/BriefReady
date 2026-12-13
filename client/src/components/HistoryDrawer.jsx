import React, { useMemo, useState } from 'react';
import {
  X,
  History,
  Search,
  RefreshCw,
  Trash2,
  ArrowRight,
  Plus,
  CloudUpload,
  CloudOff,
  AlertTriangle,
  Clock
} from 'lucide-react';
import { groupHistory, formatHistoryTime } from '../utils/historyGroups.js';
import {
  PROJECT_TYPES,
  PROJECT_TYPE_LABELS,
  PROJECT_STATUSES,
  PROJECT_STATUS_LABELS,
  deriveProjectSummary
} from '../../../shared/projectMeta.js';

function statusTone(status) {
  if (status === 'shared') return 'br-badge-user';
  if (status === 'archived') return 'br-badge-missing';
  if (status === 'in_review') return 'br-badge-unclear';
  return 'br-badge-mono';
}

/**
 * Compact workspace history: search and filters first, recency groups, and
 * owner-scoped rows. Long explanations stay out of the way so the list reads
 * like a project switcher.
 */
export default function HistoryDrawer({
  isOpen,
  onClose,
  briefs = [],
  loading = false,
  error = null,
  activeBriefId = null,
  openingId = null,
  onOpen,
  onDelete,
  onRefresh,
  onNew,
  autoHistory = true,
  onToggleAutoHistory,
  historyStatus = 'idle'
}) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return briefs.filter((brief) => {
      const meta = deriveProjectSummary(brief);
      if (typeFilter !== 'all' && meta.projectType !== typeFilter) return false;
      if (statusFilter !== 'all' && meta.projectStatus !== statusFilter) return false;
      if (!query) return true;
      return [brief.projectTitle, brief.rawPrompt, brief.projectTypeLabel, brief.versionTag]
        .join(' ')
        .toLowerCase()
        .includes(query);
    });
  }, [briefs, search, typeFilter, statusFilter]);

  const groups = useMemo(() => groupHistory(filtered), [filtered]);

  if (!isOpen) return null;

  const statusCopy = (() => {
    if (!autoHistory) return 'Autosave off — save manually to keep changes.';
    if (historyStatus === 'pending') return 'Saving…';
    if (historyStatus === 'saved') return 'Autosaved';
    if (historyStatus === 'error') return 'Autosave failed';
    if (historyStatus === 'offline') return 'Sign in to autosave';
    return 'Autosave on';
  })();

  return (
    <div
      className="br-modal-backdrop br-history-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Workspace history"
    >
      <aside className="br-modal br-history-drawer">
        <div className="br-card-header br-history-head">
          <div>
            <span className="br-mono-tag">YOUR WORKSPACE</span>
            <strong style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <History size={16} /> Projects
            </strong>
          </div>
          <div className="br-history-head-actions">
            <button
              type="button"
              className="br-btn br-btn-sm"
              onClick={onRefresh}
              disabled={loading}
              aria-label="Refresh projects"
            >
              <RefreshCw size={14} />
            </button>
            <button type="button" className="br-btn br-btn-sm" onClick={onClose} aria-label="Close history">
              <X size={14} />
            </button>
          </div>
        </div>

        <div className="br-card-body br-history-body">
          <div className="br-history-search">
            <Search size={15} />
            <input
              type="search"
              className="br-input"
              placeholder="Search projects…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              aria-label="Search projects"
            />
          </div>

          <div className="br-history-filters">
            <select
              className="br-input br-select"
              value={typeFilter}
              onChange={(event) => setTypeFilter(event.target.value)}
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
              onChange={(event) => setStatusFilter(event.target.value)}
              aria-label="Filter by status"
            >
              <option value="all">All statuses</option>
              {PROJECT_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {PROJECT_STATUS_LABELS[value]}
                </option>
              ))}
            </select>
          </div>

          <div className="br-history-toolbar">
            <button type="button" className="br-btn br-btn-primary br-btn-sm" onClick={onNew}>
              <Plus size={14} /> New project
            </button>
            <button
              type="button"
              className={`br-history-autosave ${autoHistory ? 'is-on' : ''}`}
              onClick={onToggleAutoHistory}
              aria-pressed={autoHistory}
            >
              {autoHistory ? <CloudUpload size={14} /> : <CloudOff size={14} />}
              <span>{statusCopy}</span>
            </button>
          </div>

          {error && (
            <div className="br-banner br-banner-red" role="alert">
              <AlertTriangle size={15} />
              <span>{error}</span>
            </div>
          )}

          {loading && briefs.length === 0 ? (
            <p className="br-muted-note">Loading your projects…</p>
          ) : groups.length === 0 ? (
            <div className="br-history-empty">
              <Clock size={22} />
              <strong>{search || typeFilter !== 'all' || statusFilter !== 'all' ? 'No matching projects' : 'No projects yet'}</strong>
              <p className="br-muted-note">
                {search || typeFilter !== 'all' || statusFilter !== 'all'
                  ? 'Try a different search or clear the filters.'
                  : 'Analyze a request to create your first project.'}
              </p>
            </div>
          ) : (
            <div className="br-history-groups">
              {groups.map((group) => (
                <section key={group.id} className="br-history-group">
                  <h3 className="br-history-group-label">{group.label}</h3>
                  <ul className="br-history-list">
                    {group.items.map((brief) => {
                      const isActive = brief._id === activeBriefId;
                      const isOpening = brief._id === openingId;
                      const meta = deriveProjectSummary(brief);
                      return (
                        <li key={brief._id}>
                          <article className={`br-history-item ${isActive ? 'is-active' : ''}`}>
                            <button
                              type="button"
                              className="br-history-open"
                              onClick={() => onOpen?.(brief)}
                              disabled={Boolean(openingId)}
                            >
                              <span className="br-history-title">{brief.projectTitle}</span>
                              <span className="br-history-meta">
                                <span className={`br-badge ${statusTone(meta.projectStatus)}`}>
                                  {meta.projectStatusLabel}
                                </span>
                                <span className="br-badge br-badge-mono">{meta.versionTag}</span>
                                <span className="br-badge br-badge-missing">
                                  {meta.openCount} open
                                </span>
                                <span className="br-history-time">{formatHistoryTime(brief.updatedAt)}</span>
                              </span>
                              <span className="br-history-continue">
                                {isOpening ? 'Opening…' : isActive ? 'Currently open' : 'Open'}
                                <ArrowRight size={13} />
                              </span>
                            </button>
                            <button
                              type="button"
                              className="br-btn br-btn-sm br-history-delete"
                              onClick={() => onDelete?.(brief)}
                              aria-label={`Delete ${brief.projectTitle}`}
                              title="Delete this project"
                            >
                              <Trash2 size={13} />
                            </button>
                          </article>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
