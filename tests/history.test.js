import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../server/index.js';
import { resetMemoryDb } from '../server/db.js';
import { resetRateLimits } from '../server/inputGuard.js';

const REQUEST_TEXT =
  'We need a bakery website with Home and Contact pages. We do not need a blog. Launch by 15 March.';

function fakeAnalysis(overrides = {}) {
  return {
    analysisId: 'an_history',
    requestHash: 'hash',
    originalRequest: REQUEST_TEXT,
    mode: 'degraded_rules_only',
    provider: 'rules_only',
    isProjectRequest: true,
    context: { domains: ['web'], projectShape: 'new_build', deliveryModel: 'unknown' },
    flags: { degradedMode: true, isLowSignal: false, coversEssentials: false },
    counts: { confirmed: 0, unclear: 1, missing: 1, userConfirmed: 0, questions: 1 },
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

async function register(app, email = 'history@example.com') {
  const res = await request(app).post('/api/auth/register').send({
    name: 'History Tester',
    email,
    password: 'password123'
  });
  return res.body.token;
}

function createBrief(app, token, title, extra = {}) {
  return request(app)
    .post('/api/briefs')
    .set('Authorization', `Bearer ${token}`)
    .send({
      projectTitle: title,
      rawPrompt: REQUEST_TEXT,
      result: fakeAnalysis(),
      userOverrides: {},
      assumptionLedger: [],
      ...extra
    });
}

describe('Workspace history', () => {
  let app;
  let token;

  beforeEach(async () => {
    resetMemoryDb();
    resetRateLimits();
    app = createApp();
    token = await register(app);
  });

  it('lists lightweight summaries newest-first', async () => {
    await createBrief(app, token, 'Older Brief');
    await new Promise((resolve) => setTimeout(resolve, 8));
    await createBrief(app, token, 'Newer Brief');

    const list = await request(app)
      .get('/api/briefs')
      .set('Authorization', `Bearer ${token}`);

    expect(list.status).toBe(200);
    expect(list.body.briefs.map((brief) => brief.projectTitle)).toEqual([
      'Newer Brief',
      'Older Brief'
    ]);

    const [newest] = list.body.briefs;
    expect(newest.currentVersion).toBe(1);
    expect(newest.counts).toBeTruthy();
    // History rows must stay light; full snapshots load only on open.
    expect(newest.snapshot).toBeUndefined();
    expect(newest.versions).toBeUndefined();
    expect(newest.shareToken).toBeUndefined();
  });

  it('refreshes one autosaved draft and promotes it on explicit save', async () => {
    const created = await createBrief(app, token, 'Autosaved Brief', { autosave: true });
    expect(created.status).toBe(201);
    const id = created.body.brief._id;
    expect(created.body.brief.currentVersion).toBe(1);
    expect(created.body.brief.versions).toHaveLength(1);
    expect(created.body.brief.versions[0].auto).toBe(true);

    const secondAutosave = await request(app)
      .put(`/api/briefs/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        result: fakeAnalysis(),
        userOverrides: { budget: '₹75,000' },
        autosave: true,
        note: 'Autosaved workspace'
      });

    expect(secondAutosave.status).toBe(200);
    expect(secondAutosave.body.brief.currentVersion).toBe(1);
    expect(secondAutosave.body.brief.versions).toHaveLength(1);
    expect(secondAutosave.body.brief.versions[0].auto).toBe(true);
    expect(secondAutosave.body.brief.userOverrides.budget).toBe('₹75,000');

    const explicitSave = await request(app)
      .put(`/api/briefs/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        result: fakeAnalysis(),
        userOverrides: { budget: '₹75,000' },
        autosave: false,
        note: 'Saved workspace'
      });

    expect(explicitSave.status).toBe(200);
    expect(explicitSave.body.brief.currentVersion).toBe(1);
    expect(explicitSave.body.brief.versions).toHaveLength(1);
    expect(explicitSave.body.brief.versions[0].auto).toBe(false);
    expect(explicitSave.body.brief.versions[0].note).toBe('Saved workspace');

    const nextRevision = await request(app)
      .put(`/api/briefs/${id}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        result: fakeAnalysis(),
        userOverrides: { budget: '₹90,000' },
        note: 'Raised budget'
      });

    expect(nextRevision.status).toBe(200);
    expect(nextRevision.body.brief.currentVersion).toBe(2);
    expect(nextRevision.body.brief.versions).toHaveLength(2);
    expect(nextRevision.body.brief.versions[1].diffFromPrevious).toBeTruthy();
  });

  it('moves an updated brief to the top and removes deleted entries', async () => {
    const first = await createBrief(app, token, 'First Brief');
    await new Promise((resolve) => setTimeout(resolve, 8));
    await createBrief(app, token, 'Second Brief');

    const firstId = first.body.brief._id;
    await request(app)
      .put(`/api/briefs/${firstId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ result: fakeAnalysis(), note: 'Continued work' });

    const reordered = await request(app)
      .get('/api/briefs')
      .set('Authorization', `Bearer ${token}`);
    expect(reordered.body.briefs[0]._id).toBe(firstId);
    expect(reordered.body.briefs[0].currentVersion).toBe(2);

    const deleted = await request(app)
      .delete(`/api/briefs/${firstId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(deleted.status).toBe(200);

    const afterDelete = await request(app)
      .get('/api/briefs')
      .set('Authorization', `Bearer ${token}`);
    expect(afterDelete.body.briefs.map((brief) => brief.projectTitle)).toEqual(['Second Brief']);

    const gone = await request(app)
      .get(`/api/briefs/${firstId}`)
      .set('Authorization', `Bearer ${token}`);
    expect(gone.status).toBe(404);
  });
});
