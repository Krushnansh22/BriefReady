// @vitest-environment jsdom

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import App from '../client/src/App.jsx';
import { parseVoiceIntent, VOICE_INTENTS } from '../shared/voiceIntentParser.js';
import { diffBriefVersions } from '../shared/briefDiff.js';
import { buildVersionRecord } from '../shared/briefState.js';
import {
  INR_BUDGET_RANGES,
  CUSTOM_BUDGET_OPTION,
  formatINR,
  parseINRAmount,
  resolveBudgetValue
} from '../client/src/utils/budget.js';

const REQUEST_TEXT =
  'We need a bakery website with Home and Contact pages. We do not need a blog. Launch by 15 March.';

function fakeAnalysis(overrides = {}) {
  return {
    originalRequest: REQUEST_TEXT,
    context: { domains: ['web'], projectShape: 'new_build', deliveryModel: 'unknown' },
    items: [
      {
        id: 'REQ-001',
        category: 'deliverable',
        description: 'Home page',
        status: 'confirmed',
        evidence: { quote: 'Home', start: 30, end: 34 }
      },
      {
        id: 'REQ-002',
        category: 'quality',
        description: 'Modern website',
        status: 'unclear',
        reasonCode: 'AMBIGUOUS_QUALIFIER',
        evidence: { quote: 'bakery website', start: 7, end: 21 }
      }
    ],
    questions: [{ id: 'GAP-GEN_BUDGET', question: 'What is the budget?', linkedItemIds: [] }],
    ...overrides
  };
}

describe('Client routing and request board', () => {
  beforeEach(() => {
    localStorage.clear();
    window.scrollTo = vi.fn();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('redirects an unsigned visitor from a private route to sign-in', async () => {
    window.history.replaceState({}, '', '/workspace');
    render(React.createElement(App));

    expect(await screen.findByRole('heading', { name: 'Sign in to BriefReady' })).toBeTruthy();
    expect(window.location.pathname).toBe('/signin');
  });

  it('keeps a stored session on a temporary failure and retries verification', async () => {
    window.history.replaceState({}, '', '/workspace');
    localStorage.setItem('briefready_auth_token_v1', 'saved-session');
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockRejectedValueOnce(new Error('Network unavailable'))
        .mockResolvedValueOnce({ ok: false, status: 401 })
    );
    render(React.createElement(App));

    expect(await screen.findByRole('heading', { name: 'Couldn’t check your session' })).toBeTruthy();
    expect(localStorage.getItem('briefready_auth_token_v1')).toBe('saved-session');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('heading', { name: 'Sign in to BriefReady' })).toBeTruthy();
    expect(localStorage.getItem('briefready_auth_token_v1')).toBeNull();
  });

  it('stays calm on a failed first load and shows public request cards after a refresh', async () => {
    window.history.replaceState({}, '', '/requests');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network unavailable')));
    render(React.createElement(App));

    expect(await screen.findByText('No open requests yet')).toBeTruthy();
    expect(screen.queryByText('Could not load project requests. Please try again.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Refresh/i }));
    expect(await screen.findByText('Could not load project requests. Please try again.')).toBeTruthy();
    cleanup();

    const publicRequest = {
      id: 'crq_public',
      projectTitle: 'Bakery website',
      summary: 'A five-page bakery site with menu and contact form.',
      projectType: 'website',
      budget: '40000',
      timeline: '6 weeks',
      status: 'in_progress',
      clientName: 'Drek',
      activeDeveloperCount: 2,
      createdAt: new Date().toISOString()
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        if (String(url).includes('/api/client-requests')) {
          return { ok: true, json: async () => ({ requests: [publicRequest] }) };
        }
        return { ok: true, json: async () => ({}) };
      })
    );
    render(React.createElement(App));
    expect(await screen.findByText('Bakery website')).toBeTruthy();
    expect(await screen.findByText(/2 developers active/i)).toBeTruthy();
    expect(await screen.findByText(/Developer\? Sign in to work on this/i)).toBeTruthy();
  });
});

describe('Client voice and shared helpers', () => {
  it('classifies voice intents and formats Indian rupee amounts', () => {
    expect(parseVoiceIntent('What is still open?').intent).toBe(VOICE_INTENTS.ASK_OPEN);
    const budget = parseVoiceIntent('set budget to two thousand rupees');
    expect(budget).toMatchObject({
      intent: VOICE_INTENTS.UPDATE_FIELD,
      field: 'budget',
      value: 'two thousand rupees'
    });
    const deadline = parseVoiceIntent('change deadline to April 10');
    expect(deadline).toMatchObject({ field: 'targetDeadline', value: 'April 10' });
    const title = parseVoiceIntent('rename project to Bakery Site');
    expect(title).toMatchObject({ field: 'projectTitle', value: 'Bakery Site' });
    expect(parseVoiceIntent('skip this question').intent).toBe(VOICE_INTENTS.SKIP_QUESTION);
    const answer = parseVoiceIntent('we will supply all copy and the logo', {
      mode: 'answer',
      activeQuestion: { id: 'Q-01' }
    });
    expect(answer.intent).toBe(VOICE_INTENTS.ANSWER_QUESTION);
    expect(answer.answer).toContain('supply all copy');

    expect(formatINR('75000')).toBe('₹75,000');
    expect(formatINR(125000)).toBe('₹1,25,000');
    expect(formatINR('₹90,000')).toBe('₹90,000');
    expect(parseINRAmount('₹1,25,000')).toBe(125000);
    expect(parseINRAmount('-500')).toBeNull();
    expect(parseINRAmount('0')).toBeNull();
    expect(CUSTOM_BUDGET_OPTION).toMatch(/custom amount/i);
    expect(INR_BUDGET_RANGES.length).toBeGreaterThan(2);
    expect(INR_BUDGET_RANGES.every((range) => !range.includes('$'))).toBe(true);
    expect(INR_BUDGET_RANGES.every((range) => range.includes('₹') || /hourly/i.test(range))).toBe(
      true
    );
    expect(resolveBudgetValue(CUSTOM_BUDGET_OPTION, '90000')).toBe('₹90,000');
    expect(resolveBudgetValue(CUSTOM_BUDGET_OPTION, '')).toBe('');
  });

  it('diffs versions deterministically and reports resolved and added items', () => {
    const first = fakeAnalysis();
    const second = fakeAnalysis({
      items: [
        { ...first.items[0] },
        {
          ...first.items[1],
          status: 'confirmed',
          description: 'Bakery website',
          evidence: { quote: 'bakery website', start: 7, end: 21 }
        },
        {
          id: 'REQ-003',
          category: 'feature',
          description: 'Contact form',
          status: 'confirmed',
          evidence: { quote: 'Contact pages', start: 41, end: 54 }
        }
      ]
    });
    const v1 = buildVersionRecord({ result: first, projectTitle: 'Bakery', version: 1 });
    const v2 = buildVersionRecord({ result: second, projectTitle: 'Bakery', version: 2 });
    const diff = diffBriefVersions(v1, v2);
    expect(diff.hasPrevious).toBe(true);
    expect(diff.counts.resolved + diff.counts.updated).toBeGreaterThan(0);
    expect(diff.counts.added).toBeGreaterThan(0);
  });
});
