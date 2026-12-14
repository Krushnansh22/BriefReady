import React from 'react';
import {
  CheckCircle2,
  UserCheck,
  CircleDashed,
  HelpCircle,
  Quote,
  ArrowRight,
  History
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
 * and the builder's in-workspace Client View preview.
 */
export default function SharedBriefView({ payload, onQuoteClick, onExport }) {
  if (!payload) {
    return (
      <div className="br-card" style={{ padding: 24 }}>
        <p>No shared brief data yet.</p>
      </div>
    );
  }

  const counts = payload.counts || {};
  const overview = payload.brief?.overview || {};
  const confirmed = payload.confirmedItems || [];
  const exclusions = confirmed.filter((item) => item.isExclusion || item.category === 'exclusion');
  const requirements = confirmed.filter((item) => !item.isExclusion && item.category !== 'exclusion');
  const userConfirmed = payload.userConfirmedItems || [];
  const unclear = payload.unclearItems || [];
  const missing = payload.missingEssentials || [];
  const questions = payload.questions || [];
  const diff = payload.diff;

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
            <span className="br-badge br-badge-mono">{questions.length} ranked</span>
          </div>
          <div className="br-card-body">
            <ol className="br-shared-questions">
              {questions.map((question) => (
                <li key={question.displayId || question.id}>
                  <div>
                    <span className="br-badge br-badge-mono">{question.priorityBand}</span>{' '}
                    {question.question}
                  </div>
                  <div className="br-muted-note">{question.whyItMatters}</div>
                </li>
              ))}
            </ol>
          </div>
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
