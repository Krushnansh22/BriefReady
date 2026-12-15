import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../server/index.js';
import { resetMemoryDb } from '../server/db.js';
import { resetRateLimits } from '../server/inputGuard.js';
import { parseVoiceIntent, VOICE_INTENTS } from '../shared/voiceIntentParser.js';
import { diffBriefVersions } from '../shared/briefDiff.js';
import { buildVersionRecord, buildSharePayload } from '../shared/briefState.js';

const REQUEST_TEXT =
  'We need a bakery website with Home and Contact pages. We do not need a blog. Launch by 15 March.';

function fakeAnalysis(overrides = {}) {
  return {
    analysisId: 'an_test',
    requestHash: 'hash',
    originalRequest: REQUEST_TEXT,
    mode: 'degraded_rules_only',
    provider: 'rules_only',
    isProjectRequest: true,
    context: { domains: ['web'], projectShape: 'new_build', deliveryModel: 'unknown' },
    flags: { degradedMode: true, isLowSignal: false, coversEssentials: false },
    counts: { confirmed: 0, unclear: 2, missing: 2, userConfirmed: 0, questions: 2 },
    items: [
      {
        id: 'REQ-001',
        category: 'deliverable',
        description: 'Home page',
        priority: 'must',
        status: 'confirmed',
        reasonCode: 'VERIFIED',
        reasonText: 'Verbatim',
        origin: 'client_request',
        evidence: { quote: 'Home', start: 30, end: 34 }
      },
      {
        id: 'REQ-002',
        category: 'quality',
        description: 'Modern website',
        priority: 'must',
        status: 'unclear',
        reasonCode: 'AMBIGUOUS_QUALIFIER',
        reasonText: 'Vague term',
        origin: 'client_request',
        evidence: { quote: 'bakery website', start: 7, end: 21 }
      }
    ],
    conflicts: [],
    missingEssentials: [
      {
        id: 'GAP-GEN_BUDGET',
        fieldId: 'gen_budget',
        domain: 'general',
        label: 'Budget',
        tier: 'essential',
        status: 'missing',
        whyItMatters: 'Budget bounds scope.',
        questionText: 'What is the budget?',
        factorScores: {}
      }
    ],
    recommendedConsiderations: [],
    suggestions: [],
    questions: [
      {
        id: 'GAP-GEN_BUDGET',
        fieldId: 'gen_budget',
        question: 'What is the budget?',
        whyItMatters: 'Budget bounds scope.',
        linkedItemIds: ['GAP-GEN_BUDGET'],
        priorityBand: 'P0 Critical',
        score: 18,
        rank: 1,
        displayId: 'Q-01'
      }
    ],
    brief: {
      overview: {
        domains: ['web'],
        targetDeadline: { value: '15 March', status: 'confirmed' },
        budget: { value: 'To be confirmed', status: 'tbc' },
        definitionOfDone: { value: 'To be confirmed', status: 'tbc' }
      },
      confirmedRequirements: [],
      confirmedExclusions: [],
      needsClarification: [],
      missingDecisions: [],
      userDecisions: [],
      assumptionLedger: []
    },
    deliverablesChecklist: { confirmed: [], provisional: [] },
    markdown: '# Draft',
    stageTimings: {},
    ...overrides
  };
}

async function register(app, email = 'new-features@example.com') {
  const res = await request(app).post('/api/auth/register').send({
    name: 'Feature Tester',
    email,
    password: 'password123'
  });
  return res.body.token;
}

