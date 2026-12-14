/**
 * Client-side helpers for compiling a Standard Client-Ready Project Brief
 * Document driven by the shared report builder, plus clean clipboard
 * formatting for questions.
 */

import { deriveProjectTitle } from '../../../shared/projectMeta.js';
import { buildReportData, reportToMarkdown } from './reportContent.js';

export { deriveProjectTitle };

export function buildClientBriefMarkdown(
  result,
  userOverrides = {},
  ledger = [],
  questionsOverride = null,
  meta = {}
) {
  if (!result) return '';
  const data = buildReportData(result, userOverrides, ledger, {
    ...meta,
    questions: Array.isArray(questionsOverride) ? questionsOverride : meta.questions
  });
  return reportToMarkdown(data);
}

export function buildQuestionsCopyText(questions = []) {
  if (!questions.length) return 'No client questions needed — this request covers the essentials.';
  const lines = ['Hi! Before we lock in the quote and start, could you clarify a few quick points?', ''];
  for (const q of questions) {
    lines.push(`${q.rank}. ${q.question}`);
    lines.push(`   Why it matters: ${q.whyItMatters}`);
  }
  return lines.join('\n');
}
