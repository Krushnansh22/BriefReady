/**
 * Indian-rupee budget presets shared by the question wizard and quick builder.
 * Ranges are indicative for freelance / small-agency web and software work in
 * India, and every surface always offers a custom amount.
 */

export const INR_BUDGET_RANGES = [
  'Under ₹15,000',
  '₹15,000 – ₹40,000',
  '₹40,000 – ₹1,00,000',
  '₹1,00,000 – ₹3,00,000',
  '₹3,00,000+',
  'Time & materials / Hourly'
];

export const CUSTOM_BUDGET_OPTION = 'Custom amount…';

const inrFormatter = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

export function parseINRAmount(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  const raw = String(value ?? '').trim();
  if (!raw || raw.includes('-')) return null;
  const digits = raw.replace(/[^\d.]/g, '');
  if (!digits) return null;
  const amount = Number(digits);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

export function formatINR(value) {
  const amount = parseINRAmount(value);
  if (amount === null) return '';
  return `₹${inrFormatter.format(Math.round(amount))}`;
}

export function resolveBudgetValue(selected, customAmount) {
  if (selected === CUSTOM_BUDGET_OPTION) return formatINR(customAmount);
  return selected || '';
}
