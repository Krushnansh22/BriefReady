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

/**
 * Compact one-line summary used by history cards and drawers. It only ever
 * reuses the client's prompt or an explicit description; nothing is invented.
 */
export function projectSummaryLine(record = {}, maxLength = 110) {
  const source = String(record.description || record.rawPrompt || '').replace(/\s+/g, ' ').trim();
  if (!source) return 'No client request saved yet.';
  return source.length > maxLength ? `${source.slice(0, maxLength).trim()}…` : source;
}
