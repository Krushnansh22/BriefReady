/**
 * Shared project metadata for history, filtering, and the workspace header.
 *
 * These helpers are deterministic and dependency-free so the server, the
 * browser, and tests derive the same project type, status, tags, and version
 * label from a saved record or a live analysis.
 */

export const PROJECT_TYPES = Object.freeze([
  'website',
  'mobile_app',
  'ui_ux_design',
  'api_backend',
  'ai_ml',
  'general'
]);

export const PROJECT_TYPE_LABELS = Object.freeze({
  website: 'Website',
  mobile_app: 'Mobile App',
  ui_ux_design: 'UI/UX Design',
  api_backend: 'API / Backend',
  ai_ml: 'AI / ML',
  general: 'General Project'
});

export const PROJECT_STATUSES = Object.freeze(['draft', 'in_review', 'shared', 'archived']);

export const PROJECT_STATUS_LABELS = Object.freeze({
  draft: 'Draft',
  in_review: 'In review',
  shared: 'Shared',
  archived: 'Archived'
});

const DESIGN_ONLY_PATTERNS = [
  /\bfigma\b/i,
  /\bwireframe/i,
  /\bui\s*\/?\s*ux\b/i,
  /\bdesign\s*system\b/i,
  /\bbrand\s*(identity|kit|guidelines?)\b/i,
  /\bprototype\b/i,
  /\bhigh[- ]fidelity\b/i
];

const TYPE_PATTERNS = [
  { type: 'mobile_app', patterns: [/\bmobile\s*app\b/i, /\bios\b/i, /\bandroid\b/i, /\breact\s*native\b/i, /\bflutter\b/i] },
  { type: 'api_backend', patterns: [/\bapi\b/i, /\bbackend\b/i, /\bmicroservices?\b/i, /\bdatabase\b/i, /\bserver[- ]side\b/i] },
  { type: 'ai_ml', patterns: [/\bai\b/i, /\bml\b/i, /\bllm\b/i, /\bmachine\s+learning\b/i, /\bchatbot\b/i, /\bmodel\b/i] },
  { type: 'website', patterns: [/\bwebsite\b/i, /\bweb\s*app\b/i, /\blanding\s*page\b/i, /\bhome\s*page\b/i, /\bweb\s*site\b/i] }
];

export function normalizeProjectType(value) {
  const clean = String(value || '').trim().toLowerCase();
  if (PROJECT_TYPES.includes(clean)) return clean;
  const byLabel = Object.entries(PROJECT_TYPE_LABELS).find(
    ([, label]) => label.toLowerCase() === clean
  );
  return byLabel ? byLabel[0] : 'general';
}

export function normalizeProjectStatus(value) {
  const clean = String(value || '').trim().toLowerCase();
  if (PROJECT_STATUSES.includes(clean)) return clean;
  const byLabel = Object.entries(PROJECT_STATUS_LABELS).find(
    ([, label]) => label.toLowerCase() === clean
  );
  return byLabel ? byLabel[0] : 'draft';
}

export function projectTypeLabel(value) {
  return PROJECT_TYPE_LABELS[normalizeProjectType(value)] || PROJECT_TYPE_LABELS.general;
}

export function projectStatusLabel(value) {
  return PROJECT_STATUS_LABELS[normalizeProjectStatus(value)] || PROJECT_STATUS_LABELS.draft;
}

/**
 * Public, human-readable project identifier used in the project directory and
 * workspace header. New records get a generated id; older records fall back to
 * a stable derivation from the stored document id.
 */
export function projectPublicId(record = {}) {
  const explicit = String(record.publicId || '').trim();
  if (explicit) return explicit;
  const source = String(record._id || record.id || '').replace(/[^a-zA-Z0-9]/g, '');
  return source ? `BR-${source.slice(-6).toUpperCase()}` : 'BR-UNASSIGNED';
}

/**
 * Map analysis context to one stable project type. Domains win over raw prompt
 * text so an explicit model classification is not overridden by a stray word.
 */
