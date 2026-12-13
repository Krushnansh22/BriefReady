import { describe, it, expect } from 'vitest';
import {
  INR_BUDGET_RANGES,
  CUSTOM_BUDGET_OPTION,
  formatINR,
  parseINRAmount,
  resolveBudgetValue
} from '../client/src/utils/budget.js';

describe('INR budget presets', () => {
  it('formats rupee amounts with Indian digit grouping', () => {
    expect(formatINR('75000')).toBe('₹75,000');
    expect(formatINR(125000)).toBe('₹1,25,000');
    expect(formatINR('₹90,000')).toBe('₹90,000');
    expect(parseINRAmount('₹1,25,000')).toBe(125000);
    expect(parseINRAmount('-500')).toBeNull();
    expect(parseINRAmount('0')).toBeNull();
  });

  it('never suggests dollars and always offers a custom amount', () => {
    expect(CUSTOM_BUDGET_OPTION).toMatch(/custom amount/i);
    expect(INR_BUDGET_RANGES.length).toBeGreaterThan(2);
    expect(INR_BUDGET_RANGES.every((range) => !range.includes('$'))).toBe(true);
    expect(INR_BUDGET_RANGES.every((range) => range.includes('₹') || /hourly/i.test(range))).toBe(
      true
    );
    expect(resolveBudgetValue(CUSTOM_BUDGET_OPTION, '90000')).toBe('₹90,000');
    expect(resolveBudgetValue(CUSTOM_BUDGET_OPTION, '')).toBe('');
  });
});
