import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import SharedBriefView from '../components/SharedBriefView.jsx';
import ConfirmDialog from '../components/ConfirmDialog.jsx';
import DeveloperFeedbackPanel from '../components/DeveloperFeedbackPanel.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export default function ClientReviewPage() {
  const { id } = useParams();
  const { authToken, currentUser } = useAuth();
  const endpoint = `/api/briefs/${encodeURIComponent(id)}/client-review`;
  const [review, setReview] = useState(null);
  const [answers, setAnswers] = useState({});
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setReview(null);
    setAnswers({});
    setMessage('');
    setError('');
    async function load() {
      try {
        const response = await fetch(endpoint, {
          headers: { Authorization: `Bearer ${authToken}` },
          signal: controller.signal
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not open this review.');
        if (!controller.signal.aborted) setReview(data);
      } catch (cause) {
        if (!controller.signal.aborted) setError(cause.message || 'Could not open this review.');
      }
    }
    load();
    return () => controller.abort();
  }, [endpoint, authToken]);

  async function submit(input) {
    if (pending) return;
    setPending(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(input)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not submit your review.');
      const collection = input.kind === 'reply' ? 'replies' : 'approvals';
      setReview((current) => ({
        ...current,
        [collection]: [...current[collection].filter((entry) => entry.id !== data.entry.id), data.entry]
      }));
      if (input.kind === 'reply') {
        setAnswers((current) => ({ ...current, [input.questionKey]: '' }));
        setMessage('Answer sent to the project owner for review.');
      } else {
        setMessage(`Approval recorded for version ${data.entry.version}.`);
      }
    } catch (cause) {
      setError(cause.message || 'Could not submit your review.');
    } finally {
      setPending(false);
    }
  }

  if (!review) {
    return <main className="br-page"><p role={error ? 'alert' : 'status'}>{error || 'Loading client review…'}</p></main>;
  }

  const { version, isOwner, questions, approvals, replies } = review;
  const approved = approvals.some((entry) => entry.signature === version?.signature);
  const workspace = `/workspace?brief=${encodeURIComponent(id)}`;
  const isClientAccount = currentUser?.role === 'client';
  const developerHref = `/project/${encodeURIComponent(id)}/developer`;

  return (
    <main className="br-page br-page-airy">
      <div className="br-card-header-row">
        <div>
          <span className="br-mono-tag">CLIENT WORKSPACE</span>
          <h1>{review.projectTitle} · Client workspace</h1>
        </div>
        <div className="br-hero-ctas">
          <Link to={developerHref} target="_blank" rel="noreferrer" className="br-btn br-btn-sm">
            Open developer view
          </Link>
          {isOwner && !isClientAccount && (
            <Link to={workspace} className="br-btn br-btn-sm">Open owner workspace</Link>
          )}
          <Link to={isClientAccount ? '/dashboard' : '/briefs'} className="br-btn br-btn-sm">
            Back to projects
          </Link>
        </div>
      </div>
      {error && <p className="br-banner br-banner-error" role="alert">{error}</p>}
      {message && <p className="br-banner br-banner-green" role="status">{message}</p>}

      <section className="br-card br-card-body br-review-section">
        <h2>Open client questions</h2>
        {!questions.length && <p>No open questions in the latest saved brief.</p>}
        {questions.map((question) => (
          <form key={question.key} className="br-client-answer" onSubmit={(event) => {
            event.preventDefault();
            submit({ kind: 'reply', questionKey: question.key, text: answers[question.key] });
          }}>
            <label className="br-field-label" htmlFor={isOwner ? undefined : question.key}>{question.text}</label>
            {!isOwner && <>
              <textarea id={question.key} className="br-textarea" rows={3} maxLength={2000}
                value={answers[question.key] || ''} required
                onChange={(event) => setAnswers({ ...answers, [question.key]: event.target.value })} />
              <button type="submit" className="br-btn br-btn-primary" disabled={pending || !answers[question.key]?.trim()}>
                Send answer
              </button>
            </>}
          </form>
        ))}
        <details>
          <summary>View latest saved brief</summary>
          <SharedBriefView payload={review.draft} />
        </details>
      </section>

      <section className="br-review-section">
        <DeveloperFeedbackPanel
          briefId={id}
          authToken={authToken}
          isOwner={isOwner}
          allowSuggestions={isClientAccount ? true : !isOwner}
          allowQuestion={isClientAccount ? true : !isOwner}
          canReply
          replyLabel={isClientAccount ? 'Reply as client' : 'Reply as developer'}
          replyPlaceholder={
            isClientAccount
              ? 'Answer the developer or ask a follow-up question.'
              : 'Answer the client or respond to the request.'
          }
          allowVoice={false}
          title={isClientAccount ? 'Questions and feedback with the developer' : 'Client questions and feedback'}
          tag="CLIENT & DEVELOPER THREAD"
          submitLabel="Send question"
          note={
            isClientAccount
              ? 'Developer questions appear here. Answer in the thread; the project owner resolves the thread once scope is agreed.'
              : 'Client questions and change requests appear here. Reply in the thread, then resolve when the scope is agreed.'
          }
        />
      </section>

      <section className="br-card br-card-body br-review-section">
        <h2>Scope approval</h2>
        {version ? <>
          <p><strong>Version {version.number} · {version.label}</strong></p>
          <details>
            <summary>View this version’s scope</summary>
            <SharedBriefView payload={version.brief} />
          </details>
          {!version.canApprove && <p>This version still has open decisions. The owner can save a new named version once they are resolved.</p>}
          {!isOwner && version.canApprove && <button type="button" className="br-btn br-btn-primary"
            disabled={pending || approved} onClick={() => setConfirm(true)}>
            {approved ? 'Version approved' : `Approve version ${version.number}`}
          </button>}
        </> : <p>The owner needs to save a named version before requesting approval.</p>}
        {approvals.length > 0 && <ul>
          {approvals.map((entry) => <li key={entry.id}>
            {entry.authorName} approved version {entry.version} ({entry.versionLabel}) on {new Date(entry.createdAt).toLocaleString()}.
          </li>)}
        </ul>}
      </section>

      {replies.length > 0 && <section className="br-card br-card-body br-review-section">
        <h2>Submitted answers</h2>
        {replies.map((reply) => <article key={reply.id} className="br-client-answer">
          <strong>{reply.question}</strong>
          <p className="br-reply-text">{reply.text}</p>
          <p className="br-muted-note">{reply.authorName} · {reply.applied ? 'Added to saved brief' : 'Awaiting review'}</p>
          {isOwner && !reply.applied && <Link className="br-btn br-btn-sm"
            to={`${workspace}&reply=${encodeURIComponent(reply.id)}`}>Review answer in workspace</Link>}
        </article>)}
      </section>}

      {confirm && version && <ConfirmDialog title={`Approve version ${version.number}?`}
        confirmLabel="Record approval" onCancel={() => setConfirm(false)} onConfirm={() => {
          setConfirm(false);
          submit({ kind: 'approval', signature: version.signature });
        }}>
        Your name and the time of approval will be recorded for “{version.label}”.
      </ConfirmDialog>}
    </main>
  );
}