export function deriveProjectType({ domains = [], projectShape = '', rawPrompt = '' } = {}) {
  const list = Array.isArray(domains) ? domains.map((d) => String(d).toLowerCase()) : [];
  if (list.includes('web')) return 'website';
  if (list.includes('mobile')) return 'mobile_app';
  if (list.includes('software_api')) return 'api_backend';
  if (list.includes('ai_ml')) return 'ai_ml';
  if (list.includes('design')) {
    const hasBuildDomain = list.some((d) => ['web', 'mobile', 'software_api', 'ai_ml'].includes(d));
    if (!hasBuildDomain) return 'ui_ux_design';
  }

  for (const entry of TYPE_PATTERNS) {
    if (entry.patterns.some((pattern) => pattern.test(rawPrompt))) return entry.type;
  }
  if (DESIGN_ONLY_PATTERNS.some((pattern) => pattern.test(rawPrompt))) return 'ui_ux_design';
  if (String(projectShape || '').toLowerCase() === 'redesign') return 'website';
  return 'general';
}

export function deriveProjectStatus({ archived = false, shareEnabled = false, explicitStatus = '' } = {}) {
  if (archived) return 'archived';
  if (shareEnabled) return 'shared';
  const status = normalizeProjectStatus(explicitStatus);
  return status === 'shared' ? 'draft' : status;
}

export function formatVersionTag(version, label = '') {
  const number = Number(version) || 1;
  const cleanLabel = String(label || '').trim().slice(0, 80);
  return cleanLabel ? `v${number} · ${cleanLabel}` : `v${number}`;
}

export function normalizeTags(tags = [], max = 8) {
  if (!Array.isArray(tags)) return [];
  const seen = new Set();
  const clean = [];
  for (const tag of tags) {
    const value = String(tag || '').trim().slice(0, 32);
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    clean.push(value);
    if (clean.length >= max) break;
  }
  return clean;
}

export function deriveProjectSummary(record = {}) {
  const projectType = normalizeProjectType(
    record.projectType ||
      deriveProjectType({
        domains: record.domains,
        projectShape: record.snapshot?.context?.projectShape,
        rawPrompt: record.rawPrompt
      })
  );
  const projectStatus = deriveProjectStatus({
    archived: record.archived === true,
    shareEnabled: record.shareEnabled === true,
    explicitStatus: record.projectStatus
  });
  const currentVersion = Number(record.currentVersion) || 1;
  const versionLabel = String(record.versionLabel || '').slice(0, 80);

  return {
    publicId: projectPublicId(record),
    projectType,
    projectTypeLabel: projectTypeLabel(projectType),
    projectStatus,
    projectStatusLabel: projectStatusLabel(projectStatus),
    versionTag: formatVersionTag(currentVersion, versionLabel),
    versionLabel,
    tags: normalizeTags(record.tags),
    openCount:
      Number(record.counts?.missing || 0) + Number(record.counts?.unclear || 0)
  };
}

const FILLER_PREFIXES = [
  /^hi[!,.\s]+/i,
  /^hello[!,.\s]+/i,
  /^hey[!,.\s]+/i,
  /^we (?:need|want|would like|are looking for|require)\s+/i,
  /^i (?:need|want|would like|require)\s+/i,
  /^(?:please|kindly)\s+/i
];