describe('Voice intent parser', () => {
  it('classifies open-work questions and field updates deterministically', () => {
    expect(parseVoiceIntent('What is still open?').intent).toBe(VOICE_INTENTS.ASK_OPEN);
    const budget = parseVoiceIntent('set budget to two thousand rupees');
    expect(budget.intent).toBe(VOICE_INTENTS.UPDATE_FIELD);
    expect(budget.field).toBe('budget');
    expect(budget.value).toBe('two thousand rupees');
    const deadline = parseVoiceIntent('change deadline to April 10');
    expect(deadline.field).toBe('targetDeadline');
    expect(deadline.value).toBe('April 10');
    const title = parseVoiceIntent('rename project to Bakery Site');
    expect(title.field).toBe('projectTitle');
    expect(title.value).toBe('Bakery Site');
    expect(parseVoiceIntent('skip this question').intent).toBe(VOICE_INTENTS.SKIP_QUESTION);
  });

  it('falls back to an answer when a question is active', () => {
    const parsed = parseVoiceIntent('we will supply all copy and the logo', {
      mode: 'answer',
      activeQuestion: { id: 'Q-01' }
    });
    expect(parsed.intent).toBe(VOICE_INTENTS.ANSWER_QUESTION);
    expect(parsed.answer).toContain('supply all copy');
  });
});

