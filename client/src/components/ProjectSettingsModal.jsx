import ModalFrame from './ModalFrame.jsx';
import React, { useEffect, useId, useState } from 'react';
import { X, Settings, Save } from 'lucide-react';
import {
  PROJECT_TYPES,
  PROJECT_TYPE_LABELS,
  PROJECT_STATUSES,
  PROJECT_STATUS_LABELS
} from '../../../shared/projectMeta.js';

const TABS = [
  { id: 'general', label: 'General' },
  { id: 'parameters', label: 'Project parameters' },
  { id: 'workspace', label: 'Workspace preferences' }
];

/**
 * Owner-only project settings. General details stay separate from the project
 * parameters that resolve brief gaps and from workspace preferences that control
 * what shared developers can do.
 */
export default function ProjectSettingsModal({
  isOpen,
  project,
  saving = false,
  error = null,
  onClose,
  onSave
}) {
  const tabId = useId();

  function moveTab(event) {
    const index = TABS.findIndex((item) => item.id === tab);
    const nextIndex = {
      ArrowRight: (index + 1) % TABS.length,
      ArrowLeft: (index + TABS.length - 1) % TABS.length,
      Home: 0,
      End: TABS.length - 1
    }[event.key];
    if (nextIndex === undefined) return;
    event.preventDefault();
    setTab(TABS[nextIndex].id);
    event.currentTarget.querySelectorAll('[role="tab"]')[nextIndex]?.focus();
  }

  const [tab, setTab] = useState('general');
  const [title, setTitle] = useState('');
  const [type, setType] = useState('general');
  const [status, setStatus] = useState('draft');
  const [tags, setTags] = useState('');
  const [deadline, setDeadline] = useState('');
  const [budget, setBudget] = useState('');
  const [definitionOfDone, setDefinitionOfDone] = useState('');
  const [allowDeveloperSuggestions, setAllowDeveloperSuggestions] = useState(true);
  const [allowVoiceFeedback, setAllowVoiceFeedback] = useState(true);
  const [defaultView, setDefaultView] = useState('workspace');
  const [localError, setLocalError] = useState(null);

  useEffect(() => {
    if (!isOpen) return;
    const overrides = project?.userOverrides || {};
    const workspace = project?.workspaceSettings || {};
    setTab('general');
    setTitle(project?.projectTitle || '');
    setType(project?.projectType || 'general');
    setStatus(project?.projectStatus || 'draft');
    setTags((project?.tags || []).join(', '));
    setDeadline(overrides.targetDeadline || project?.targetDeadline || '');
    setBudget(overrides.budget || project?.budget || '');
    setDefinitionOfDone(
      overrides.definitionOfDone || project?.definitionOfDone || project?.summary?.definitionOfDone || ''
    );
    setAllowDeveloperSuggestions(workspace.allowDeveloperSuggestions !== false);
    setAllowVoiceFeedback(workspace.allowVoiceFeedback !== false);
    setDefaultView(workspace.defaultView === 'developer' ? 'developer' : 'workspace');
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
      archived: status === 'archived',
      targetDeadline: deadline.trim() || 'To be confirmed',
      budget: budget.trim() || 'To be confirmed',
      definitionOfDone: definitionOfDone.trim() || 'To be confirmed',
      workspaceSettings: {
        allowDeveloperSuggestions,
        allowVoiceFeedback,
        defaultView
      }
    });
  }

  return (
    <ModalFrame label="Project settings" onClose={onClose}>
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
          <div className="br-settings-tabs" role="tablist" aria-label="Project settings sections" onKeyDown={moveTab}>
            {TABS.map((entry) => (
              <button
                key={entry.id}
                type="button"
                role="tab"
                id={`${tabId}-${entry.id}`}
                aria-controls={`${tabId}-panel`}
                aria-selected={tab === entry.id}
                tabIndex={tab === entry.id ? 0 : -1}
                className={`br-settings-tab ${tab === entry.id ? 'is-active' : ''}`}
                onClick={() => setTab(entry.id)}
              >
                {entry.label}
              </button>
            ))}
          </div>

          <div className="br-settings-panel" role="tabpanel" id={`${tabId}-panel`}
            aria-labelledby={`${tabId}-${tab}`}>
            {tab === 'general' && (
              <>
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
              </>
            )}

            {tab === 'parameters' && (
              <>
                <p className="br-muted-note" style={{ marginTop: 0 }}>
                  These values resolve the brief's essential gaps and are labelled as team decisions, not client quotes.
                </p>
                <label className="br-field-label" htmlFor="project-deadline">
                  Target deadline
                </label>
                <input
                  id="project-deadline"
                  className="br-input"
                  value={deadline}
                  maxLength={160}
                  placeholder="e.g. 15 March 2026"
                  onChange={(event) => setDeadline(event.target.value)}
                />
                <label className="br-field-label" htmlFor="project-budget">
                  Budget
                </label>
                <input
                  id="project-budget"
                  className="br-input"
                  value={budget}
                  maxLength={160}
                  placeholder="e.g. ₹1,50,000"
                  onChange={(event) => setBudget(event.target.value)}
                />
                <label className="br-field-label" htmlFor="project-dod">
                  Definition of done
                </label>
                <textarea
                  id="project-dod"
                  className="br-input br-textarea"
                  value={definitionOfDone}
                  maxLength={300}
                  placeholder="What must be true for this project to be accepted?"
                  onChange={(event) => setDefinitionOfDone(event.target.value)}
                />
              </>
            )}

            {tab === 'workspace' && (
              <>
                <p className="br-muted-note" style={{ marginTop: 0 }}>
                  Control what people you share this project with can do.
                </p>
                <label className="br-checkbox-row">
                  <input
                    type="checkbox"
                    checked={allowDeveloperSuggestions}
                    onChange={(event) => setAllowDeveloperSuggestions(event.target.checked)}
                  />
                  <span>Allow shared developers to submit change suggestions.</span>
                </label>
                <label className="br-checkbox-row">
                  <input
                    type="checkbox"
                    checked={allowVoiceFeedback}
                    onChange={(event) => setAllowVoiceFeedback(event.target.checked)}
                  />
                  <span>Allow voice-transcribed feedback from shared developers.</span>
                </label>
                <label className="br-field-label" htmlFor="project-default-view">
                  Default view when a shared developer opens this project
                </label>
                <select
                  id="project-default-view"
                  className="br-input br-select"
                  value={defaultView}
                  onChange={(event) => setDefaultView(event.target.value)}
                >
                  <option value="workspace">Workspace</option>
                  <option value="developer">Developer view</option>
                </select>
              </>
            )}

          </div>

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
    </ModalFrame>
  );
}
