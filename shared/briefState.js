/**
 * Shared state reconciliation for the live brief workspace and saved revisions.
 *
 * The functions here are deterministic and dependency-free so the browser, the
 * Express API, and the test suite all derive the same four-state counts,
 * question list, checklist, and version snapshots from the same inputs.
 */

import { REQUIREMENT_STATUS } from './reasonCodes.js';

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function cleanString(value, fallback = '') {
  return typeof value === 'string' ? value : fallback;
}

function resolvedIdsFromLedger(ledger = []) {
  return new Set(
    asArray(ledger)
      .map((entry) => entry?.resolvedId)
      .filter((id) => typeof id === 'string' && id.trim())
  );
}

function liveQuestions(result, ledger, userConfirmedItems) {
  const resolvedIds = resolvedIdsFromLedger(ledger);
  const userConfirmedIds = new Set(userConfirmedItems.map((item) => item.id));
  return asArray(result?.questions)
    .filter((question) => {
      const linked = asArray(question.linkedItemIds);
      if (linked.some((id) => resolvedIds.has(id))) return false;
      if (linked.some((id) => userConfirmedIds.has(id))) return false;
      return true;
    })
    .map((question, index) => ({
      ...question,
      rank: index + 1,
      displayId: `Q-${String(index + 1).padStart(2, '0')}`
    }));
}

function overviewWithOverrides(result, userOverrides = {}) {
  const base = result?.brief?.overview || {};
  const targetDeadline =
    userOverrides.targetDeadline || base.targetDeadline?.value || 'To be confirmed';
  const budget = userOverrides.budget || base.budget?.value || 'To be confirmed';
  const definitionOfDone =
    userOverrides.definitionOfDone || base.definitionOfDone?.value || 'To be confirmed';
  return {
    ...base,
    targetDeadline: {
      ...(base.targetDeadline || {}),
      value: targetDeadline,
      status: userOverrides.targetDeadline ? 'user_confirmed' : base.targetDeadline?.status || 'tbc'
    },
    budget: {
      ...(base.budget || {}),
      value: budget,
      status: userOverrides.budget ? 'user_confirmed' : base.budget?.status || 'tbc'
    },
    definitionOfDone: {
      value: definitionOfDone,
      status: userOverrides.definitionOfDone
        ? 'user_confirmed'
        : base.definitionOfDone?.status || 'tbc'
    }
  };
}

function checklistFor(result, liveQuestionsValue, unresolvedMissing) {
  const checklist = result?.deliverablesChecklist || {};
  const resolvedGapIds = new Set(unresolvedMissing.map((gap) => gap.id));
  const provisional = asArray(checklist.provisional).filter((deliverable) => {
    if (!deliverable?.id) return true;
    if (!resolvedGapIds.has(deliverable.id)) return true;
    // A gap that is still unresolved keeps its provisional checklist line.
    return false;
  });
  return {
    confirmed: asArray(checklist.confirmed),
    provisional,
    questions: liveQuestionsValue.length
  };
}

/**
 * Recompute the visible brief after human decisions, voice updates, or a
 * follow-up re-check. This never promotes an item to `confirmed`; it only
 * reflects ledger decisions and suppresses questions that are already answered.
 */
export function recomputeBriefState({ result, userOverrides = {}, assumptionLedger = [] } = {}) {
  if (!result) {
    return {
      result: null,
      items: [],
      confirmedItems: [],
      unclearItems: [],
      userConfirmedItems: [],
      missingEssentials: [],
      unresolvedMissing: [],
      resolvedMissing: [],
      questions: [],
      counts: {
        confirmed: 0,
        unclear: 0,
        missing: 0,
        userConfirmed: 0,
        questions: 0
      },
      brief: null,
      deliverablesChecklist: { confirmed: [], provisional: [] },
      userOverrides,
      assumptionLedger
    };
  }

  const items = asArray(result.items);
  const confirmedItems = items.filter((item) => item.status === REQUIREMENT_STATUS.CONFIRMED);
  const unclearItems = items.filter((item) => item.status === REQUIREMENT_STATUS.UNCLEAR);
  const userConfirmedItems = items.filter(
    (item) => item.status === REQUIREMENT_STATUS.USER_CONFIRMED
  );

  const resolvedIds = resolvedIdsFromLedger(assumptionLedger);
  const allMissing = asArray(result.missingEssentials);
  const resolvedMissing = allMissing.filter((gap) => resolvedIds.has(gap.id));
  const unresolvedMissing = allMissing.filter((gap) => !resolvedIds.has(gap.id));

  const questions = liveQuestions(result, assumptionLedger, userConfirmedItems);
  const brief = {
    ...(result.brief || {}),
    overview: overviewWithOverrides(result, userOverrides)
  };
  const deliverablesChecklist = checklistFor(result, questions, unresolvedMissing);

  const counts = {
    confirmed: confirmedItems.length,
    unclear: unclearItems.length,
    missing: unresolvedMissing.length,
    userConfirmed: userConfirmedItems.length,
    questions: questions.length
  };

  return {
    result: {
      ...result,
      items,
      missingEssentials: allMissing,
      questions,
      counts,
      brief,
      deliverablesChecklist,
      userOverrides,
      assumptionLedger
    },
    items,
    confirmedItems,
    unclearItems,
    userConfirmedItems,
    missingEssentials: allMissing,
    unresolvedMissing,
    resolvedMissing,
    questions,
    counts,
    brief,
    deliverablesChecklist,
    userOverrides,
    assumptionLedger
  };
}

