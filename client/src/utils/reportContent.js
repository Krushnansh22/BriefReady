/**
 * Shared report content builder for PDF, DOCX, and Markdown exports.
 *
 * The report is written as descriptive prose rather than a wall of tables. Each
 * section explains what is known, where the information came from, and what
 * still needs a decision, so a reader who has never seen the project can follow
 * it end to end. Every export surface uses this builder so the wording stays
 * identical across formats.
 */

import { buildExecutiveSummary, recomputeBriefState } from '../../../shared/briefState.js';
import {
  PROJECT_TYPE_LABELS,
  deriveProjectTitle,
  deriveProjectType,
  projectTypeLabel
} from '../../../shared/projectMeta.js';

const STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'are',
  'as',
  'at',
  'be',
  'by',
  'for',
  'from',
  'has',
  'have',
  'in',
  'into',
  'is',
  'it',
  'its',
  'of',
  'on',
  'or',
  'our',
  'that',
  'the',
  'their',
  'this',
  'to',
  'was',
  'we',
  'were',
  'will',
  'with',
  'you',
  'your'
]);

function clean(value, fallback = '') {
  return typeof value === 'string' && value.trim() ? value.trim() : fallback;
}

function sentence(value, fallback = '') {
  const text = clean(value, fallback);
  if (!text) return '';
  return /[.!?]$/.test(text) ? text : `${text}.`;
}