describe('Deterministic version diffing', () => {
  it('reports resolved, updated, added, and still-open items', () => {
    const first = fakeAnalysis();
    const second = fakeAnalysis({
      items: [
        { ...first.items[0] },
        {
          ...first.items[1],
          status: 'confirmed',
          reasonCode: 'VERIFIED',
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

describe('Versioned brief persistence and public sharing', () => {
  let app;
  let token;

  beforeEach(async () => {
    resetMemoryDb();
    resetRateLimits();
    app = createApp();
    token = await register(app);
  });

  it('saves v1, updates to v2, and restores the full snapshot', async () => {
    const analysis = fakeAnalysis();
    const created = await request(app)
      .post('/api/briefs')
      .set('Authorization', `Bearer ${token}`)
      .send({
        projectTitle: 'Bakery Brief',
        rawPrompt: REQUEST_TEXT,
        result: analysis,
        userOverrides: {},
        assumptionLedger: []
      });

    expect(created.status).toBe(201);
    expect(created.body.brief.currentVersion).toBe(1);
    expect(created.body.brief.snapshot).toBeTruthy();
    const id = created.body.brief._id;

    const updated = await request(app)
      .put(`/api/briefs/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        projectTitle: 'Bakery Brief',
        rawPrompt: REQUEST_TEXT,
        result: analysis,
        userOverrides: { budget: '₹75,000' },
        assumptionLedger: [
          {
            id: 'LED-1',
            field: 'Budget',
            value: '₹75,000',
            reason: 'Confirmed on call',
            resolvedId: 'GAP-GEN_BUDGET',
            source: 'manual',
            timestamp: '12:00'
          }
        ],
        note: 'Added budget'
      });

    expect(updated.status).toBe(200);
    expect(updated.body.brief.currentVersion).toBe(2);
    expect(updated.body.brief.versions.length).toBe(2);
    expect(updated.body.brief.versions[1].diffFromPrevious).toBeTruthy();

    const fetched = await request(app)
      .get(`/api/briefs/${id}`)
      .set('Authorization', `Bearer ${token}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.brief.snapshot.items.length).toBe(2);
    expect(fetched.body.brief.userOverrides.budget).toBe('₹75,000');
  });

  it('enforces owner scoping on brief reads and updates', async () => {
    const analysis = fakeAnalysis();
    const created = await request(app)
      .post('/api/briefs')
      .set('Authorization', `Bearer ${token}`)
      .send({ projectTitle: 'Private', rawPrompt: REQUEST_TEXT, result: analysis });
    const id = created.body.brief._id;

    const otherToken = await register(app, 'intruder@example.com');
    const read = await request(app)
      .get(`/api/briefs/${id}`)
      .set('Authorization', `Bearer ${otherToken}`);
    const write = await request(app)
      .put(`/api/briefs/${id}`)
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ result: analysis });

    expect(read.status).toBe(404);
    expect(write.status).toBe(404);
  });

  it('creates, serves, and revokes a sanitized public share link', async () => {
    const analysis = fakeAnalysis();
    const created = await request(app)
      .post('/api/briefs')
      .set('Authorization', `Bearer ${token}`)
      .send({
        projectTitle: 'Shared Bakery Brief',
        rawPrompt: REQUEST_TEXT,
        result: analysis,
        userOverrides: { budget: '₹75,000' },
        assumptionLedger: []
      });
    const id = created.body.brief._id;

    const anonymousPreview = await request(app).get(`/api/briefs/${id}/share-preview`);
    expect(anonymousPreview.status).toBe(401);
    const preview = await request(app)
      .get(`/api/briefs/${id}/share-preview`)
      .set('Authorization', `Bearer ${token}`);
    expect(preview.status).toBe(200);
    expect(preview.body.share.originalRequest).toBeUndefined();

    const shared = await request(app)
      .post(`/api/briefs/${id}/share`)
      .set('Authorization', `Bearer ${token}`)
      .send({ enabled: true });
    expect(shared.status).toBe(200);
    expect(shared.body.shareEnabled).toBe(true);
    expect(shared.body.shareToken).toBeTruthy();

    const publicView = await request(app).get(`/api/share/${shared.body.shareToken}`);
    expect(publicView.status).toBe(200);
    expect(publicView.body.share.projectTitle).toBe('Shared Bakery Brief');
    expect(publicView.body.share.currentVersion).toBe(1);
    expect(publicView.body.share.items.length).toBe(2);
    expect(publicView.body.share).toEqual({
      ...preview.body.share,
      shareUpdatedAt: shared.body.shareUpdatedAt
    });
    const serialized = JSON.stringify(publicView.body);
    expect(serialized).not.toContain('new-features@example.com');
    expect(serialized).not.toContain('userId');
    expect(serialized).not.toContain('passwordHash');

    const revoked = await request(app)
      .post(`/api/briefs/${id}/share`)
      .set('Authorization', `Bearer ${token}`)
      .send({ enabled: false });
    expect(revoked.status).toBe(200);
    expect(revoked.body.shareEnabled).toBe(false);

    const afterRevoke = await request(app).get(`/api/share/${shared.body.shareToken}`);
    expect(afterRevoke.status).toBe(404);
  });

  it('rejects invalid share tokens and unauthenticated share toggles', async () => {
    const missing = await request(app).get('/api/share/not-a-real-token');
    expect(missing.status).toBe(404);

    const unauth = await request(app)
      .post('/api/briefs/anything/share')
      .send({ enabled: true });
    expect(unauth.status).toBe(401);
  });
});

describe('Incremental follow-up re-check', () => {
  let app;
  let token;

  beforeEach(async () => {
    resetMemoryDb();
    resetRateLimits();
    app = createApp();
    token = await register(app, 'recheck@example.com');
  });

  it('adds items from the new reply while preserving the base analysis', async () => {
    const base = await request(app)
      .post('/api/analyze')
      .set('Authorization', `Bearer ${token}`)
      .send({ requestText: REQUEST_TEXT, forceDegraded: true });

    const baseItems = base.body.items.length;
    const recheck = await request(app)
      .post('/api/analyze/recheck')
      .set('Authorization', `Bearer ${token}`)
      .send({
        result: base.body,
        replyText: 'Our budget is 2500 rupees. We will supply all copy and the logo by Friday.',
        forceDegraded: true
      });

    expect(recheck.status).toBe(200);
    expect(recheck.body.result.items.length).toBeGreaterThanOrEqual(baseItems);
    expect(recheck.body.result.followUps.length).toBe(1);
    expect(recheck.body.result.originalRequest).toBe(REQUEST_TEXT);
    // Degraded mode must never fabricate confirmations.
    expect(recheck.body.result.counts.confirmed).toBe(0);
  });

  it('rejects a re-check without a base result', async () => {
    const res = await request(app)
      .post('/api/analyze/recheck')
      .set('Authorization', `Bearer ${token}`)
      .send({ replyText: 'Budget is 2500.' });
    expect(res.status).toBe(400);
  });
});

describe('Shared payload sanitization helper', () => {
  it('never includes owner tokens or internal identifiers', () => {
    const payload = buildSharePayload({
      result: fakeAnalysis(),
      projectTitle: 'Bakery',
      versions: [],
      currentVersion: 1
    });
    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain('shareToken');
    expect(serialized).not.toContain('userId');
    expect(payload.projectTitle).toBe('Bakery');
  });
});
