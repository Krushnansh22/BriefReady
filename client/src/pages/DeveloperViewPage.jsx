import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BriefcaseBusiness,
  CheckCircle2,
  CircleDashed,
  HelpCircle,
  ListChecks,
  Lock,
  Settings,
  UserCheck,
  Eye
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import DeveloperFeedbackPanel from '../components/DeveloperFeedbackPanel.jsx';
import { buildExecutiveSummary, recomputeBriefState } from '../../../shared/briefState.js';
import { deriveProjectSummary } from '../../../shared/projectMeta.js';

const EMPTY = {
  overview: {},
  responsibilities: []
};

export default function DeveloperViewPage() {
  const { id } = useParams();
  const { authToken, currentUser } = useAuth();
  const navigate = useNavigate();
  const [record, setRecord] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showExecutiveSummary, setShowExecutiveSummary] = useState(false);

  useEffect(() => {
    if (!authToken || !id) return undefined;
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const res = await fetch(`/api/briefs/${id}`, {
          headers: { Authorization: `Bearer ${authToken}` }
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Could not open this project.');
        if (!cancelled) setRecord(data.brief || null);
      } catch (err) {
        if (!cancelled) setError(err.message || 'Could not open this project.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authToken, id]);

  const live = useMemo(() => {
    if (!record?.snapshot) {
      return { ...EMPTY, confirmedItems: [], userConfirmedItems: [], unclearItems: [], unresolvedMissing: [], resolvedMissing: [], deliverablesChecklist: { confirmed: [], provisional: [] }, questions: [], counts: {} };
    }
    return recomputeBriefState({
      result: record.snapshot,
      userOverrides: record.userOverrides || {},
      assumptionLedger: record.assumptionLedger || []
    });
  }, [record]);

  const summary = useMemo(() => deriveProjectSummary(record || {}), [record]);
  const workspaceSettings = record?.workspaceSettings || {};
  const allowSuggestions = record?.isOwner || workspaceSettings.allowDeveloperSuggestions !== false;
  const allowVoice = workspaceSettings.allowVoiceFeedback !== false;

  if (loading) {
    return (
      <div className="br-dev-page">
        <div className="br-card" role="status" style={{ padding: 24, textAlign: 'center' }}>
          Loading developer view…
        </div>
      </div>
    );
  }

  if (error || !record) {
    return (
      <div className="br-dev-page">
        <div className="br-card" role="alert" style={{ padding: 24 }}>
          <h1 style={{ marginTop: 0 }}>Developer view unavailable</h1>
          <p className="br-muted-note">{error || 'This project could not be found or is not shared with you.'}</p>
          <Link to="/briefs" className="br-btn br-btn-primary">
            <ArrowLeft size={14} /> Back to projects
          </Link>
        </div>
      </div>
    );
  }

  const result = record.snapshot || {};
  const overview = live.brief?.overview || {};
  const requirements = live.confirmedItems.filter(
    (item) => !item.isExclusion && item.category !== 'exclusion'
  );
  const exclusions = live.confirmedItems.filter(
    (item) => item.isExclusion || item.category === 'exclusion'
  );
  const considerations = Array.isArray(result.recommendedConsiderations)
    ? result.recommendedConsiderations
    : [];
  const suggestions = Array.isArray(result.suggestions) ? result.suggestions : [];
  const isClientAccount = currentUser?.role === 'client';
  const backTo = record.isOwner && !isClientAccount
    ? `/workspace?brief=${encodeURIComponent(record._id)}`
    : isClientAccount
      ? '/dashboard'
      : '/briefs';

  return (
    <div className="br-dev-page">
      <div className="br-card br-dev-head">
        <div className="br-card-header-row">
          <div>
            <span className="br-mono-tag">DEVELOPER VIEW</span>
            <h1 style={{ margin: '0.2rem 0 0.1rem' }}>{record.projectTitle || 'Project Brief'}</h1>
            <div className="br-project-card-meta">
              <span className="br-badge br-badge-mono">{summary.projectTypeLabel}</span>
              <span className="br-badge br-badge-mono">{summary.versionTag}</span>
              <span className="br-badge br-badge-confirmed">
                <CheckCircle2 size={12} /> {live.counts?.confirmed ?? 0} confirmed
              </span>
              <span className="br-badge br-badge-missing">
                <CircleDashed size={12} />{' '}
                {(live.counts?.missing ?? 0) + (live.counts?.unclear ?? 0)} open
              </span>
              <span className="br-badge br-badge-user">
                <UserCheck size={12} /> {live.counts?.userConfirmed ?? 0} decided
              </span>
            </div>
          </div>
          <div className="br-hero-ctas">
            <button
              type="button"
              className="br-btn br-btn-sm"
              aria-expanded={showExecutiveSummary}
              aria-controls="br-dev-executive-summary"
              onClick={() => setShowExecutiveSummary((visible) => !visible)}
            >
              {showExecutiveSummary ? 'Hide executive summary' : 'Show executive summary'}
            </button>
            <Link to={backTo} className="br-btn br-btn-sm">
              <ArrowLeft size={14} /> {record.isOwner && !isClientAccount ? 'Open workspace' : isClientAccount ? 'Back to dashboard' : 'Back to projects'}
            </Link>
            <Link
              to={`/project/${encodeURIComponent(record._id)}/client`}
              target="_blank"
              rel="noreferrer"
              className="br-btn br-btn-sm br-btn-share"
            >
              <Eye size={14} /> Client view
            </Link>
          </div>
        </div>
        <p className="br-muted-note" style={{ marginBottom: 0 }}>
          {isClientAccount
            ? 'Read-only developer view. You can review the scope and conversation, but only the project owner can edit or reply.'
            : record.isOwner
              ? 'Preview what a shared developer sees. Feedback you receive appears below.'
              : `Shared with you by the project owner as a ${record.accessRole || 'viewer'}.`}
        </p>
      </div>

      {showExecutiveSummary && (
        <section
          id="br-dev-executive-summary"
          className="br-card"
          style={{ marginBottom: '1rem' }}
          aria-label="Executive summary"
        >
          <div className="br-card-header">
            <strong>Executive summary</strong>
            <span className="br-badge br-badge-mono">
              {live.counts?.confirmed ?? 0} confirmed · {(live.counts?.missing ?? 0) + (live.counts?.unclear ?? 0)} open
            </span>
          </div>
          <div className="br-card-body">
            <p style={{ margin: 0, lineHeight: 1.55 }}>
              {buildExecutiveSummary({
                result,
                live,
                userOverrides: record.userOverrides || {},
                assumptionLedger: record.assumptionLedger || [],
                projectTitle: record.projectTitle || ''
              })}
            </p>
          </div>
        </section>
      )}

      <div className="br-dev-grid">
        <div>
          <section className="br-card br-dev-section">
            <h2><BriefcaseBusiness size={15} /> Project overview</h2>
            <div className="br-project-card-meta">
              <span className="br-badge br-badge-mono">
                {(result.context?.domains || ['general']).join(', ')}
              </span>
              <span className="br-badge br-badge-mono">
                {(result.context?.projectShape || 'unknown').replace(/_/g, ' ')}
              </span>
              <span className="br-badge br-badge-mono">
                {(result.context?.deliveryModel || 'unknown').replace(/_/g, ' ')}
              </span>
            </div>
            <ul className="br-dev-list" style={{ marginTop: '0.6rem' }}>
              <li>
                <strong>Target deadline:</strong> {overview.targetDeadline?.value || 'To be confirmed'}
              </li>
              <li>
                <strong>Budget:</strong> {overview.budget?.value || 'To be confirmed'}
              </li>
              <li>
                <strong>Definition of done:</strong>{' '}
                {overview.definitionOfDone?.value || 'To be confirmed'}
              </li>
              {(overview.responsibilities || []).length > 0 && (
                <li>
                  <strong>Responsibilities:</strong>{' '}
                  {overview.responsibilities.map((item) => item.value || item).join('; ')}
                </li>
              )}
            </ul>
          </section>

          <section className="br-card br-dev-section">
            <h2><CheckCircle2 size={15} /> Confirmed requirements</h2>
            {requirements.length === 0 ? (
              <p className="br-muted-note">No requirements are confirmed verbatim yet.</p>
            ) : (
              <ul className="br-dev-list">
                {requirements.map((item) => (
                  <li key={item.id}>
                    {item.description}
                    {item.evidence?.quote && (
                      <span className="br-dev-quote">“{item.evidence.quote}”</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="br-card br-dev-section">
            <h2><Lock size={15} /> Scope &amp; exclusions</h2>
            {exclusions.length === 0 ? (
              <p className="br-muted-note">No explicit exclusions were stated by the client.</p>
            ) : (
              <ul className="br-dev-list">
                {exclusions.map((item) => (
                  <li key={item.id}>
                    {item.description}
                    {item.evidence?.quote && (
                      <span className="br-dev-quote">“{item.evidence.quote}”</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="br-card br-dev-section">
            <h2><ListChecks size={15} /> Deliverables</h2>
            <ul className="br-dev-list">
              {(live.deliverablesChecklist?.confirmed || []).map((item) => (
                <li key={`c-${item.id}`}>[x] {item.text}</li>
              ))}
              {live.userConfirmedItems.map((item) => (
                <li key={`u-${item.id}`}>[x] {item.description} (team decision)</li>
              ))}
              {(live.deliverablesChecklist?.provisional || []).map((item) => (
                <li key={`p-${item.id}`}>[ ] {item.text}</li>
              ))}
              {live.unresolvedMissing.map((gap) => (
                <li key={`m-${gap.id}`}>[ ] Resolve: {gap.label} (to be confirmed)</li>
              ))}
              {(live.deliverablesChecklist?.confirmed || []).length === 0 &&
                live.userConfirmedItems.length === 0 &&
                (live.deliverablesChecklist?.provisional || []).length === 0 &&
                live.unresolvedMissing.length === 0 && (
                  <li className="br-muted-note">No deliverables captured yet.</li>
                )}
            </ul>
          </section>

          <section className="br-card br-dev-section">
            <h2><Settings size={15} /> Technical context</h2>
            {considerations.length === 0 && suggestions.length === 0 ? (
              <p className="br-muted-note">No additional technical considerations were flagged.</p>
            ) : (
              <ul className="br-dev-list">
                {considerations.map((item) => (
                  <li key={item.label}>
                    <strong>{item.label}:</strong> {item.whyItMatters || ''}
                  </li>
                ))}
                {suggestions.map((item) => (
                  <li key={item.title}>
                    <strong>{item.title || 'Suggested topic'}:</strong> {item.question || ''}{' '}
                    {item.whyItMatters ? `(${item.whyItMatters})` : ''}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="br-card br-dev-section">
            <h2><HelpCircle size={15} /> Open questions &amp; gaps</h2>
            {live.unclearItems.length === 0 && live.unresolvedMissing.length === 0 ? (
              <p className="br-muted-note">All essential items are resolved.</p>
            ) : (
              <ul className="br-dev-list">
                {live.unclearItems.map((item) => (
                  <li key={item.id}>
                    <strong>Unclear:</strong> {item.description} — {item.reasonText || ''}
                  </li>
                ))}
                {live.unresolvedMissing.map((gap) => (
                  <li key={gap.id}>
                    <strong>Missing:</strong> {gap.label} — {gap.whyItMatters || ''}
                  </li>
                ))}
              </ul>
            )}
            {(live.questions || []).length > 0 && (
              <ol className="br-dev-list" style={{ marginTop: '0.5rem' }}>
                {live.questions.map((question) => (
                  <li key={question.id}>
                    <strong>[{question.priorityBand}]</strong> {question.question}{' '}
                    <span className="br-muted-note">({question.whyItMatters})</span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>

        <div>
          <DeveloperFeedbackPanel
            briefId={record._id}
            authToken={authToken}
            isOwner={record.isOwner === true}
            allowSuggestions={allowSuggestions}
            allowQuestion
            allowNote={currentUser?.role !== 'client'}
            allowChangeRequest={currentUser?.role === 'client'}
            canReply
            replyLabel={currentUser?.role === 'client' ? 'Reply as client' : 'Reply as developer'}
            replyPlaceholder={
              currentUser?.role === 'client'
                ? 'Answer the developer or ask a follow-up question.'
                : 'Answer the client or ask a scope question.'
            }
            allowVoice={allowVoice}
            readOnly={isClientAccount}
            title={
              isClientAccount
                ? 'Project conversation'
                : 'Client questions and feedback'
            }
            tag="DEVELOPER VIEW"
          />
          {!record.isOwner && currentUser && (
            <p className="br-muted-note" style={{ marginTop: '0.75rem' }}>
              Signed in as {currentUser.name} ({currentUser.role || 'client'}).
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