function humanize(value, fallback = 'Not stated') {
  const text = clean(value);
  if (!text) return fallback;
  return text.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function capitalize(value) {
  const text = clean(value);
  if (!text) return '';
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function addArticle(value) {
  const text = clean(value);
  if (!text) return '';
  return /^[aeiou]/i.test(text) ? `an ${text}` : `a ${text}`;
}

function joinWithAnd(items) {
  const list = (items || []).map((item) => clean(item)).filter(Boolean);
  if (list.length === 0) return '';
  if (list.length === 1) return list[0];
  if (list.length === 2) return `${list[0]} and ${list[1]}`;
  return `${list.slice(0, -1).join(', ')}, and ${list[list.length - 1]}`;
}

function formatDate(value) {
  if (!value) return 'Not recorded';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not recorded';
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
}

function trimTrailingStopWords(value) {
  const words = String(value || '').split(/\s+/).filter(Boolean);
  while (words.length > 1 && STOP_WORDS.has(words[words.length - 1].toLowerCase())) {
    words.pop();
  }
  return words.join(' ');
}

function shortTitle(value, maxLength = 48, maxWords = 6) {
  let text = String(value || '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^["'`]+|["'`]+$/g, '')
    .replace(/[.!?;:]+$/g, '')
    .trim();
  if (!text) return '';
  text = trimTrailingStopWords(text.split(/\s+/).slice(0, maxWords).join(' '));
  if (text.length > maxLength) {
    const clipped = text.slice(0, maxLength);
    const lastSpace = clipped.lastIndexOf(' ');
    text = trimTrailingStopWords(lastSpace > 0 ? clipped.slice(0, lastSpace) : clipped);
  }
  return text.trim();
}

/**
 * Older saved projects may still carry a long sentence generated before titles
 * were shortened. Prefer the short derived title in that case.
 */
function chooseTitle(result, userOverrides, meta) {
  const derived = deriveProjectTitle(result, userOverrides);
  if (clean(meta.projectTitle)) return clean(meta.projectTitle).slice(0, 200);
  const stored = shortTitle(clean(userOverrides.projectTitle));
  if (!stored) return derived;
  if (stored.split(/\s+/).length <= 6 && stored.length <= 48) return stored;
  return derived;
}

function makeOverviewParagraphs(data) {
  const paragraphs = [
    `This Project Report records the agreed scope, deliverables, and open decisions for ${data.title}. It is written for a reader who has not seen the original conversation, so every section explains what the client asked for, what the team has decided, and what still needs to be confirmed.`
  ];

  paragraphs.push(
    `The request is classified as ${addArticle(
      data.projectTypeLabel.toLowerCase()
    )} project covering ${data.domainsLabel}. The work is ${addArticle(
      data.projectShapeLabel.toLowerCase()
    )} with ${addArticle(data.deliveryModelLabel.toLowerCase())} delivery model. ${data.modeSentence}`
  );

  paragraphs.push(
    `The target deadline is recorded as ${data.targetDeadline}, and the budget as ${data.budget}. ${
      data.deadlineDecided
        ? 'The team confirmed the deadline.'
        : 'The deadline came from the client request and has not been re-confirmed by the team.'
    } ${
      data.budgetDecided
        ? 'The budget is part of the agreed commercial baseline.'
        : 'The budget should be validated before any estimate is committed.'
    }`
  );

  if (data.definitionOfDone && data.definitionOfDone !== 'To be confirmed') {
    paragraphs.push(
      `The project will be complete when ${sentence(
        data.definitionOfDone
      )} ${
        data.definitionOfDoneDecided
          ? 'The team confirmed this definition of done.'
          : 'This definition came from the client and still needs team agreement.'
      }`.trim()
    );
  } else {
    paragraphs.push(
      'No definition of done has been agreed yet. Before development starts, the client and team should agree on the concrete result, handover material, and acceptance criteria that will mark the project complete.'
    );
  }

  if (data.responsibilities.length > 0) {
    paragraphs.push(
      `Delivery responsibilities include ${joinWithAnd(
        data.responsibilities
      )}. These should be confirmed at kickoff so ownership is unambiguous.`
    );
  } else {
    paragraphs.push(
      'No delivery responsibilities have been assigned yet. The team should confirm who supplies content, design assets, accounts and access, testing, deployment, and post-launch support.'
    );
  }

  return paragraphs;
}

function makeScopeParagraphs(data) {
  const intro = [
    'This section records only requirements that the client stated directly. Verified client facts are kept separate from team decisions, so the reader can see exactly which statements are supported by the original request and which were added later.'
  ];
  const requirements = [];
  const exclusions = [];

  if (data.confirmed.length === 0) {
    requirements.push(
      'No requirements have been confirmed from the client wording yet. Until the open questions are answered, the scope should be treated as provisional and should not be used to sign off an estimate.'
    );
  } else {
    data.confirmed.forEach((item, index) => {
      const quote = item.quote ? ` Client evidence: "${item.quote}".` : '';
      requirements.push(
        `Confirmed requirement ${index + 1}: ${sentence(item.text)}${quote}`
      );
    });
  }

  if (data.exclusions.length === 0) {
    exclusions.push(
      'No explicit exclusions were stated by the client. The out-of-scope boundary should be confirmed before the estimate and delivery plan are finalised.'
    );
  } else {
    data.exclusions.forEach((item, index) => {
      const quote = item.quote ? ` Client evidence: "${item.quote}".` : '';
      exclusions.push(
        `Exclusion ${index + 1}: ${sentence(
          capitalize(item.text)
        )} It should not be planned or estimated as part of this engagement.${quote}`
      );
    });
  }

  return { intro, requirements, exclusions };
}

function makeDeliverableParagraphs(data) {
  const intro = [
    'The deliverable list separates items that are already supported by the client wording from items that still need confirmation. A confirmed deliverable can be planned and estimated; a pending item should not be treated as committed work until it is resolved.'
  ];
  const confirmed = [];
  const pending = [];

  if (data.checklist.confirmed.length === 0) {
    confirmed.push('No deliverables have been confirmed yet.');
  } else {
    data.checklist.confirmed.forEach((item, index) => {
      const quote = item.quote ? ` Client evidence: "${item.quote}".` : '';
      confirmed.push(
        `Deliverable ${index + 1}: ${sentence(capitalize(item.text))}${quote}`
      );
    });
  }

  if (data.checklist.pending.length === 0) {
    pending.push(
      'No deliverable clarifications are currently pending. The confirmed list above is the baseline for planning and estimation.'
    );
  } else {
    data.checklist.pending.forEach((item, index) => {
      pending.push(
        `Pending item ${index + 1}: ${sentence(
          capitalize(item.text)
        )} Confirm this before including it in committed scope.`
      );
    });
  }

  return { intro, confirmed, pending };
}

function makeTechnicalParagraphs(data) {
  const paragraphs = [
    `The analysis classified the project as ${addArticle(
      data.projectTypeLabel.toLowerCase()
    )} engagement across ${data.domainsLabel}, with ${addArticle(
      data.projectShapeLabel.toLowerCase()
    )} and ${addArticle(data.deliveryModelLabel.toLowerCase())} delivery approach. The notes below are planning considerations, not client commitments.`
  ];

  if (data.considerations.length === 0 && data.suggestions.length === 0) {
    paragraphs.push(
      'No additional technical considerations or suggested clarification topics were flagged for this project. The team should still review security, hosting, integrations, performance, accessibility, and handover requirements during planning.'
    );
    return paragraphs;
  }

  data.considerations.slice(0, 6).forEach((item) => {
    paragraphs.push(
      `${sentence(item.label)} ${sentence(item.why)} Review this during technical planning because it can affect scope, effort, or delivery risk.`
    );
  });

  data.suggestions.slice(0, 6).forEach((item) => {
    paragraphs.push(
      `Suggested clarification: ${sentence(item.title)} ${sentence(item.question)} ${sentence(
        item.why
      )}`
    );
  });

  return paragraphs;
}

function makeDecisionParagraphs(data) {
  const paragraphs = [
    'Team decisions are recorded separately from client facts. Each entry below explains what the team decided, why the decision was made, and when it was recorded, so the reasoning can be audited later.'
  ];

  if (data.ledger.length === 0) {
    paragraphs.push(
      'No team decisions have been recorded yet. Any value marked "To be confirmed" remains unresolved and should not be read as a client commitment.'
    );
    return paragraphs;
  }

  data.ledger.slice(0, 12).forEach((entry, index) => {
    const time = entry.timestamp ? ` on ${formatDate(entry.timestamp)}` : '';
    paragraphs.push(
      `Team decision ${index + 1}${time}: ${sentence(
        capitalize(entry.field)
      )} The agreed value is ${sentence(capitalize(entry.value))} Reason: ${sentence(
        capitalize(entry.reason)
      )}`.trim()
    );
  });

  return paragraphs;
}

function makeQuestionParagraphs(data) {
  const gaps = [
    `The brief currently records ${data.unclear.length} unclear requirement${
      data.unclear.length === 1 ? '' : 's'
    } and ${data.missing.length} unresolved essential decision${
      data.missing.length === 1 ? '' : 's'
    }. These items prevent the brief from being treated as fully verified.`
  ];
  const unclear = [];
  const missing = [];
  const questions = [];

  data.unclear.slice(0, 8).forEach((item, index) => {
    unclear.push(
      `Unclear item ${index + 1}: "${sentence(
        capitalize(item.text)
      )}" could not be verified. ${sentence(item.reason)}`
    );
  });
  if (data.unclear.length > 8) {
    unclear.push(`Plus ${data.unclear.length - 8} more unclear item(s) in the workspace.`);
  }

  data.missing.slice(0, 8).forEach((item, index) => {
    missing.push(
      `Missing decision ${index + 1}: ${capitalize(
        item.label
      )} has not been confirmed. ${sentence(item.why)}`
    );
  });
  if (data.missing.length > 8) {
    missing.push(`Plus ${data.missing.length - 8} more missing decision(s) in the workspace.`);
  }

  if (data.unclear.length === 0 && data.missing.length === 0) {
    unclear.push(
      'All essential items are resolved. No unresolved requirement or missing decision currently blocks the brief.'
    );
  }

  if (data.questions.length > 0) {
    questions.push(
      'These questions are ranked by how urgently they block a reliable brief.'
    );
    data.questions.slice(0, 8).forEach((question, index) => {
      questions.push(
        `Question ${index + 1} (${question.band || 'Unranked'}): ${sentence(
          question.question
        )} ${sentence(`Why it matters: ${question.why}`)}`
      );
    });
    if (data.questions.length > 8) {
      questions.push(`Plus ${data.questions.length - 8} more ranked question(s) in the workspace.`);
    }
  } else {
    questions.push(
      'No prioritised client questions are currently available. Any unresolved items above should still be clarified before work begins.'
    );
  }

  return { gaps, unclear, missing, questions };
}

export function buildReportData(result, userOverrides = {}, ledger = [], meta = {}) {
  const live = recomputeBriefState({ result, userOverrides, assumptionLedger: ledger });
  const title = chooseTitle(result, userOverrides, meta);
  const overview = live.brief?.overview || {};
  const responsibilities = (overview.responsibilities || [])
    .map((item) => clean(item?.value || item))
    .filter((value) => value && !/^to be confirmed$/i.test(value));
  const domains =
    Array.isArray(result?.context?.domains) && result.context.domains.length
      ? result.context.domains
      : ['general'];
  const domainsLabel = domains.map((domain) => humanize(domain)).join(', ');
  const projectType = deriveProjectType({
    domains,
    projectShape: result?.context?.projectShape,
    rawPrompt: result?.originalRequest
  });
  const projectTypeLabelValue =
    projectTypeLabel(meta.projectType || projectType) || PROJECT_TYPE_LABELS.general;
  const projectShapeLabel = humanize(result?.context?.projectShape, 'Not stated');
  const deliveryModelLabel = humanize(result?.context?.deliveryModel, 'Not stated');
  const targetDeadline = clean(overview.targetDeadline?.value, 'To be confirmed');
  const budget = clean(overview.budget?.value, 'To be confirmed');
  const definitionOfDone = clean(overview.definitionOfDone?.value, 'To be confirmed');
  const generatedAt = meta.generatedAt || new Date().toISOString();
  const versionNumber = Number(meta.version) || 1;
  const activeVersion = Array.isArray(meta.versions)
    ? meta.versions.find((version) => Number(version.version) === versionNumber)
    : null;
  const versionLabel =
    clean(meta.versionLabel) ||
    `Version ${versionNumber}${activeVersion?.label ? ` - ${activeVersion.label}` : ''}`;
  const reportTitle = `${title} - Project Report`;
  const clientName = clean(meta.clientName, 'Client');
  const mode = result?.flags?.degradedMode
    ? 'Rules-only verification'
    : 'AI-assisted verification';
  const modeSentence = result?.flags?.degradedMode
    ? 'The brief was prepared using rules-only verification, so every confirmed fact comes directly from the client wording and no model inference was used.'
    : 'The brief was prepared using AI-assisted verification, where every confirmed fact is checked against the client wording and team decisions are labelled separately.';
  const questionsSource = Array.isArray(meta.questions) ? meta.questions : live.questions;
  const executiveSummary = buildExecutiveSummary({
    result,
    live,
    userOverrides,
    assumptionLedger: ledger,
    projectTitle: title,
    questions: questionsSource
  });

  const data = {
    title,
    reportTitle,
    executiveSummary,
    clientName,
    preparedBy: clean(meta.preparedBy),
    overview,
    generatedAt,
    generatedLabel: formatDate(generatedAt),
    versionNumber,
    versionLabel,
    mode,
    modeSentence,
    domains,
    domainsLabel,
    projectType,
    projectTypeLabel: projectTypeLabelValue,
    projectShape: clean(result?.context?.projectShape, 'unknown'),
    projectShapeLabel,
    deliveryModel: clean(result?.context?.deliveryModel, 'unknown'),
    deliveryModelLabel,
    responsibilities,
    targetDeadline,
    deadlineDecided: Boolean(userOverrides.targetDeadline),
    budget,
    budgetDecided: Boolean(userOverrides.budget),
    definitionOfDone,
    definitionOfDoneDecided: Boolean(userOverrides.definitionOfDone),
    confirmed: live.confirmedItems
      .filter((item) => !item.isExclusion && item.category !== 'exclusion')
      .map((item) => ({ id: item.id, text: item.description, quote: item.evidence?.quote || '' })),
    exclusions: live.confirmedItems
      .filter((item) => item.isExclusion || item.category === 'exclusion')
      .map((item) => ({ id: item.id, text: item.description, quote: item.evidence?.quote || '' })),
    userConfirmed: live.userConfirmedItems.map((item) => ({
      id: item.id,
      text: item.description,
      reason: item.reasonText || ''
    })),
    unclear: live.unclearItems.map((item) => ({
      id: item.id,
      text: item.description,
      reason: item.reasonText || ''
    })),
    missing: live.unresolvedMissing.map((gap) => ({
      id: gap.id,
      label: gap.label,
      why: gap.whyItMatters || ''
    })),
    resolvedMissing: live.resolvedMissing.map((gap) => gap.label),
    verifiedDeliverables: live.deliverablesChecklist?.confirmed || [],
    provisionalDeliverables: live.deliverablesChecklist?.provisional || [],
    checklist: {
      confirmed: [
        ...(live.deliverablesChecklist?.confirmed || []),
        ...live.userConfirmedItems.map((item) => ({ id: item.id, text: item.description }))
      ],
      pending: [
        ...(live.deliverablesChecklist?.provisional || []),
        ...live.unresolvedMissing.map((gap) => ({
          id: gap.id,
          text: `Resolve: ${gap.label} (To be confirmed)`
        }))
      ]
    },
    considerations: (Array.isArray(result?.recommendedConsiderations)
      ? result.recommendedConsiderations
      : []
    ).map((item) => ({
      label: item.label || 'Consideration',
      why: item.whyItMatters || ''
    })),
    suggestions: (Array.isArray(result?.suggestions) ? result.suggestions : []).map((item) => ({
      title: item.title || 'Suggested topic',
      question: item.question || '',
      why: item.whyItMatters || ''
    })),
    questions: questionsSource.map((question, index) => ({
      id: question.displayId || question.id || index + 1,
      band: question.priorityBand || question.band,
      question: question.question,
      why: question.whyItMatters || question.why
    })),
    ledger: (ledger || []).map((entry) => ({
      source: entry.source || '',
      field: entry.field || '',
      value: entry.value || '',
      reason: entry.reason || '',
      timestamp: entry.timestamp || ''
    })),
    counts: live.counts
  };

  data.cover = {
    title,
    reportTitle,
    clientName,
    preparedBy: data.preparedBy,
    versionLabel,
    generatedLabel: data.generatedLabel,
    projectTypeLabel: data.projectTypeLabel,
    domainsLabel,
    targetDeadline,
    budget,
    definitionOfDone,
    mode,
    statusLine: `${Number(data.counts.confirmed || 0)} confirmed · ${Number(data.counts.unclear || 0)} unclear · ${Number(data.counts.missing || 0)} missing · ${Number(data.counts.questions || 0)} open questions`
  };

  const scope = makeScopeParagraphs(data);
  const deliverables = makeDeliverableParagraphs(data);
  const gaps = makeQuestionParagraphs(data);

  data.sections = [
    {
      id: 'overview',
      title: 'Project Overview',
      blocks: [
        { heading: 'Executive Summary', paragraphs: [executiveSummary] },
        { paragraphs: makeOverviewParagraphs(data) }
      ]
    },
    {
      id: 'scope',
      title: 'Objectives and Scope',
      blocks: [
        { paragraphs: scope.intro },
        { heading: 'Confirmed requirements', paragraphs: scope.requirements },
        { heading: 'Confirmed exclusions', paragraphs: scope.exclusions }
      ]
    },
    {
      id: 'deliverables',
      title: 'Functional Requirements and Deliverables',
      blocks: [
        { paragraphs: deliverables.intro },
        { heading: 'Confirmed deliverables', paragraphs: deliverables.confirmed },
        { heading: 'Pending clarifications', paragraphs: deliverables.pending }
      ]
    },
    {
      id: 'technical',
      title: 'Technical Specifications and Considerations',
      blocks: [{ paragraphs: makeTechnicalParagraphs(data) }]
    },
    {
      id: 'decisions',
      title: 'Team Decisions and Assumption Ledger',
      blocks: [{ paragraphs: makeDecisionParagraphs(data) }]
    },
    {
      id: 'open',
      title: 'Open Questions and Unresolved Gaps',
      blocks: [
        { paragraphs: gaps.gaps },
        { heading: 'Unclear requirements', paragraphs: gaps.unclear },
        { heading: 'Missing essential decisions', paragraphs: gaps.missing },
        { heading: 'Prioritised questions for the client', paragraphs: gaps.questions }
      ]
    }
  ];

  const counts = data.counts || {};
  data.sections.push({
    id: 'control',
    title: 'Verification and Document Control',
    blocks: [
      {
        paragraphs: [
          `This report used ${mode} to validate the brief. Confirmed facts quote the client's original wording, while team decisions are labelled separately so the two are never confused.`,
          `The current brief records ${Number(counts.confirmed || 0)} confirmed requirement${
            Number(counts.confirmed || 0) === 1 ? '' : 's'
          }, ${Number(counts.unclear || 0)} unclear item${
            Number(counts.unclear || 0) === 1 ? '' : 's'
          }, ${Number(counts.missing || 0)} missing essential${
            Number(counts.missing || 0) === 1 ? '' : 's'
          }, and ${Number(counts.questions || 0)} open question${
            Number(counts.questions || 0) === 1 ? '' : 's'
          }.`,
          `This document was generated from ${versionLabel} by BriefReady on ${data.generatedLabel}. It reflects the workspace at the time of export; later changes in the workspace will not appear here until a new export is generated.`
        ]
      }
    ]
  });

  // Keep a flat narrative map for callers that only need plain paragraphs.
  data.narratives = data.sections.reduce((accumulator, section) => {
    accumulator[section.id] = section.blocks.flatMap((block) => block.paragraphs);
    return accumulator;
  }, {});

  return data;
}

export function safeReportFilename(title) {
  return (
    clean(title, 'Project Report')
      .replace(/[^a-z0-9]+/gi, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'Project-Report'
  );
}

/**
 * Render the report as Markdown. Used by the in-app compiled brief and the
 * Markdown download so all three formats share the same content.
 */
export function reportToMarkdown(data) {
  const lines = [];
  const cover = data.cover || {};
  lines.push(`# ${data.reportTitle}`);
  lines.push('');
  lines.push('**BriefReady**');
  lines.push('');
  lines.push('## Project details');
  lines.push('');
  lines.push(`- **Project:** ${data.title}`);
  lines.push(`- **Client:** ${data.clientName}`);
  if (data.preparedBy) lines.push(`- **Prepared by:** ${data.preparedBy}`);
  lines.push(`- **Project type:** ${data.projectTypeLabel}`);
  lines.push(`- **Domains:** ${data.domainsLabel}`);
  lines.push(`- **Version:** ${data.versionLabel}`);
  lines.push(`- **Prepared:** ${data.generatedLabel}`);
  lines.push(`- **Target deadline:** ${data.targetDeadline}`);
  lines.push(`- **Budget:** ${data.budget}`);
  lines.push(`- **Verification:** ${data.mode}`);
  if (cover.statusLine) lines.push(`- **Status:** ${cover.statusLine}`);
  lines.push('');
  lines.push('---');
  lines.push('');

  data.sections.forEach((section, index) => {
    lines.push(`## ${index + 1}. ${section.title}`);
    lines.push('');
    section.blocks.forEach((block) => {
      if (block.heading) {
        lines.push(`### ${block.heading}`);
        lines.push('');
      }
      block.paragraphs.forEach((paragraph) => {
        lines.push(paragraph);
        lines.push('');
      });
    });
  });

  return `${lines.join('\n').trim()}\n`;
}
