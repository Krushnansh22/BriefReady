/**
 * Shared account rules for registration, sign-in, and role-aware access.
 *
 * Keeping these in `shared/` means the Express handlers, the browser forms, and
 * the tests all validate names, emails, and roles the same way.
 */

export const EMAIL_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+$/;

export const ACCOUNT_ROLES = Object.freeze(['client', 'developer']);

export const ACCOUNT_ROLE_LABELS = Object.freeze({
  client: 'Client',
  developer: 'Developer'
});

export function normalizeAccountRole(value, fallback = 'client') {
  const clean = String(value || '').trim().toLowerCase();
  if (ACCOUNT_ROLES.includes(clean)) return clean;
  if (clean === 'user' || clean === 'admin') return clean;
  return fallback;
}

export function isValidEmail(value) {
  if (typeof value !== 'string') return false;
  const clean = value.trim();
  return clean.length > 0 && clean.length <= 160 && EMAIL_REGEX.test(clean);
}

/**
 * A real name is 2–80 characters and contains at least one letter. This rejects
 * whitespace-only, punctuation-only, and numeric placeholder names.
 */
export function isRealName(value) {
  if (typeof value !== 'string') return false;
  const clean = value.trim().replace(/\s+/g, ' ');
  if (clean.length < 2 || clean.length > 80) return false;
  return /[A-Za-z\u00C0-\u024F]/.test(clean);
}

export function accountRoleLabel(role) {
  return ACCOUNT_ROLE_LABELS[role] || 'Client';
}
