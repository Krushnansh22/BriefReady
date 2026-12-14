import { randomUUID } from 'node:crypto';
import {
  resolveSpanL0,
  checkPolarityL1,
  checkGroundingL3,
  detectAmbiguity,
  classifyCandidate
} from './verification/egrv.js';
import { detectConflicts } from './conflictDetector.js';
import { detectMissingRequirements } from './camrd.js';
import { prioritiseQuestions } from './icqp.js';
import { compileBrief } from './briefCompiler.js';
import { extractCandidatesRulesOnly } from './rulesFallbackExtractor.js';
import {
  hasAnyProviderConfigured,
  runCall1Extraction,
  runCall2AdversarialVerdict,
  runCall3GapContextualisation
} from './aiProvider.js';
import { REQUIREMENT_STATUS } from '../shared/reasonCodes.js';

function normaliseForCompare(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

async function classifyText({ text, extraction, degradedMode, providerConfig }) {
  const preVerified = extraction.candidates.map((cand) => {
    const l0 = resolveSpanL0(text, cand.evidence?.quote, cand.evidence?.start, cand.evidence?.end);
    const quoteToVerify = l0.verified ? l0.matchedQuote : cand.evidence?.quote || '';
    return {
      cand,
      l0,
      l1: checkPolarityL1(quoteToVerify, cand.description, cand.category),
      l3: checkGroundingL3(quoteToVerify, cand.description),
      ambiguities: detectAmbiguity(quoteToVerify, cand.description),
      matchedQuote: quoteToVerify
    };
  });

  const verdictMap = new Map();
  if (!degradedMode) {
    const eligible = preVerified
      .filter((p) => p.l0.verified && p.l1.passed)
      .map((p) => ({ id: p.cand.id, matchedQuote: p.matchedQuote, description: p.cand.description }));
    if (eligible.length > 0) {
      const call2 = await runCall2AdversarialVerdict(eligible, providerConfig);
      if (call2.ok) {
        for (const verdict of call2.data.verdicts) verdictMap.set(verdict.id, verdict);
      }
    }
  }

  return preVerified.map((p) => {
    const l2Verdict = verdictMap.get(p.cand.id) || null;
    const classification = classifyCandidate({
      candidate: p.cand,
      l0: p.l0,
      l1: p.l1,
      l2Verdict,
      l3: p.l3,
      ambiguities: p.ambiguities,
      degradedMode
    });
    return {
      id: p.cand.id,
      category: p.cand.category,
      description: p.cand.description,
      priority: p.cand.priority,
      status: classification.status,
      reasonCode: classification.reasonCode,
      reasonText: classification.reasonText,
      ambiguousTerms: classification.ambiguousTerms || [],
      isExclusion: Boolean(classification.isExclusion),
      hideQuote: Boolean(classification.hideQuote),
      origin: 'client_followup',
      evidence: {
        quote: classification.hideQuote ? '' : p.l0.verified ? p.l0.matchedQuote : p.cand.evidence?.quote || '',
        start: p.l0.verified ? p.l0.start : -1,
        end: p.l0.verified ? p.l0.end : -1
      },
      verification: {
        matchType: p.l0.matchType,
        verified: p.l0.verified,
        l1Passed: p.l1.passed,
        l2Verdict: l2Verdict?.verdict || (degradedMode ? 'degraded_skipped' : 'not_evaluated'),
        l3Passed: p.l3.passed
      }
    };
  });
}

/**
 * Incremental follow-up re-check.
 *
 * Runs the deterministic EGRV gates over NEW client reply text only, then
 * re-runs conflict detection, CAMRD, ICQP, and the brief compiler against the
 * merged item set. Existing items retain their source, and conflicts can reopen
 * them for review. Nothing is promoted to `confirmed` without a
 * verified span in the new text.
 */
export async function runFollowUpRecheck({
  result,
  replyText,
  forceDegraded = false,
  providerConfig = null
}) {
  if (!result || !Array.isArray(result.items)) {
    throw new Error('A base analysis result with items is required.');
  }
  const sourceId = randomUUID();
  const followUpText = String(replyText || '').trim();
  if (!followUpText) {
    throw new Error('A client reply is required.');
  }

  const degradedMode = forceDegraded || !hasAnyProviderConfigured(providerConfig);

  let extraction = null;
  let activeProvider = 'rules_only';
  if (!degradedMode) {
    const call1 = await runCall1Extraction(followUpText, providerConfig);
    if (call1.ok) {
      extraction = call1.data;
      activeProvider = call1.provider;
    }
  }
  if (!extraction) {
    extraction = extractCandidatesRulesOnly(followUpText);
  }

  const freshItems = await classifyText({ text: followUpText, extraction, degradedMode, providerConfig });

  // Renumber so new items never collide with the base analysis.
  const seenIds = new Set(result.items.map((item) => item.id));
  const renumbered = freshItems.map((item, index) => {
    let id = `REQ-R${String(index + 1).padStart(3, '0')}`;
    while (seenIds.has(id)) id = `${id}R`;
    seenIds.add(id);
    return { ...item, id, evidence: { ...item.evidence, sourceId } };
  });

  // Deduplicate against items already present in the base analysis.
  const existingKeys = new Set(
    result.items.map((item) => normaliseForCompare(item.description))
  );
  const novel = renumbered.filter((item) => {
    const key = normaliseForCompare(item.description);
    if (!key || existingKeys.has(key)) return false;
    existingKeys.add(key);
    return true;
  });

  const mergedItems = [...result.items.map((item) => ({ ...item })), ...novel];

  const conflicts = detectConflicts(mergedItems);

  const camrdResult = detectMissingRequirements({
    originalRequest: `${result.originalRequest || ''}\n${followUpText}`,
    context: result.context,
    classifiedItems: mergedItems
  });

  const contextualisedMap = new Map();
  let suggestions = result.suggestions || [];
  if (!degradedMode && camrdResult.missingEssentials.length > 0) {
    const call3 = await runCall3GapContextualisation({
      context: result.context,
      missingEssentials: camrdResult.missingEssentials,
      originalRequest: `${result.originalRequest || ''}\n${followUpText}`,
      providerConfig
    });
    if (call3.ok) {
      for (const cq of call3.data.contextualisedQuestions) {
        contextualisedMap.set(cq.fieldId, cq.question);
      }
      suggestions = call3.data.suggestions || suggestions;
    }
  }

  const confirmedItems = mergedItems.filter((item) => item.status === REQUIREMENT_STATUS.CONFIRMED);
  const unclearItems = mergedItems.filter((item) => item.status === REQUIREMENT_STATUS.UNCLEAR);

  const questions = prioritiseQuestions({
    unclearItems,
    missingEssentials: camrdResult.missingEssentials,
    conflicts,
    contextualisedMap,
    confirmedItems
  });

  const compiled = compileBrief({
    context: result.context,
    classifiedItems: mergedItems,
    missingEssentials: camrdResult.missingEssentials,
    questions,
    assumptionLedger: []
  });

  return {
    ...result,
    mode: degradedMode ? 'degraded_rules_only' : result.mode || 'ai_verified',
    provider: degradedMode ? 'rules_only' : activeProvider,
    counts: {
      confirmed: confirmedItems.length,
      unclear: unclearItems.length,
      missing: camrdResult.missingEssentials.length,
      userConfirmed: mergedItems.filter((item) => item.status === REQUIREMENT_STATUS.USER_CONFIRMED).length,
      questions: questions.length
    },
    items: mergedItems,
    conflicts,
    missingEssentials: camrdResult.missingEssentials,
    recommendedConsiderations: camrdResult.recommendedConsiderations,
    suggestions,
    questions,
    brief: compiled.briefSections,
    deliverablesChecklist: compiled.deliverablesChecklist,
    markdown: compiled.markdown,
    stageTimings: result.stageTimings || {},
    followUps: [
      ...(Array.isArray(result.followUps) ? result.followUps : []),
      {
        id: sourceId,
        text: followUpText,
        createdAt: new Date().toISOString(),
        newItems: novel.length
      }
    ]
  };
}