const TITLE_STOP_WORDS = new Set([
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

const TYPE_WORD_PATTERN = /(?:website|web|app|application|mobile|platform|software|api|backend|design|site|ui|ux)/i;

function titleCase(value) {
  return String(value || '')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => {
      if (/^(?:and|or|for|the|a|an|of|to|in|on|with)$/i.test(word) && word !== '') {
        return word.toLowerCase();
      }
      return word.charAt(0).toUpperCase() + word.slice(1);
    })
    .join(' ');
}

function extractBrandName(text) {
  const source = String(text || '');
  const called = /\b(?:called|named)\s+["“']?([A-Z][A-Za-z0-9&'’.-]*(?:\s+(?:&|and)?\s*[A-Z][A-Za-z0-9&'’.-]*){0,4})/.exec(source);
  if (called?.[1]) return called[1].trim();
  const forBrand = /\bfor\s+(?:our\s+|the\s+)?(?:[a-z][a-z\s]*,\s*)?([A-Z][A-Za-z0-9&'’.-]*(?:\s+(?:&|and)?\s*[A-Z][A-Za-z0-9&'’.-]*){0,4})/.exec(source);
  if (forBrand?.[1]) return forBrand[1].trim();
  return '';
}

function stripLeadingFiller(value) {
  let text = String(value || '').trim();
  let changed = true;
  while (changed) {
    changed = false;
    for (const filler of FILLER_PREFIXES) {
      if (filler.test(text)) {
        text = text.replace(filler, '');
        changed = true;
      }
    }
    const audit = /^(?:a|an|the|very|really|quite|highly|extremely)\s+/i.exec(text);
    if (audit) {
      text = text.slice(audit[0].length);
      changed = true;
    }
    const softStart = /^(?:the|this)\s+(?:app|website|site|project|platform|product)\s+(?:must|should|needs? to)\s+(?:have|be|include|support)\s+/i.exec(
      text
    );
    if (softStart) {
      text = text.slice(softStart[0].length);
      changed = true;
    }
    const modal = /^(?:must|should|shall)\s+(?:have|be|include|support)\s+/i.exec(text);
    if (modal) {
      text = text.slice(modal[0].length);
      changed = true;
    }
  }
  return text.trim();
}

/**
 * Turn a sentence into a short, readable project title. The result is capped at
 * a few words so a saved project name never becomes a truncated sentence.
 */
function conciseSubject(value, maxWords = 4, maxLength = 44) {
  const firstClause = String(value || '').split(/[.;!?\n]/)[0];
  const beforePreposition = firstClause.split(
    /\s+(?:with|that|which|who|where|using|including|and|or|for|to|of|in|on|at|by)\s+/i
  )[0];
  let text = stripLeadingFiller(beforePreposition)
    .replace(/[,\s]+$/g, '')
    .replace(/[^A-Za-z0-9\s'&-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return '';

  const words = text
    .split(/\s+/)
    .filter((word) => !TITLE_STOP_WORDS.has(word.toLowerCase()))
    .slice(0, maxWords);
  while (words.length > 1 && TITLE_STOP_WORDS.has(words[words.length - 1].toLowerCase())) {
    words.pop();
  }

  // Drop repeated words so a title never reads like "Minimal UI ... UI".
  const seen = new Set();
  const deduped = [];
  for (const word of words) {
    const key = word.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!key || seen.has(key)) continue;
    seen.add(key);
    deduped.push(word);
  }

  text = deduped.join(' ');
  if (text.length > maxLength) {
    const clipped = text.slice(0, maxLength);
    const lastSpace = clipped.lastIndexOf(' ');
    text = (lastSpace > 12 ? clipped.slice(0, lastSpace) : clipped).trim();
  }
  return titleCase(text);
}

/**
 * Derive a meaningful, short project title without inventing facts. An explicit
 * title always wins; otherwise use a client-stated brand name, then a concise
 * subject from the request, and only then a type-based fallback.
 */
export function deriveProjectTitle(result, userOverrides = {}) {
  if (userOverrides?.projectTitle) return userOverrides.projectTitle;
  const type = deriveProjectType({
    domains: result?.context?.domains,
    projectShape: result?.context?.projectShape,
    rawPrompt: result?.originalRequest
  });
  const typeLabel = PROJECT_TYPE_LABELS[type] || PROJECT_TYPE_LABELS.general;
  const source = String(result?.originalRequest || '');

  const brand = extractBrandName(source);
  if (brand) return type === 'general' ? brand : `${brand} ${typeLabel}`;

  const firstConfirmed = (Array.isArray(result?.items) ? result.items : []).find(
    (item) =>
      item?.status === 'confirmed' &&
      !item?.isExclusion &&
      item?.category !== 'exclusion' &&
      String(item?.description || '').trim()
  );
  const firstSentence = source.split(/[.!?\n]/).map((line) => line.trim()).find(Boolean);
  const candidates = [firstConfirmed?.description, firstSentence];

  for (const candidate of candidates) {
    const subject = conciseSubject(candidate);
    if (!subject || subject.length < 3) continue;
    const wordCount = subject.split(/\s+/).length;
    if (type !== 'general' && wordCount === 1 && !TYPE_WORD_PATTERN.test(subject)) {
      return `${subject} ${typeLabel}`;
    }
    return subject;
  }

  return type === 'general' ? 'Project Brief' : `${typeLabel} Project`;
}

/**
 * Compact one-line summary used by history cards and drawers. It only ever
 * reuses the client's prompt or an explicit description; nothing is invented.
 */
export function projectSummaryLine(record = {}, maxLength = 110) {
  const source = String(record.description || record.rawPrompt || '').replace(/\s+/g, ' ').trim();
  if (!source) return 'No client request saved yet.';
  return source.length > maxLength ? `${source.slice(0, maxLength).trim()}…` : source;
}
