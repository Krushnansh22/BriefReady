import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../server/index.js';
import { resetMemoryDb } from '../server/db.js';
import { resetRateLimits } from '../server/inputGuard.js';
import { buildSharePayload } from '../shared/briefState.js';

const REQUEST_TEXT =
  'We need a bakery website with Home and Contact pages. We do not need a blog. Launch by 15 March.';

function fakeAnalysis() {
  return {
    analysisId: 'an_client_responses',
    requestHash: 'hash',
    originalRequest: REQUEST_TEXT,
    mode: 'degraded_rules_only',
    provider: 'rules_only',
    isProjectRequest: true,
    context: { domains: ['web'], projectShape: 'new_build', deliveryModel: 'unknown' },
    flags: { degradedMode: true, isLowSignal: false, coversEssentials: false },
    counts: { confirmed: 1, unclear: 0, missing: 1, userConfirmed: 0, questions: 1 },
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
    stageTimings: {}
  };
}

async function register(app, { name, email, role }) {
  return request(app)
    .post('/api/auth/register')
    .send({ name, email, password: 'password123', role });
}

async function createSharedBrief(app, token) {
  const created = await request(app)
    .post('/api/briefs')
    .set('Authorization', `Bearer ${token}`)
    .send({
      projectTitle: 'Bakery Website',
      rawPrompt: REQUEST_TEXT,
      result: fakeAnalysis(),
      userOverrides: {},
      assumptionLedger: []
    });
  const briefId = created.body.brief._id;
  const share = await request(app)
    .post(`/api/briefs/${briefId}/share`)
    .set('Authorization', `Bearer ${token}`)
    .send({ enabled: true });
  return { briefId, shareToken: share.body.shareToken };
}

function answersPayload(overrides = {}) {
  return {
    answers: [
      {
        questionId: 'GAP-GEN_BUDGET',
        questionText: 'What is the budget?',
        answerText: 'Around ₹1,50,000 for launch.'
      }
    ],
    respondentName: 'Cleo Client',
    ...overrides
  };
}

