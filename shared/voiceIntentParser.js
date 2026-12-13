/**
 * Deterministic voice intent parsing for hands-free brief guidance.
 *
 * The parser runs entirely offline. It recognises a small, explicit command
 * vocabulary (open-work read-back, field updates, navigation) and falls back to
 * "answer the active question" inside the question walkthrough. No utterance is
 * ever promoted to client authority; callers must record every parsed action in
 * the Assumption Ledger.
 */

import nlp from 'compromise';

export const VOICE_INTENTS = Object.freeze({
  ASK_OPEN: 'ASK_OPEN',
  UPDATE_FIELD: 'UPDATE_FIELD',
  ANSWER_QUESTION: 'ANSWER_QUESTION',
  NEXT_QUESTION: 'NEXT_QUESTION',
  SKIP_QUESTION: 'SKIP_QUESTION',
  STOP_SPEAKING: 'STOP_SPEAKING',
  UNKNOWN: 'UNKNOWN'
});

export const VOICE_FIELD_LABELS = Object.freeze({
  projectTitle: 'Project Title',
  targetDeadline: 'Target Deadline',
  budget: 'Budget',
  definitionOfDone: 'Definition of Done'
});

const ASK_OPEN_PATTERNS = [
  /\bwhat(?:'s| is| are)?\s+(?:still\s+)?(?:open|left|remaining|missing|outstanding)\b/i,
  /\bwhat\s+do\s+(?:we|i)\s+(?:still\s+)?need\b/i,
  /\bwhat\s+(?:needs?|must)\s+(?:to\s+be\s+)?(?:clarified|confirmed|decided)\b/i,
  /\b(?:read|tell|give|show)\s+(?:me\s+)?(?:the\s+)?(?:open|outstanding|remaining|unresolved)?\s*questions?\b/i,
  /\bopen\s+questions?\b/i,
  /\b(?:summari[sz]e|summary\s+of)\s+(?:the\s+)?(?:gaps?|status|open\s+work)\b/i,
  /\bwhat\s+(?:is|isn't|is\s+not)\s+(?:confirmed|clear)\b/i,
  /\bstatus\s+(?:report|update)\b/i
];

const STOP_SPEAKING_PATTERNS = [/\b(?:stop|quiet|silence|mute)\b.*\b(?:speaking|talking|reading|voice)\b/i, /^stop$/i];
const SKIP_PATTERNS = [
  /^skip(?: this)?(?: question)?$/i,
  /^pass$/i,
  /\bskip\s+(?:this|the)\s+question\b/i,
  /\b(?:i\s+)?(?:don't|do not)\s+know(?: yet)?\b/i,
  /\bnot\s+sure\s+yet\b/i
];
const NEXT_PATTERNS = [/^next(?: question)?$/i, /^continue$/i, /^go on$/i, /\bnext question\b/i];

const UPDATE_PATTERNS = [
  {
    field: 'budget',
    patterns: [
      /\b(?:set|change|update|make|put)\s+(?:the\s+)?budget\s+(?:to|at|as)\s+(.+)$/i,
      /\bbudget\s+(?:is|should\s+be|will\s+be)\s+(.+)$/i
    ]
  },
  {
    field: 'targetDeadline',
    patterns: [
      /\b(?:set|change|update|move|make|put)\s+(?:the\s+)?(?:deadline|target\s+date|launch\s+date|timeline)\s+(?:to|at|as|for)\s+(.+)$/i,
      /\b(?:deadline|target\s+date|launch\s+date|timeline)\s+(?:is|should\s+be|will\s+be)\s+(.+)$/i
    ]
  },
  {
    field: 'projectTitle',
    patterns: [
      /\b(?:rename|call|name)\s+(?:the\s+)?(?:project|brief|site|website)\s+(?:to|as)\s+(.+)$/i,
      /\b(?:project|brief)\s+(?:title|name)\s+(?:is|should\s+be)\s+(.+)$/i
    ]
  },
  {
    field: 'definitionOfDone',
    patterns: [
      /\b(?:set|change|update|make)\s+(?:the\s+)?(?:definition\s+of\s+done|done\s+definition|acceptance\s+criteria)\s+(?:to|as)\s+(.+)$/i,
      /\b(?:definition\s+of\s+done|done\s+when|we\s+are\s+done\s+when)\s+(?:is\s+)?(.+)$/i
    ]
  }
];

function cleanUtterance(value) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

function tidyValue(value) {
  let cleaned = cleanUtterance(value)
    .replace(/^(?:to|at|as|for|is|should\s+be|will\s+be)\s+/i, '')
    .replace(/[.!?,;:]+$/g, '')
    .trim();
  // Normalise a leading "the " only when it is not part of a proper noun phrase
  cleaned = cleaned.replace(/^the\s+budget\s+/i, '');
  return cleaned;
}

function normaliseBudget(value) {
  const cleaned = tidyValue(value);
  if (!cleaned) return '';
  const money = nlp(cleaned).money().out('text');
  if (money) return tidyValue(money);
  const numbers = nlp(cleaned).numbers().out('text');
  if (numbers && /\d/.test(numbers)) return tidyValue(cleaned);
  return cleaned;
}

function normaliseDeadline(value) {
  const cleaned = tidyValue(value);
  if (!cleaned) return '';
  const date = nlp(cleaned).match('#Date').out('text');
  return tidiedDate(date) || cleaned;
}

function tidiedDate(date) {
  const cleaned = tidyValue(date);
  if (!cleaned) return '';
  return cleaned;
}

function firstMatch(patterns, text) {
  for (const pattern of patterns) {
    const match = pattern.exec(text);
    if (match) return match;
  }
  return null;
}

function extractUpdate(utterance) {
  for (const rule of UPDATE_PATTERNS) {
    for (const pattern of rule.patterns) {
      const match = pattern.exec(utterance);
      if (!match) continue;
      const rawValue = match[1] || '';
      const value =
        rule.field === 'budget'
          ? normaliseBudget(rawValue)
          : rule.field === 'targetDeadline'
            ? normaliseDeadline(rawValue)
            : tidyValue(rawValue);
      if (!value) continue;
      return {
        field: rule.field,
        label: VOICE_FIELD_LABELS[rule.field],
        value
      };
    }
  }
  return null;
}

/**
 * Parse a single spoken utterance.
 *
 * @param {string} utterance raw speech transcript
 * @param {object} [options]
 * @param {'command'|'answer'} [options.mode] command mode or guided-dictation mode
 * @param {object|null} [options.activeQuestion] current wizard/inline question
 * @returns {{intent: string, confidence: number, field?: string, label?: string, value?: string, answer?: string, reason?: string, questionId?: string}}
 */
export function parseVoiceIntent(utterance, { mode = 'command', activeQuestion = null } = {}) {
  const text = cleanUtterance(utterance);
  if (!text) {
    return { intent: VOICE_INTENTS.UNKNOWN, confidence: 0 };
  }

  if (firstMatch(STOP_SPEAKING_PATTERNS, text)) {
    return { intent: VOICE_INTENTS.STOP_SPEAKING, confidence: 0.9 };
  }

  if (firstMatch(ASK_OPEN_PATTERNS, text)) {
    return { intent: VOICE_INTENTS.ASK_OPEN, confidence: 0.92 };
  }

  const update = extractUpdate(text);
  if (update) {
    return {
      intent: VOICE_INTENTS.UPDATE_FIELD,
      confidence: 0.9,
      field: update.field,
      label: update.label,
      value: update.value,
      reason: `Voice update: ${update.label} set to “${update.value}”`
    };
  }

  if (firstMatch(SKIP_PATTERNS, text)) {
    return {
      intent: VOICE_INTENTS.SKIP_QUESTION,
      confidence: 0.85,
      questionId: activeQuestion?.id || null
    };
  }

  if (firstMatch(NEXT_PATTERNS, text)) {
    return {
      intent: VOICE_INTENTS.NEXT_QUESTION,
      confidence: 0.8,
      questionId: activeQuestion?.id || null
    };
  }

  if (mode === 'answer' || activeQuestion) {
    const answer = tidyValue(text);
    if (answer.length >= 2) {
      return {
        intent: VOICE_INTENTS.ANSWER_QUESTION,
        confidence: activeQuestion ? 0.7 : 0.55,
        answer,
        questionId: activeQuestion?.id || null,
        reason: activeQuestion ? 'Voice note recorded during walkthrough' : 'Voice note'
      };
    }
  }

  return { intent: VOICE_INTENTS.UNKNOWN, confidence: 0 };
}

function listPhrase(items, max = 3) {
  const names = items.slice(0, max).map((item) => item.description || item.label || item.text || '');
  const filtered = names.filter(Boolean);
  if (filtered.length === 0) return '';
  if (filtered.length === 1) return filtered[0];
  if (filtered.length === 2) return `${filtered[0]} and ${filtered[1]}`;
  return `${filtered.slice(0, -1).join(', ')}, and ${filtered[filtered.length - 1]}`;
}

/**
 * Build a short spoken status summary from the live workspace state.
 */
export function buildSpokenStatus({ counts, confirmedItems = [], unclearItems = [], unresolvedMissing = [], questions = [] }) {
  const parts = [];
  parts.push(
    `${counts?.confirmed ?? confirmedItems.length} confirmed, ${counts?.userConfirmed ?? 0} team-decided, ${counts?.missing ?? unresolvedMissing.length} still missing, and ${counts?.unclear ?? unclearItems.length} unclear.`
  );

  if (unresolvedMissing.length > 0) {
    parts.push(`Missing decisions: ${listPhrase(unresolvedMissing, 3)}.`);
  }
  if (unclearItems.length > 0) {
    parts.push(`Unclear items: ${listPhrase(unclearItems, 3)}.`);
  }
  if (questions.length > 0) {
    parts.push(`Top question: ${questions[0].question}`);
    parts.push(`There ${questions.length === 1 ? 'is' : 'are'} ${questions.length} open question${questions.length === 1 ? '' : 's'}.`);
  } else {
    parts.push('No open questions remain.');
  }
  return parts.join(' ');
}
