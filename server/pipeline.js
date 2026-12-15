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

/**
 * Translate provider-internal failures into a short, user-facing explanation.
 * Raw upstream bodies (API key fragments, HTTP payloads, URLs) must never reach
 * the workspace banner.
 */
export function friendlyDegradedReason(raw) {
  const text = String(raw || '');
  if (/NO_PROVIDER_CONFIGURED|no ai provider|not configured|missing (api )?key/i.test(text)) {
    return 'No AI provider is configured. Add a key in Settings or use rule-based mode.';
  }
  if (/\b(401|403)\b|invalid[ _-]?api[ _-]?key|api key (is )?(invalid|incorrect)|unauthori[sz]ed|permission denied/i.test(text)) {
    return 'The AI provider rejected the API key. Check it in Settings, or continue with rule-based mode.';
  }
  if (/\b429\b|rate.?limit|quota|too many requests/i.test(text)) {
    return 'The AI provider is rate-limited right now. Try again shortly, or continue with rule-based mode.';
  }
  if (/timed? ?out|timeout|took too long/i.test(text)) {
    return 'The AI provider took too long to respond. Try again shortly, or continue with rule-based mode.';
  }
  if (/\b5\d\d\b|unavailable|overloaded|service error/i.test(text)) {
    return 'The AI provider is temporarily unavailable. Try again shortly, or continue with rule-based mode.';
  }
  if (/network|fetch failed|reach|connection|ENOTFOUND|EAI_AGAIN|ECONNRESET/i.test(text)) {
    return 'Could not reach the AI provider. Check the connection and try again, or continue with rule-based mode.';
  }
  if (/schema|invalid json|parse|repair|malformed/i.test(text)) {
    return 'The AI provider returned an unusable response. Analysis continued in rule-based mode.';
  }
  return 'AI verification was unavailable, so analysis continued in rule-based mode.';
}

/**
 * Orchestrates the 15-step BriefReady pipeline.
 * Returns a complete, auditable AnalysisResult.
 */