/**
 * Build the complete analysis snapshot stored with a saved revision.
 * Server and client use this shape so a saved brief can be reopened exactly.
 */
export function buildBriefSnapshot(result, { projectTitle = '' } = {}) {
  if (!result) return null;
  return {
    projectTitle: cleanString(projectTitle).slice(0, 200),
    originalRequest: cleanString(result.originalRequest),
    analysisId: cleanString(result.analysisId),
    requestHash: cleanString(result.requestHash),
    mode: cleanString(result.mode, 'ai_verified'),
    provider: cleanString(result.provider, 'rules_only'),
    isProjectRequest: result.isProjectRequest !== false,
    nonProjectReason: result.nonProjectReason || null,
    context: result.context || { domains: ['general'], projectShape: 'unknown', deliveryModel: 'unknown' },
    flags: result.flags || { degradedMode: false, isLowSignal: false, coversEssentials: false },
    items: asArray(result.items),
    conflicts: asArray(result.conflicts),
    missingEssentials: asArray(result.missingEssentials),
    recommendedConsiderations: asArray(result.recommendedConsiderations),
    suggestions: asArray(result.suggestions),
    questions: asArray(result.questions),
    brief: result.brief || {},
    deliverablesChecklist: result.deliverablesChecklist || { confirmed: [], provisional: [] },
    markdown: cleanString(result.markdown),
    stageTimings: result.stageTimings || {},
    followUps: asArray(result.followUps)
  };
}

/**
 * Build a version record. The caller may attach a `diffFromPrevious` computed
 * by shared/briefDiff.js.
 */
export function buildVersionRecord({
  result,
  userOverrides = {},
  assumptionLedger = [],
  projectTitle = '',
  version = 1,
  label = '',
  note = '',
  auto = false,
  pinned = false,
  createdAt = new Date().toISOString(),
  diffFromPrevious = null
} = {}) {
  const live = recomputeBriefState({ result, userOverrides, assumptionLedger });
  return {
    version,
    label: cleanString(label).trim().slice(0, 80),
    createdAt,
    auto: Boolean(auto),
    pinned: Boolean(pinned),
    note: cleanString(note).slice(0, 300),
    snapshot: buildBriefSnapshot(result, { projectTitle }),
    assumptionLedger: asArray(assumptionLedger),
    userOverrides,
    counts: live.counts,
    diffFromPrevious
  };
}

/**
 * A client-facing payload for `/share/:token` and the in-workspace Client View.
 * This deliberately excludes owner identifiers, tokens, and any internal keys.
 */
export function buildSharePayload({
  result,
  userOverrides = {},
  assumptionLedger = [],
  projectTitle = '',
  versions = [],
  currentVersion = 1,
  shareUpdatedAt = null,
  clientResponses = []
} = {}) {
  const live = recomputeBriefState({ result, userOverrides, assumptionLedger });
  const sanitizedVersions = asArray(versions).map((version) => ({
    version: Number(version.version) || 1,
    label: cleanString(version.label).slice(0, 80),
    createdAt: version.createdAt || null,
    auto: Boolean(version.auto),
    pinned: Boolean(version.pinned),
    note: cleanString(version.note).slice(0, 300),
    counts: version.counts || {},
    diffFromPrevious: version.diffFromPrevious || null
  }));

  // Client replies are shown back to the client, but internal identities,
  // emails, and internal statuses beyond the public three-state are stripped.
  const sanitizedResponses = asArray(clientResponses)
    .filter((response) => response && response.status !== 'dismissed')
    .map((response) => ({
      id: String(response.id || ''),
      questionId: String(response.questionId || ''),
      questionText: cleanString(response.questionText).slice(0, 400),
      answerText: cleanString(response.answerText).slice(0, 2000),
      respondentName: cleanString(response.respondentName, 'Client').slice(0, 80),
      status: ['pending', 'applied'].includes(response.status) ? response.status : 'pending',
      createdAt: response.createdAt || null
    }));

  const latestDiff =
    sanitizedVersions.length > 1
      ? sanitizedVersions[sanitizedVersions.length - 1].diffFromPrevious
      : null;

  return {
    projectTitle: cleanString(projectTitle, 'Untitled Project Brief').slice(0, 200),
    currentVersion: Number(currentVersion) || sanitizedVersions.length || 1,
    shareUpdatedAt: shareUpdatedAt || null,
    originalRequest: cleanString(result?.originalRequest),
    mode: cleanString(result?.mode, 'ai_verified'),
    context: result?.context || { domains: ['general'] },
    flags: result?.flags || {},
    counts: live.counts,
    items: live.items,
    confirmedItems: live.confirmedItems,
    unclearItems: live.unclearItems,
    userConfirmedItems: live.userConfirmedItems,
    missingEssentials: live.unresolvedMissing,
    resolvedMissing: live.resolvedMissing,
    questions: live.questions,
    brief: live.brief,
    deliverablesChecklist: live.deliverablesChecklist,
    assumptionLedger: live.assumptionLedger,
    userOverrides,
    clientResponses: sanitizedResponses,
    versions: sanitizedVersions,
    diff: latestDiff
  };
}

/**
 * Check whether an item or gap has been resolved by the assumption ledger.
 */
export function isResolvedByLedger(resolvedId, assumptionLedger = []) {
  return resolvedIdsFromLedger(assumptionLedger).has(resolvedId);
}
