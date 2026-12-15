import crypto from 'node:crypto';
import { buildSharePayload } from '../shared/briefState.js';

function hash(value) {
  return crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function reviewBrief(brief, revision = null) {
  const snapshot = revision?.snapshot || brief.snapshot;
  const { originalRequest, ...view } = buildSharePayload({
    result: snapshot,
    userOverrides: (revision || brief).userOverrides,
    assumptionLedger: (revision || brief).assumptionLedger,
    projectTitle: revision?.snapshot?.projectTitle || brief.projectTitle,
    currentVersion: revision?.version || brief.currentVersion
  });
  return view;
}

export function buildClientReview(brief, userId, isOwner) {
  const draft = reviewBrief(brief);
  const revision = (brief.versions || []).filter((entry) =>
    !entry.auto && entry.snapshot && typeof entry.label === 'string' && entry.label.trim()
  ).at(-1);
  const named = revision ? reviewBrief(brief, revision) : null;
  const records = (brief.clientReview || []).filter((entry) => isOwner || entry.authorId === String(userId));
  const applied = new Set((brief.snapshot?.followUps || []).map((item) => item.clientReplyId));
  const replies = records.filter((entry) => entry.kind === 'reply').map((entry) => ({
    ...entry,
    applied: applied.has(entry.id)
  }));
  const approvals = records.filter((entry) => entry.kind === 'approval');
  const version = named ? {
    number: revision.version,
    label: revision.label,
    signature: hash({
      number: revision.version,
      createdAt: revision.createdAt,
      snapshot: revision.snapshot,
      userOverrides: revision.userOverrides,
      assumptionLedger: revision.assumptionLedger
    }),
    canApprove: !named.counts.questions && !named.counts.unclear && !named.counts.missing,
    brief: named
  } : null;

  return {
    isOwner,
    projectTitle: brief.projectTitle,
    draft,
    questions: draft.questions.map((question) => ({
      key: hash([draft.currentVersion, question.id, question.question]),
      text: question.question
    })),
    version,
    replies,
    approvals
  };
}

export function prepareReviewEntry({ brief, user, input }) {
  const { questions, version, approvals } = buildClientReview(brief, user.id, false);
  const entry = {
    id: crypto.randomUUID(),
    authorId: String(user.id),
    authorName: user.name,
    createdAt: new Date().toISOString()
  };
  if (input?.kind === 'reply') {
    const question = questions.find((item) => item.key === input.questionKey);
    if (!question) return { error: 'This question has changed. Refresh the review and try again.' };
    const text = typeof input.text === 'string' ? input.text.trim() : '';
    if (!text || text.length > 2000) return { error: 'Enter an answer of 1 to 2,000 characters.' };
    return { entry: { ...entry, kind: 'reply', question: question.text, text, version: brief.currentVersion } };
  }
  if (input?.kind === 'approval') {
    if (!version?.canApprove || version.signature !== input.signature) {
      return { error: 'This version is no longer ready for approval. Refresh the review and check the current version.' };
    }
    const existing = approvals.find((approval) => approval.signature === version.signature);
    if (existing) return { existing };
    return { entry: {
      ...entry,
      kind: 'approval',
      signature: version.signature,
      version: version.number,
      versionLabel: version.label
    } };
  }
  return { error: 'Choose a reply or an approval.' };
}
