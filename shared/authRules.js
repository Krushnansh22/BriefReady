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

/**
 * Demo developer account seeded outside production so judges and testers can
 * sign in immediately without registering. Never used for real user data.
 */
export const DEMO_ACCOUNT = Object.freeze({
  name: 'Demo Developer',
  email: 'demo@briefready.app',
  password: 'demo1234',
  role: 'developer'
});

/**
 * Demo client account for testing the reviewer side: shared-brief viewing and
 * answering developer questions. Seeded alongside the demo developer.
 */
export const DEMO_CLIENT_ACCOUNT = Object.freeze({
  name: 'Demo Client',
  email: 'client@briefready.app',
  password: 'client1234',
  role: 'client'
});

export function normalizeAccountRole(value, fallback = 'developer') {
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
  return ACCOUNT_ROLE_LABELS[role] || 'Developer';
}
