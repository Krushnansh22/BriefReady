/**
 * Client-side helpers for compiling a Standard Client-Ready Project Brief Document,
 * Deliverables Checklist (What is Confirmed vs. What Needs to Be Done),
 * and clean clipboard formatting.
 */

export function deriveProjectTitle(result, userOverrides = {}) {
  if (userOverrides.projectTitle) return userOverrides.projectTitle;
  const domains = (result?.context?.domains || ['general']).join(' / ').toUpperCase();
  const shape = (result?.context?.projectShape || 'project').replace(/_/g, ' ');
  return `${domains} — ${shape.charAt(0).toUpperCase() + shape.slice(1)} Project Brief`;
}

export function buildClientBriefMarkdown(result, userOverrides = {}, ledger = [], questionsOverride = null) {
  if (!result) return '';

  const title = deriveProjectTitle(result, userOverrides);
  const confirmed = result.items.filter(
    (i) => i.status === 'confirmed' && !i.isExclusion && i.category !== 'exclusion'
  );
  const exclusions = result.items.filter(
    (i) => i.status === 'confirmed' && (i.isExclusion || i.category === 'exclusion')
  );
  const unclear = result.items.filter((i) => i.status === 'unclear');
  const userConfirmed = result.items.filter((i) => i.status === 'user_confirmed');
  const unresolvedMissing = result.missingEssentials.filter(
    (m) => !ledger.some((l) => l.resolvedId === m.id)
  );

  const deadlineVal =
    userOverrides.targetDeadline || result.brief?.overview?.targetDeadline?.value || 'To be confirmed';
  const budgetVal =
    userOverrides.budget || result.brief?.overview?.budget?.value || 'To be confirmed';
  const dodVal = userOverrides.definitionOfDone || 'To be confirmed';
  const responsibilities = result.brief?.overview?.responsibilities || [
    { value: 'To be confirmed', status: 'tbc' }
  ];

  const lines = [];
  lines.push(`# ${title}`);
  lines.push('*Status: Draft for Client Review — Generated strictly from client request without invented assumptions.*');
  lines.push('');

  lines.push('## 1. Project Overview & Parameters');
  lines.push(`- **Project Title:** ${title}`);
  lines.push(`- **Domains:** ${(result.context?.domains || ['general']).join(', ')}`);
  lines.push(`- **Project Type:** ${(result.context?.projectShape || 'unknown').replace(/_/g, ' ')}`);
  lines.push(`- **Target Deadline:** ${deadlineVal}${userOverrides.targetDeadline ? ' *(You decided this)*' : ''}`);
  lines.push(`- **Budget:** ${budgetVal}${userOverrides.budget ? ' *(You decided this)*' : ''}`);
  lines.push(
    `- **Responsibilities:** ${responsibilities.map((r) => r.value).join('; ')}`
  );
  lines.push(`- **Definition of Done / Acceptance Criteria:** ${dodVal}${userOverrides.definitionOfDone ? ' *(You decided this)*' : ''}`);
  lines.push('');

  lines.push('## 2. Confirmed Requirements (Client Wrote)');
  if (confirmed.length === 0) {
    lines.push('- *None confirmed verbatim yet — see Section 5 & Section 6 below.*');
  } else {
    for (const item of confirmed) {
      lines.push(`- **[${item.id}]** ${item.description} *(Client wrote: "${item.evidence?.quote || ''}")*`);
    }
  }
  lines.push('');

  if (exclusions.length > 0) {
    lines.push('## 3. Confirmed Exclusions (Out of Scope)');
    for (const ex of exclusions) {
      lines.push(`- **[${ex.id}]** ${ex.description} *(Client wrote: "${ex.evidence?.quote || ''}")*`);
    }
    lines.push('');
  }

  lines.push('## 4. Deliverables Checklist (Confirmed vs. Needs to Be Done)');
  const confDeliv = result.deliverablesChecklist?.confirmed || [];
  const provDeliv = result.deliverablesChecklist?.provisional || [];
  lines.push('### What Is Confirmed / Ready');
  if (confDeliv.length === 0 && userConfirmed.length === 0) {
    lines.push('- [ ] No deliverables confirmed verbatim yet');
  } else {
    for (const d of confDeliv) {
      lines.push(`- [x] ${d.text} *(Confirmed: "${d.quote}")*`);
    }
    for (const u of userConfirmed) {
      lines.push(`- [x] ${u.description} *(You decided this)*`);
    }
  }
  lines.push('');
  lines.push('### What Needs to Be Done / Clarified');
  if (provDeliv.length === 0 && unresolvedMissing.length === 0) {
    lines.push('- *No pending deliverable clarifications.*');
  } else {
    for (const p of provDeliv) {
      lines.push(`- [ ] ${p.text}`);
    }
    for (const m of unresolvedMissing) {
      lines.push(`- [ ] Resolve missing decision: ${m.label} (**To be confirmed**)`);
    }
  }
  lines.push('');

  lines.push('## 5. Unresolved & Missing Decisions (To Be Confirmed)');
  if (unclear.length === 0 && unresolvedMissing.length === 0) {
    lines.push('- *All essential items resolved.*');
  } else {
    for (const u of unclear) {
      lines.push(`- **[Unclear]** ${u.description} — *${u.reasonText}*`);
    }
    for (const m of unresolvedMissing) {
      lines.push(`- **[Missing]** ${m.label}: **To be confirmed** *(${m.whyItMatters})*`);
    }
  }
  lines.push('');

  lines.push('## 6. Potential Questions for the Client');
  const questions = Array.isArray(questionsOverride) ? questionsOverride : result.questions || [];
  if (!questions || questions.length === 0) {
    lines.push('- *No client questions needed — essentials are covered.*');
  } else {
    for (const q of questions) {
      lines.push(`${q.rank}. **[${q.priorityBand}]** ${q.question} *(${q.whyItMatters})*`);
    }
  }
  lines.push('');

  if (ledger.length > 0) {
    lines.push('## 7. Assumption Ledger (You Decided This)');
    for (const entry of ledger) {
      lines.push(
        `- **${entry.field}:** ${entry.value} *(Reason: ${entry.reason} | ${entry.timestamp})*`
      );
    }
    lines.push('');
  }

  return lines.join('\n');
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