describe('Client question answering via share links', () => {
  let app;
  let ownerToken;
  let briefId;
  let shareToken;

  beforeEach(async () => {
    resetMemoryDb();
    resetRateLimits();
    app = createApp();
    const owner = await register(app, {
      name: 'Dev Patel',
      email: 'dev@studio.com',
      role: 'developer'
    });
    ownerToken = owner.body.token;
    ({ briefId, shareToken } = await createSharedBrief(app, ownerToken));
  });

  it('accepts anonymous answers and returns a sanitized share payload', async () => {
    const submitted = await request(app)
      .post(`/api/share/${shareToken}/responses`)
      .send(answersPayload());
    expect(submitted.status).toBe(201);
    expect(submitted.body.ok).toBe(true);

    const responses = submitted.body.share.clientResponses;
    expect(responses).toHaveLength(1);
    expect(responses[0]).toMatchObject({
      questionId: 'GAP-GEN_BUDGET',
      questionText: 'What is the budget?',
      answerText: 'Around ₹1,50,000 for launch.',
      respondentName: 'Cleo Client',
      status: 'pending'
    });
    expect(responses[0].respondentUserId).toBeUndefined();
    expect(JSON.stringify(submitted.body)).not.toContain('dev@studio.com');
    expect(JSON.stringify(submitted.body)).not.toContain('respondentUserId');

    // The client view reflects the answer on the next load as well.
    const view = await request(app).get(`/api/share/${shareToken}`);
    expect(view.status).toBe(200);
    expect(view.body.share.clientResponses).toHaveLength(1);
    expect(view.body.share.clientResponses[0].status).toBe('pending');
  });

  it('uses the signed-in name and keeps identities out of the public payload', async () => {
    const client = await register(app, {
      name: 'Cleo Client',
      email: 'cleo@client.com',
      role: 'client'
    });
    const payload = answersPayload();
    delete payload.respondentName;

    const submitted = await request(app)
      .post(`/api/share/${shareToken}/responses`)
      .set('Authorization', `Bearer ${client.body.token}`)
      .send(payload);
    expect(submitted.status).toBe(201);
    expect(submitted.body.share.clientResponses[0].respondentName).toBe('Cleo Client');
    expect(submitted.body.share.clientResponses[0].respondentUserId).toBeUndefined();

    // The owner sees the full record, including the private respondent id.
    const owner = await request(app)
      .get(`/api/briefs/${briefId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(owner.status).toBe(200);
    expect(owner.body.brief.clientResponses).toHaveLength(1);
    expect(owner.body.brief.clientResponses[0].respondentUserId).toBeTruthy();
  });

  it('rejects revoked share links', async () => {
    await request(app)
      .post(`/api/briefs/${briefId}/share`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ enabled: false });

    const revoked = await request(app)
      .post(`/api/share/${shareToken}/responses`)
      .send(answersPayload());
    expect(revoked.status).toBe(404);
  });

  it('rejects empty, oversized, and malformed payloads', async () => {
    const empty = await request(app)
      .post(`/api/share/${shareToken}/responses`)
      .send({ answers: [] });
    expect(empty.status).toBe(400);

    const whitespace = await request(app)
      .post(`/api/share/${shareToken}/responses`)
      .send(answersPayload({ answers: [{ questionId: 'GAP-GEN_BUDGET', answerText: '   ' }] }));
    expect(whitespace.status).toBe(400);

    const oversized = await request(app)
      .post(`/api/share/${shareToken}/responses`)
      .send(
        answersPayload({
          answers: [{ questionId: 'GAP-GEN_BUDGET', answerText: 'x'.repeat(2001) }]
        })
      );
    expect(oversized.status).toBe(400);

    const tooMany = await request(app)
      .post(`/api/share/${shareToken}/responses`)
      .send(
        answersPayload({
          answers: Array.from({ length: 13 }, (_, index) => ({
            questionId: `Q-${index}`,
            answerText: 'An answer.'
          }))
        })
      );
    expect(tooMany.status).toBe(400);

    const controlChars = await request(app)
      .post(`/api/share/${shareToken}/responses`)
      .send(
        answersPayload({
          answers: [{ questionId: 'GAP-GEN_BUDGET', answerText: 'Budget\u0001 is fine' }]
        })
      );
    expect(controlChars.status).toBe(400);
  });

  it('lets only the owner apply or dismiss a client reply', async () => {
    const submitted = await request(app)
      .post(`/api/share/${shareToken}/responses`)
      .send(answersPayload());
    const responseId = submitted.body.share.clientResponses[0].id;

    const outsider = await register(app, {
      name: 'Cleo Client',
      email: 'cleo@client.com',
      role: 'client'
    });
    const forbidden = await request(app)
      .patch(`/api/briefs/${briefId}/responses/${responseId}`)
      .set('Authorization', `Bearer ${outsider.body.token}`)
      .send({ status: 'applied' });
    expect(forbidden.status).toBe(403);

    const invalid = await request(app)
      .patch(`/api/briefs/${briefId}/responses/${responseId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ status: 'confirmed' });
    expect(invalid.status).toBe(400);

    const applied = await request(app)
      .patch(`/api/briefs/${briefId}/responses/${responseId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ status: 'applied' });
    expect(applied.status).toBe(200);
    expect(applied.body.response.status).toBe('applied');
    expect(applied.body.response.resolvedAt).toBeTruthy();

    // Applied replies remain visible to the client; dismissed ones disappear.
    const clientView = await request(app).get(`/api/share/${shareToken}`);
    expect(clientView.body.share.clientResponses[0].status).toBe('applied');

    const dismissed = await request(app)
      .patch(`/api/briefs/${briefId}/responses/${responseId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ status: 'dismissed' });
    expect(dismissed.status).toBe(200);

    const afterDismiss = await request(app).get(`/api/share/${shareToken}`);
    expect(afterDismiss.body.share.clientResponses).toHaveLength(0);
  });

  it('never exposes client replies to non-owner shared viewers', async () => {
    await request(app)
      .post(`/api/share/${shareToken}/responses`)
      .send(answersPayload());

    const viewer = await register(app, {
      name: 'Other Dev',
      email: 'other@studio.com',
      role: 'developer'
    });
    await request(app)
      .post(`/api/briefs/${briefId}/access`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: 'other@studio.com' });

    const sharedRead = await request(app)
      .get(`/api/briefs/${briefId}`)
      .set('Authorization', `Bearer ${viewer.body.token}`);
    expect(sharedRead.status).toBe(200);
    expect(sharedRead.body.brief.clientResponses).toBeUndefined();
  });
});

describe('buildSharePayload client response sanitization', () => {
  it('drops dismissed replies and internal identity fields', () => {
    const share = buildSharePayload({
      result: fakeAnalysis(),
      projectTitle: 'Bakery Website',
      clientResponses: [
        {
          id: 'cr_1',
          questionId: 'GAP-GEN_BUDGET',
          questionText: 'What is the budget?',
          answerText: '₹1,50,000',
          respondentName: 'Cleo',
          respondentUserId: 'usr_secret',
          status: 'pending',
          createdAt: '2026-01-01T00:00:00.000Z'
        },
        {
          id: 'cr_2',
          questionId: 'GAP-GEN_BUDGET',
          answerText: 'Ignore me',
          status: 'dismissed'
        }
      ]
    });

    expect(share.clientResponses).toHaveLength(1);
    expect(share.clientResponses[0].status).toBe('pending');
    expect(share.clientResponses[0].respondentUserId).toBeUndefined();
    expect(JSON.stringify(share)).not.toContain('usr_secret');
  });
});
