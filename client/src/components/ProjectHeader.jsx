import React, { useState } from 'react';
import {
  Edit3,
  MessageSquareMore,
  Share2,
  Save,
  MoreHorizontal,
  RefreshCw,
  History,
  FileDown,
  Settings,
  Plus,
  CheckCircle2,
  CircleDashed,
  UserCheck,
  Clock,
  Code2,
  Eye
} from 'lucide-react';

function statusTone(status = 'draft') {
  if (status === 'shared') return 'br-badge-user';
  if (status === 'archived') return 'br-badge-missing';
  if (status === 'in_review') return 'br-badge-unclear';
  return 'br-badge-mono';
}

function formatUpdated(value) {
  if (!value) return 'Not saved yet';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Recently updated';
  return `Updated ${date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
}

/**
 * One stable project header for every workspace, no matter how many fields the
 * brief contains. Primary actions stay visible; secondary actions live in a
 * single overflow menu to keep the screen calm and consistent.
 */
export default function ProjectHeader({
  projectTitle = 'Untitled Project Brief',
  projectId = '',
  projectTypeLabel = 'General Project',
  versionTag = 'v1',
  projectStatusLabel = 'Draft',
  projectStatus = 'draft',
  updatedAt = null,
  counts = {},
  savingBrief = false,
  saveLabel = 'Save version',
  questionCount = 0,
  autosaveLabel,
  finalizing = false,
  isOwner = true,
  accessRole = 'owner',
  lockProjectFields = false,
  onOpenQuestions,
  onShare,
  onSave,
  onOpenVersions,
  onOpenHistory,
  onFollowUp,
  onExport,
  onOpenSettings,
  onOpenDeveloperView,
  onOpenClientView,
  onNewRequest
}) {
  const [menuOpen, setMenuOpen] = useState(false);

  function run(action) {
    setMenuOpen(false);
    action?.();
  }

  return (
    <header className="br-project-header" data-tour="workspace-summary">
      <div className="br-project-head-main">
        <div className="br-project-crumb">
          <span className="br-mono-tag">{projectTypeLabel}</span>
          <span className={`br-badge ${statusTone(projectStatus)}`}>{projectStatusLabel}</span>
          <span className="br-badge br-badge-mono">{versionTag}</span>
          {projectId && <span className="br-badge br-badge-mono">{projectId}</span>}
          {!isOwner && (
            <span className="br-badge br-badge-user">
              Shared · {accessRole === 'developer' ? 'Developer' : 'Client'}
            </span>
          )}
        </div>
        <div className="br-project-title-row">
          <h1 className="br-project-title">{projectTitle}</h1>
          {isOwner && !lockProjectFields && (
            <button
              type="button"
              className="br-btn br-btn-sm br-icon-btn"
              onClick={onOpenSettings}
              aria-label="Rename or edit project details"
              title="Edit project details"
            >
              <Edit3 size={13} />
            </button>
          )}
        </div>
        <div className="br-project-meta">
          <span>
            <Clock size={13} /> {isOwner && autosaveLabel ? autosaveLabel : formatUpdated(updatedAt)}
          </span>
          <span>
            <CheckCircle2 size={13} /> {counts.confirmed ?? 0} confirmed
          </span>
          <span>
            <CircleDashed size={13} /> {(counts.missing ?? 0) + (counts.unclear ?? 0)} open
          </span>
          <span>
            <UserCheck size={13} /> {counts.userConfirmed ?? 0} decided
          </span>
        </div>
      </div>

      <div className="br-project-head-actions" data-tour="workspace-actions">
        {isOwner && !finalizing && questionCount > 0 && (
          <button type="button" className="br-btn br-btn-sm br-btn-primary" onClick={onOpenQuestions}>
            <MessageSquareMore size={14} /> Review questions ({questionCount})
          </button>
        )}
        {isOwner && (
          <button type="button" className={`br-btn br-btn-sm ${finalizing ? 'br-btn-primary' : 'br-btn-share'}`} onClick={onShare}>
            <Share2 size={14} /> Share brief
          </button>
        )}
        {isOwner && (
          <button
            type="button"
            className="br-btn br-btn-sm br-btn-save"
            onClick={onSave}
            disabled={savingBrief}
          >
            <Save size={14} /> {savingBrief ? 'Saving…' : saveLabel}
          </button>
        )}
        <div className="br-action-menu-wrap">
          <button
            type="button"
            className="br-btn br-btn-sm br-icon-btn"
            onClick={() => setMenuOpen((open) => !open)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label="More project actions"
            title="More actions"
          >
            <MoreHorizontal size={16} />
          </button>
          {menuOpen && (
            <>
              <button
                type="button"
                className="br-menu-scrim"
                aria-label="Close project actions"
                onClick={() => setMenuOpen(false)}
              />
              <div className="br-action-menu" role="menu">
                <button type="button" role="menuitem" onClick={() => run(onOpenDeveloperView)}>
                  <Code2 size={14} /> Open developer view
                </button>
                <button type="button" role="menuitem" onClick={() => run(onOpenClientView)}>
                  <Eye size={14} /> Open client view in new window
                </button>
                {isOwner && (
                  <button type="button" role="menuitem" onClick={() => run(onFollowUp)}>
                    <RefreshCw size={14} /> Follow-up re-check
                  </button>
                )}
                {isOwner && (
                  <button type="button" role="menuitem" onClick={() => run(onOpenVersions)}>
                    <History size={14} /> Named versions and history
                  </button>
                )}
                <button type="button" role="menuitem" onClick={() => run(onOpenHistory)}>
                  <History size={14} /> All projects
                </button>
                <button type="button" role="menuitem" onClick={() => run(() => onExport?.('pdf'))}>
                  <FileDown size={14} /> Export PDF
                </button>
                <button type="button" role="menuitem" onClick={() => run(() => onExport?.('docx'))}>
                  <FileDown size={14} /> Export DOCX
                </button>
                <button type="button" role="menuitem" onClick={() => run(() => onExport?.('md'))}>
                  <FileDown size={14} /> Export Markdown
                </button>
                {isOwner && (
                  <button type="button" role="menuitem" onClick={() => run(onOpenSettings)}>
                    <Settings size={14} /> Project settings
                  </button>
                )}
                <button type="button" role="menuitem" onClick={() => run(onNewRequest)}>
                  <Plus size={14} /> New request
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
