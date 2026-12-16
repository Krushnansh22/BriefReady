import React, { useState } from 'react';
import { buildExecutiveSummary } from '../../../shared/briefState.js';
import {
  CheckCircle2,
  UserCheck,
  CircleDashed,
  HelpCircle,
  Quote,
  ArrowRight,
  History,
  Send
} from 'lucide-react';

function fmtDate(value) {
  if (!value) return 'Not shared yet';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString();
}

function DiffCard({ label, items, tone }) {
  if (!items || items.length === 0) return null;
  return (
    <div className={`br-diff-card ${tone}`}>
      <div className="br-diff-head">
        <strong>{label}</strong>
        <span className="br-badge br-badge-mono">{items.length}</span>
      </div>
      <ul>
        {items.slice(0, 8).map((item, index) => (
          <li key={`${label}-${item.id || index}`}>{item.text || item.label || item}</li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Read-only client-facing status view. Shared by the public /share/:token page
 * and the builder's in-workspace Client View preview. When `onSubmitAnswers`
 * is provided, open questions become answerable by the client.
 */
export default function SharedBriefView({ payload, onQuoteClick, onExport, onSubmitAnswers, viewerName = '' }) {
  const [answers, setAnswers] = useState({});
  const [respondentName, setRespondentName] = useState(viewerName || '');
  const [submitState, setSubmitState] = useState('idle');
  const [submitError, setSubmitError] = useState(null);
  const [showExecutiveSummary, setShowExecutiveSummary] = useState(false);

  if (!payload) {
    return (
      <div className="br-card" style={{ padding: 24 }}>
        <p>No shared brief data yet.</p>
      </div>
    );
  }

  const interactive = typeof onSubmitAnswers === 'function';
  const counts = payload.counts || {};
  const overview = payload.brief?.overview || {};
  const confirmed = payload.confirmedItems || [];
  const exclusions = confirmed.filter((item) => item.isExclusion || item.category === 'exclusion');
  const requirements = confirmed.filter((item) => !item.isExclusion && item.category !== 'exclusion');
  const userConfirmed = payload.userConfirmedItems || [];
  const unclear = payload.unclearItems || [];
  const missing = payload.missingEssentials || [];
  const questions = payload.questions || [];
  const clientResponses = payload.clientResponses || [];
  const diff = payload.diff;

  function responseForQuestion(question) {
    const keys = [question.id, question.displayId].filter(Boolean);
    return (
      clientResponses.find((response) => keys.includes(response.questionId)) || null
    );
  }

  const answerableQuestions = questions.filter((question) => !responseForQuestion(question));
  const hasDraftAnswer = answerableQuestions.some(
    (question) => (answers[question.id || question.displayId] || '').trim().length > 0
  );

  async function handleSubmit(e) {
    e.preventDefault();
    if (!interactive || submitState === 'sending') return;
    const submitted = answerableQuestions
      .map((question) => ({
        questionId: question.id || question.displayId,
        questionText: question.question || '',
        answerText: (answers[question.id || question.displayId] || '').trim()
      }))
      .filter((answer) => answer.answerText.length > 0);
    if (submitted.length === 0) {
      setSubmitError('Type an answer to at least one question before sending.');
      return;
    }
    setSubmitState('sending');
    setSubmitError(null);
    try {
      await onSubmitAnswers({ answers: submitted, respondentName: respondentName.trim() });
      setAnswers({});
      setSubmitState('success');
    } catch (err) {
      setSubmitState('error');
      setSubmitError(err.message || 'Could not send your answers. Please try again.');
    }
  }

  return (
    <div className="br-shared-view">
      <header className="br-shared-head">
        <div>
          <span className="br-mono-tag">CLIENT STATUS · v{payload.currentVersion || 1}</span>
          <h1 className="br-page-title" style={{ marginBottom: 4 }}>
            {payload.projectTitle || 'Untitled Project Brief'}
          </h1>
          <p className="br-muted-note" style={{ margin: 0 }}>
            <History size={13} /> Updated {fmtDate(payload.shareUpdatedAt)}
          </p>
        </div>
        <div className="br-shared-actions">
          <button
            type="button"
            className="br-btn br-btn-sm"
            aria-expanded={showExecutiveSummary}
            aria-controls="br-shared-executive-summary"
            onClick={() => setShowExecutiveSummary((visible) => !visible)}
          >
            {showExecutiveSummary ? 'Hide executive summary' : 'Show executive summary'}
          </button>
          {onExport && (
            <button type="button" className="br-btn br-btn-sm br-btn-primary" onClick={() => onExport('pdf')}>
              Download PDF
            </button>
          )}
          {onExport && (
            <button type="button" className="br-btn br-btn-sm" onClick={() => onExport('docx')}>
              Download DOCX
            </button>
          )}
        </div>
      </header>

      {showExecutiveSummary && (
        <section
          id="br-shared-executive-summary"
          className="br-card br-shared-section"
          aria-label="Executive summary"
        >
          <div className="br-card-header">
            <strong>Executive summary</strong>
            <span className="br-badge br-badge-mono">
              {counts.confirmed ?? requirements.length} confirmed · {(counts.missing ?? missing.length) + (counts.unclear ?? unclear.length)} open
            </span>
          </div>
          <div className="br-card-body">
            <p style={{ margin: 0, lineHeight: 1.55 }}>
              {payload.executiveSummary || buildExecutiveSummary(payload)}
            </p>
          </div>
        </section>
      )}

      <div className="br-summary-strip">
        <div className="br-stat-box" style={{ background: 'var(--status-confirmed-bg)' }}>
          <div className="br-stat-num">{counts.confirmed ?? requirements.length}</div>
          <div className="br-stat-label">Confirmed</div>
        </div>
        <div className="br-stat-box" style={{ background: 'var(--status-user-bg)' }}>
          <div className="br-stat-num">{counts.userConfirmed ?? userConfirmed.length}</div>
          <div className="br-stat-label">Team decided</div>
        </div>
        <div className="br-stat-box" style={{ background: 'var(--status-missing-bg)' }}>
          <div className="br-stat-num">{counts.missing ?? missing.length}</div>
          <div className="br-stat-label">Still open</div>
        </div>
        <div className="br-stat-box" style={{ background: 'var(--status-unclear-bg)' }}>
          <div className="br-stat-num">{counts.unclear ?? unclear.length}</div>
          <div className="br-stat-label">Unclear</div>
        </div>
      </div>

      {diff && (
        <section className="br-card br-shared-section">
          <div className="br-card-header">
            <strong>What changed since the last version</strong>
            <span className="br-badge br-badge-mono">{diff.summary}</span>
          </div>
          <div className="br-card-body br-diff-grid">
            <DiffCard label="Resolved" items={diff.resolved} tone="is-resolved" />
            <DiffCard label="Updated" items={diff.updated} tone="is-updated" />
            <DiffCard label="Added" items={diff.added} tone="is-added" />
            <DiffCard label="Still open" items={diff.stillOpen} tone="is-open" />
          </div>
        </section>
      )}

      <section className="br-card br-shared-section">
        <div className="br-card-header">
          <strong>Completed &amp; confirmed work</strong>
          <span className="br-badge br-badge-confirmed">{requirements.length} items</span>
        </div>
        <div className="br-card-body br-item-list">
          {requirements.length === 0 ? (
            <p className="br-muted-note">Nothing has been confirmed verbatim yet.</p>
          ) : (
            requirements.map((item) => (
              <article key={item.id} className="br-req-card">
                <div className="br-req-top">
                  <span className="br-badge br-badge-confirmed">
                    <CheckCircle2 size={13} /> Confirmed
                  </span>
                  <span className="br-badge br-badge-mono">Verified</span>
                </div>
                <p className="br-req-desc">{item.description}</p>
                {item.evidence?.quote && (
                  <button
                    type="button"
                    className="br-quote-box br-quote-button"
                    onClick={() => onQuoteClick?.(item)}
                    disabled={!onQuoteClick}
                  >
                    <Quote size={13} /> Client wrote: “{item.evidence.quote}”
                  </button>
                )}
              </article>
            ))
          )}
        </div>
      </section>

      {userConfirmed.length > 0 && (
        <section className="br-card br-shared-section">
          <div className="br-card-header">
            <strong>Decided by team (Assumption Ledger)</strong>
            <span className="br-badge br-badge-user">{userConfirmed.length} decisions</span>
          </div>
          <div className="br-card-body br-item-list">
            {userConfirmed.map((item) => (
              <article key={item.id} className="br-req-card">
                <div className="br-req-top">
                  <span className="br-badge br-badge-user">
                    <UserCheck size={13} /> Team decision
                  </span>
                  <span className="br-badge br-badge-user">Decided</span>
                </div>
                <p className="br-req-desc">{item.description}</p>
                {item.reasonText && <div className="br-reason-line">{item.reasonText}</div>}
              </article>
            ))}
          </div>
        </section>
      )}

      {exclusions.length > 0 && (
        <section className="br-card br-shared-section">
          <div className="br-card-header">
            <strong>Explicit exclusions (out of scope)</strong>
          </div>
          <div className="br-card-body br-item-list">
            {exclusions.map((item) => (
              <article key={item.id} className="br-req-card">
                <p className="br-req-desc">{item.description}</p>
                {item.evidence?.quote && (
                  <div className="br-quote-box">Client wrote: “{item.evidence.quote}”</div>
                )}
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="br-card br-shared-section">
        <div className="br-card-header">
          <strong>Still open &amp; client questions</strong>
          <span className="br-badge br-badge-missing">
            <CircleDashed size={13} /> {unclear.length + missing.length}
          </span>
        </div>
        <div className="br-card-body br-item-list">
          {unclear.map((item) => (
            <article key={item.id} className="br-req-card is-missing">
              <div className="br-req-top">
                <span className="br-badge br-badge-unclear">
                  <HelpCircle size={13} /> Unclear
                </span>
                <span className="br-badge br-badge-unclear">Needs clarification</span>
              </div>
              <p className="br-req-desc">{item.description}</p>
              {item.reasonText && <div className="br-reason-line">{item.reasonText}</div>}
            </article>
          ))}
          {missing.map((gap) => (
            <article key={gap.id} className="br-req-card is-missing">
              <div className="br-req-top">
                <span className="br-badge br-badge-missing">
                  <CircleDashed size={13} /> Not stated by client
                </span>
                <span className="br-badge br-badge-mono">{gap.domain || 'Open decision'}</span>
              </div>
              <p className="br-req-desc">{gap.label}</p>
              {gap.whyItMatters && <div className="br-reason-line">{gap.whyItMatters}</div>}
            </article>
          ))}
          {unclear.length === 0 && missing.length === 0 && (
            <p className="br-muted-note">No open items remain.</p>
          )}
        </div>
      </section>

      {questions.length > 0 && (
        <section className="br-card br-shared-section">
          <div className="br-card-header">
            <strong>Questions for the client</strong>
            <span className="br-badge br-badge-mono">
              {interactive && answerableQuestions.length > 0
                ? `${answerableQuestions.length} to answer`
                : `${questions.length} ranked`}
            </span>
          </div>
          <form className="br-card-body" onSubmit={handleSubmit}>
            <ol className="br-shared-questions">
              {questions.map((question) => {
                const questionKey = question.id || question.displayId;
                const response = responseForQuestion(question);
                return (
                  <li key={question.displayId || question.id}>
                    <div>
                      <span className="br-badge br-badge-mono">{question.priorityBand}</span>{' '}
                      {question.question}
                    </div>
                    <div className="br-muted-note">{question.whyItMatters}</div>
                    {response ? (
                      <div className="br-quote-box" style={{ marginTop: 8 }}>
                        <strong>
                          {response.status === 'applied'
                            ? 'Applied to brief'
                            : 'Submitted · Awaiting developer review'}
                        </strong>
                        <div>{response.answerText}</div>
                        {response.respondentName && (
                          <div className="br-muted-note">— {response.respondentName}</div>
                        )}
                      </div>
                    ) : interactive ? (
                      <div style={{ marginTop: 8 }}>
                        <label className="br-field-label" htmlFor={`answer-${questionKey}`}>
                          Your answer
                        </label>
                        <textarea
                          id={`answer-${questionKey}`}
                          className="br-textarea"
                          rows={2}
                          maxLength={2000}
                          placeholder="Type your answer for the developer…"
                          value={answers[questionKey] || ''}
                          onChange={(e) =>
                            setAnswers((prev) => ({ ...prev, [questionKey]: e.target.value }))
                          }
                          disabled={submitState === 'sending'}
                        />
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ol>

            {interactive && answerableQuestions.length > 0 && (
              <div style={{ marginTop: 12, display: 'grid', gap: 8 }}>
                <label className="br-field-label" htmlFor="client-respondent-name">
                  Your name (optional)
                </label>
                <input
                  id="client-respondent-name"
                  className="br-input"
                  type="text"
                  maxLength={80}
                  placeholder="Name shown to the developer"
                  value={respondentName}
                  onChange={(e) => setRespondentName(e.target.value)}
                  disabled={submitState === 'sending'}
                />
                {submitError && (
                  <div className="br-banner br-banner-error" role="alert">
                    <span>{submitError}</span>
                  </div>
                )}
                {submitState === 'success' && (
                  <div className="br-banner br-banner-blue" role="status">
                    <span>Answers sent. The developer will review them before anything is applied.</span>
                  </div>
                )}
                <div>
                  <button
                    type="submit"
                    className="br-btn br-btn-primary"
                    disabled={submitState === 'sending' || !hasDraftAnswer}
                  >
                    <Send size={14} />{' '}
                    {submitState === 'sending' ? 'Sending…' : 'Send Answers to Developer'}
                  </button>
                </div>
              </div>
            )}
          </form>
        </section>
      )}

      {overview.definitionOfDone?.value && overview.definitionOfDone.value !== 'To be confirmed' && (
        <section className="br-card br-shared-section">
          <div className="br-card-body">
            <strong>Definition of done:</strong> {overview.definitionOfDone.value}
          </div>
        </section>
      )}

      <p className="br-muted-note br-shared-foot">
        Confirmed items quote the client&apos;s own words. Team decisions are always labelled separately and recorded in
        the Assumption Ledger. <ArrowRight size={12} /> Questions remain open until answered.
      </p>
    </div>
  );
}
