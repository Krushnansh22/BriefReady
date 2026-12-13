import React, { useEffect, useState } from 'react';
import { X, Settings, Save } from 'lucide-react';
import {
  PROJECT_TYPES,
  PROJECT_TYPE_LABELS,
  PROJECT_STATUSES,
  PROJECT_STATUS_LABELS
} from '../../../shared/projectMeta.js';

export default function ProjectSettingsModal({
  isOpen,
  project,
  saving = false,
  error = null,
  onClose,
  onSave
}) {
  const [title, setTitle] = useState('');
  const [type, setType] = useState('general');
  const [status, setStatus] = useState('draft');
  const [tags, setTags] = useState('');
  const [localError, setLocalError] = useState(null);

  useEffect(() => {
    if (!isOpen) return;
    setTitle(project?.projectTitle || '');
    setType(project?.projectType || 'general');
    setStatus(project?.projectStatus || 'draft');
    setTags((project?.tags || []).join(', '));
    setLocalError(null);
  }, [isOpen, project]);

  if (!isOpen) return null;

  function handleSubmit(event) {
    event.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setLocalError('Give this project a name.');
      return;
    }
    const cleanTags = tags
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean)
      .slice(0, 8);
    onSave?.({
      projectTitle: cleanTitle,
      projectType: type,
      projectStatus: status,
      tags: cleanTags,
      archived: status === 'archived'
    });
  }

  return (
    <div className="br-modal-backdrop" role="dialog" aria-modal="true" aria-label="Project settings">
      <div className="br-modal br-project-settings">
        <div className="br-card-header">
          <div>
            <span className="br-mono-tag">PROJECT</span>
            <strong style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Settings size={16} /> Project settings
            </strong>
          </div>
          <button type="button" className="br-btn br-btn-sm" onClick={onClose} aria-label="Close project settings">
            <X size={14} />
          </button>
        </div>

        <form className="br-card-body br-project-settings-form" onSubmit={handleSubmit}>
          <label className="br-field-label" htmlFor="project-name">
            Project name
          </label>
          <input
            id="project-name"
            className="br-input"
            value={title}
            maxLength={200}
            onChange={(event) => {
              setTitle(event.target.value);
              setLocalError(null);
            }}
            required
          />

          <div className="br-project-settings-grid">
            <div>
              <label className="br-field-label" htmlFor="project-type">
                Project type
              </label>
              <select
                id="project-type"
                className="br-input br-select"
                value={type}
                onChange={(event) => setType(event.target.value)}
              >
                {PROJECT_TYPES.map((value) => (
                  <option key={value} value={value}>
                    {PROJECT_TYPE_LABELS[value]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="br-field-label" htmlFor="project-status">
                Status
              </label>
              <select
                id="project-status"
                className="br-input br-select"
                value={status}
                onChange={(event) => setStatus(event.target.value)}
              >
                {PROJECT_STATUSES.map((value) => (
                  <option
                    key={value}
                    value={value}
                    disabled={value === 'shared' && status !== 'shared'}
                  >
                    {PROJECT_STATUS_LABELS[value]}
                    {value === 'shared' ? ' (via share link)' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="br-field-label" htmlFor="project-tags">
            Tags <span className="br-muted-note">(comma separated, up to 8)</span>
          </label>
          <input
            id="project-tags"
            className="br-input"
            value={tags}
            maxLength={260}
            placeholder="e.g. bakery, launch-q1, retainer"
            onChange={(event) => setTags(event.target.value)}
          />

          {(localError || error) && (
            <div className="br-banner br-banner-red" role="alert">
              <span>{localError || error}</span>
            </div>
          )}

          <div className="br-wizard-actions">
            <button type="button" className="br-btn br-btn-sm" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="br-btn br-btn-primary" disabled={saving}>
              <Save size={14} /> {saving ? 'Saving…' : 'Save project'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