export async function runAnalysisPipeline({ analysisId, requestHash, originalRequest, forceDegraded = false, providerConfig = null, onStage }) {
  const startedAt = Date.now();
  const stageTimings = {};
  let degradedMode = forceDegraded || !hasAnyProviderConfigured(providerConfig);
  let activeProvider = 'rules_only';
  let degradedReason = '';
  if (degradedMode && !forceDegraded) {
    degradedReason = 'No AI provider is configured for the server. Add a key in Settings or set GEMINI_API_KEY.';
  }

  // Step 5-6: Context + Candidate Extraction (Call 1 or Rules Fallback)
  onStage?.('extract');
  const tExtractStart = Date.now();
  let extraction = null;

  if (!degradedMode) {
    const call1 = await runCall1Extraction(originalRequest, providerConfig);
    if (call1.ok) {
      extraction = call1.data;
      activeProvider = call1.provider;
    } else {
      degradedMode = true;
      degradedReason = friendlyDegradedReason(call1.error);
    }
  }

  if (!extraction) {
    extraction = extractCandidatesRulesOnly(originalRequest);
  }
  stageTimings.extractMs = Date.now() - tExtractStart;

  // Step 7a: Deterministic L0 Span Resolution & L1 Polarity/Condition
  onStage?.('verify');
  const tVerifyStart = Date.now();
  const preVerified = extraction.candidates.map((cand) => {
    const l0 = resolveSpanL0(
      originalRequest,
      cand.evidence?.quote,
      cand.evidence?.start,
      cand.evidence?.end
    );
    const quoteToVerify = l0.verified ? l0.matchedQuote : cand.evidence?.quote || '';
    const l1 = checkPolarityL1(quoteToVerify, cand.description, cand.category);
    const l3 = checkGroundingL3(quoteToVerify, cand.description);
    const ambiguities = detectAmbiguity(quoteToVerify, cand.description);
    return { cand, l0, l1, l3, ambiguities, matchedQuote: quoteToVerify };
  });

  // Step 7b: Call 2 — Isolated L2 Adversarial Semantic Verdict (only for items passing L0 & L1)
  const verdictMap = new Map();
  if (!degradedMode) {
    const eligibleForL2 = preVerified
      .filter((p) => p.l0.verified && p.l1.passed)
      .map((p) => ({
        id: p.cand.id,
        matchedQuote: p.matchedQuote,
        description: p.cand.description
      }));

    if (eligibleForL2.length > 0) {
      const call2 = await runCall2AdversarialVerdict(eligibleForL2, providerConfig);
      if (call2.ok) {
        for (const v of call2.data.verdicts) {
          verdictMap.set(v.id, v);
        }
      } else {
        degradedMode = true;
        degradedReason = friendlyDegradedReason(call2.error);
      }
    }
  }

  // Step 8: Deterministic Rule-Table Classification
  const classifiedItems = preVerified.map((p) => {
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
      origin: 'client_request',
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

  // Deterministic Conflict Detection (FR-15)
  const conflicts = detectConflicts(classifiedItems);
  stageTimings.verifyMs = Date.now() - tVerifyStart;

  // Step 9: IMP-2 CAMRD (Context-Aware Missing Requirement Detection)
  onStage?.('gaps');
  const tGapStart = Date.now();
  const camrdResult = detectMissingRequirements({
    originalRequest,
    context: extraction.context,
    classifiedItems
  });

  // Call 3: Optional Gap Contextualisation
  const contextualisedMap = new Map();
  let suggestions = [];
  if (!degradedMode && camrdResult.missingEssentials.length > 0) {
    const call3 = await runCall3GapContextualisation({
      context: extraction.context,
      missingEssentials: camrdResult.missingEssentials,
      originalRequest,
      providerConfig
    });
    if (call3.ok) {
      for (const cq of call3.data.contextualisedQuestions) {
        contextualisedMap.set(cq.fieldId, cq.question);
      }
      suggestions = call3.data.suggestions || [];
    }
  }
  stageTimings.gapMs = Date.now() - tGapStart;

  // Steps 10-11: IMP-3 ICQP (Intelligent Client Question Prioritisation)
  const confirmedItems = classifiedItems.filter((i) => i.status === REQUIREMENT_STATUS.CONFIRMED);
  const unclearItems = classifiedItems.filter((i) => i.status === REQUIREMENT_STATUS.UNCLEAR);

  const questions = prioritiseQuestions({
    unclearItems,
    missingEssentials: camrdResult.missingEssentials,
    conflicts,
    contextualisedMap,
    confirmedItems
  });

  // Steps 12-13: Deterministic Brief & Checklist Compilation
  const compiled = compileBrief({
    context: extraction.context,
    classifiedItems,
    missingEssentials: camrdResult.missingEssentials,
    questions,
    assumptionLedger: []
  });

  // Signal flags for UI banners
  const isLowSignal = confirmedItems.length === 0 && originalRequest.trim().length < 80;
  const coversEssentials =
    extraction.isProjectRequest &&
    camrdResult.missingEssentials.length <= 2 &&
    unclearItems.length === 0 &&
    confirmedItems.length > 0;

  stageTimings.totalMs = Date.now() - startedAt;

  return {
    analysisId,
    requestHash,
    originalRequest,
    mode: degradedMode ? 'degraded_rules_only' : 'ai_verified',
    provider: degradedMode ? 'rules_only' : activeProvider,
    degradedReason: degradedMode ? degradedReason || 'AI verification was unavailable.' : null,
    isProjectRequest: extraction.isProjectRequest,
    nonProjectReason: extraction.nonProjectReason || null,
    context: extraction.context,
    flags: {
      degradedMode,
      isLowSignal,
      coversEssentials
    },
    counts: {
      confirmed: confirmedItems.length,
      unclear: unclearItems.length,
      missing: camrdResult.missingEssentials.length,
      userConfirmed: 0,
      questions: questions.length
    },
    items: classifiedItems,
    conflicts,
    missingEssentials: camrdResult.missingEssentials,
    recommendedConsiderations: camrdResult.recommendedConsiderations,
    suggestions,
    questions,
    brief: compiled.briefSections,
    deliverablesChecklist: compiled.deliverablesChecklist,
    markdown: compiled.markdown,
    stageTimings
  };
}
