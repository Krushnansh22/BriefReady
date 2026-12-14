import ModalFrame from './ModalFrame.jsx';
import React, { useMemo, useState } from 'react';
import {
  X,
  History,
  RotateCcw,
  CheckCircle2,
  PlusCircle,
  ArrowUpRight,
  CircleDashed,
  Pin,
  PinOff,
  Pencil,
  Trash2,
  Plus,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { formatVersionTag } from '../../../shared/projectMeta.js';

function fmt(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function DiffRow({ icon: Icon, label, items, tone }) {
  if (!items || items.length === 0) return null;
  return (
    <div className={`br-version-diff-row ${tone}`}>
      <span className="br-version-diff-label">
        <Icon size={12} /> {label} ({items.length})
      </span>
      <ul>
        {items.slice(0, 5).map((item, index) => (
          <li key={`${label}-${item.id || index}`}>{item.text || item.label || item}</li>
        ))}
      </ul>
    </div>
  );
}

export default function VersionHistoryDrawer({
  isOpen,
  onClose,
  versions = [],
  currentVersion = 1,
  onCreate,
  onUpdateMeta,
  onDelete,
  onRestore,
  busy = false,
  error = null
}) {
  const [showAutosaves, setShowAutosaves] = useState(true);
  const [expanded, setExpanded] = useState(null);
  const [editing, setEditing] = useState(null);
  const [editLabel, setEditLabel] = useState('');
  const [editNote, setEditNote] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [createLabel, setCreateLabel] = useState('');
  const [createNote, setCreateNote] = useState('');

  const ordered = useMemo(
    () =>
      [...versions]
        .filter((version) => showAutosaves || !version.auto || Number(version.version) === Number(currentVersion))
        .sort((a, b) => (b.version || 0) - (a.version || 0)),
    [versions, showAutosaves, currentVersion]
  );

  if (!isOpen) return null;

  function startEditing(version) {
    setEditing(version.version);
    setEditLabel(version.label || '');
    setEditNote(version.note || '');
  }

  function submitEdit(event) {
    event.preventDefault();
    onUpdateMeta?.(editing, { label: editLabel.trim(), note: editNote.trim() });
    setEditing(null);
  }

  function submitCreate(event) {
    event.preventDefault();
    onCreate?.({ label: createLabel.trim(), note: createNote.trim() });
    setCreateLabel('');
    setCreateNote('');
    setCreateOpen(false);
  }

  return (
    <ModalFrame label="Version history" onClose={onClose}>
      <aside className="br-modal br-version-drawer">
        <div className="br-card-header">
          <div>
            <span className="br-mono-tag">REVISIONS</span>
            <strong style={{ display: 'block' }}>
              <History size={16} /> Version history
            </strong>
            <span className="br-muted-note">
              {formatVersionTag(currentVersion)} · {versions.length} revision{versions.length === 1 ? '' : 's'}
            </span>
          </div>
          <button type="button" className="br-btn br-btn-sm" onClick={onClose} aria-label="Close version history">
            <X size={14} />
          </button>
        </div>

        <div className="br-card-body br-version-body">
          <div className="br-version-toolbar">
            <button
              type="button"
              className="br-btn br-btn-sm br-btn-primary"
              onClick={() => setCreateOpen((open) => !open)}
            >
              <Plus size={14} /> Save current as version
            </button>
            <button
              type="button"
              className={`br-btn br-btn-sm ${showAutosaves ? 'br-btn-primary' : ''}`}
              onClick={() => setShowAutosaves((value) => !value)}
              aria-pressed={showAutosaves}
            >
              {showAutosaves ? 'Showing autosaves' : 'Named versions only'}
            </button>
          </div>

          {createOpen && (
            <form className="br-version-create" onSubmit={submitCreate}>
              <label className="br-field-label" htmlFor="version-label">
                Version label
              </label>
              <input
                id="version-label"
                className="br-input"
                value={createLabel}
                maxLength={80}
                placeholder="e.g. Client review"
                onChange={(event) => setCreateLabel(event.target.value)}
              />
              <label className="br-field-label" htmlFor="version-note">
                Note
              </label>
              <input
                id="version-note"
                className="br-input"
                value={createNote}
                maxLength={300}
                placeholder="What changed in this version?"
                onChange={(event) => setCreateNote(event.target.value)}
              />
              <button type="submit" className="br-btn br-btn-sm br-btn-primary" disabled={busy}>
                <Plus size={13} /> Create version
              </button>
            </form>
          )}

          {error && (
            <div className="br-banner br-banner-red" role="alert">
              <span>{error}</span>
            </div>
          )}

          {ordered.length === 0 ? (
            <p className="br-muted-note">
              No saved revisions yet. Save the brief to create v1, or save current as a named version.
            </p>
          ) : (
            <ol className="br-version-list">
              {ordered.map((version) => {
                const counts = version.counts || {};
                const diff = version.diffFromPrevious;
                const isCurrent = Number(version.version) === Number(currentVersion);
                const isExpanded = expanded === version.version;
                return (
                  <li key={version.version} className={`br-version-item ${isCurrent ? 'is-current' : ''}`}>
                    <div className="br-version-head">
                      <strong>{formatVersionTag(version.version, version.label)}</strong>
                      {isCurrent && <span className="br-badge br-badge-confirmed">Current</span>}
                      {version.auto && <span className="br-badge br-badge-mono">Autosaved</span>}
                      {version.pinned && (
                        <span className="br-badge br-badge-user">
                          <Pin size={11} /> Pinned
                        </span>
                      )}
                      <span className="br-muted-note">{fmt(version.createdAt)}</span>
                    </div>

                    {editing === version.version ? (
                      <form className="br-version-edit" onSubmit={submitEdit}>
                        <input
                          className="br-input"
                          value={editLabel}
                          maxLength={80}
                          placeholder="Version label"
                          aria-label="Version label"
                          onChange={(event) => setEditLabel(event.target.value)}
                        />
                        <input
                          className="br-input"
                          value={editNote}
                          maxLength={300}
                          placeholder="Version note"
                          aria-label="Version note"
                          onChange={(event) => setEditNote(event.target.value)}
                        />
                        <div className="br-version-actions">
                          <button type="submit" className="br-btn br-btn-sm br-btn-primary" disabled={busy}>
                            Save label
                          </button>
                          <button type="button" className="br-btn br-btn-sm" onClick={() => setEditing(null)}>
                            Cancel
                          </button>
                        </div>
                      </form>
                    ) : (
                      <>
                        {version.note && <p className="br-version-note">{version.note}</p>}
                        <div className="br-saved-counts">
                          <span className="br-badge br-badge-confirmed">{counts.confirmed ?? 0} confirmed</span>
                          <span className="br-badge br-badge-user">{counts.userConfirmed ?? 0} decided</span>
                          <span className="br-badge br-badge-missing">
                            {(counts.missing ?? 0) + (counts.unclear ?? 0)} open
                          </span>
                        </div>
                      </>
                    )}

                    {diff && (
                      <div className="br-version-diff">
                        <button
                          type="button"
                          className="br-version-diff-toggle"
                          onClick={() => setExpanded(isExpanded ? null : version.version)}
                          aria-expanded={isExpanded}
                        >
                          {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                          {diff.summary || 'Changes in this revision'}
                        </button>
                        {isExpanded && (
                          <>
                            <DiffRow icon={CheckCircle2} label="Resolved" items={diff.resolved} tone="is-resolved" />
                            <DiffRow icon={ArrowUpRight} label="Updated" items={diff.updated} tone="is-updated" />
                            <DiffRow icon={PlusCircle} label="Added" items={diff.added} tone="is-added" />
                            <DiffRow icon={CircleDashed} label="Still open" items={diff.stillOpen} tone="is-open" />
                          </>
                        )}
                      </div>
                    )}

                    <div className="br-version-actions">
                      {!isCurrent && (
                        <button
                          type="button"
                          className="br-btn br-btn-sm"
                          onClick={() => {
                            if (
                              window.confirm(
                                `Restore ${formatVersionTag(version.version, version.label)} as a new current revision?`
                              )
                            ) {
                              onRestore?.(version);
                            }
                          }}
                          disabled={!version.snapshot || busy}
                        >
                          <RotateCcw size={13} /> Restore
                        </button>
                      )}
                      <button
                        type="button"
                        className="br-btn br-btn-sm"
                        onClick={() => onUpdateMeta?.(version.version, { pinned: !version.pinned })}
                        disabled={busy}
                      >
                        {version.pinned ? <PinOff size={13} /> : <Pin size={13} />}
                        {version.pinned ? 'Unpin' : 'Pin'}
                      </button>
                      <button
                        type="button"
                        className="br-btn br-btn-sm"
                        onClick={() => startEditing(version)}
                        disabled={busy}
                      >
                        <Pencil size={13} /> Rename
                      </button>
                      <button
                        type="button"
                        className="br-btn br-btn-sm br-btn-danger"
                        onClick={() => {
                          if (
                            window.confirm(
                              `Delete ${formatVersionTag(version.version, version.label)}? This cannot be undone.`
                            )
                          ) {
                            onDelete?.(version.version);
                          }
                        }}
                        disabled={isCurrent || busy}
                        title={isCurrent ? 'The current revision cannot be deleted.' : 'Delete revision'}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </aside>
    </ModalFrame>
  );
}
