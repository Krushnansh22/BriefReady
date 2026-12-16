import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../server/index.js';
import { resetMemoryDb } from '../server/db.js';
import { resetRateLimits } from '../server/inputGuard.js';

const REQUEST_TEXT =
  'We need a bakery website with Home and Contact pages. We do not need a blog. Launch by 15 March.';

function fakeAnalysis() {
  return {
    analysisId: 'an_collaboration',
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

function requestPayload(overrides = {}) {
  return {
    projectTitle: 'Bakery website with online ordering',
    summary: 'A five-page bakery site with menu, gallery, and a simple order form. No online payments.',
    projectType: 'website',
    budget: '₹1,50,000',
    timeline: 'within 6 weeks',
    ...overrides
  };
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

async function createBrief(app, token, title = 'Bakery Website') {
  const created = await request(app)
    .post('/api/briefs')
    .set('Authorization', `Bearer ${token}`)
    .send({
      projectTitle: title,
      rawPrompt: REQUEST_TEXT,
      result: fakeAnalysis(),
      userOverrides: {},
      assumptionLedger: []
    });
  return created.body.brief;
}

async function createSharedBrief(app, token, title) {
  const brief = await createBrief(app, token, title);
  const share = await request(app)
    .post(`/api/briefs/${brief._id}/share`)
    .set('Authorization', `Bearer ${token}`)
    .send({ enabled: true });
  return { briefId: brief._id, shareToken: share.body.shareToken };
}

describe('Client collaboration and role boundaries', () => {
  let app;

  beforeEach(() => {
    resetMemoryDb();
    resetRateLimits();
    app = createApp();
  });

  it('posts sanitized client requests, tracks active developers, and scopes deletion', async () => {
    const client = await register(app, {
      name: 'Cleo Client',
      email: 'cleo@client.com',
      role: 'client'
    });
    const developer = await register(app, {
      name: 'Dev Patel',
      email: 'dev@studio.com',
      role: 'developer'
    });

    const created = await request(app)
      .post('/api/client-requests')
      .set('Authorization', `Bearer ${client.body.token}`)
      .send(requestPayload());
    expect(created.status).toBe(201);
    expect(created.body.request).toMatchObject({
      projectTitle: 'Bakery website with online ordering',
      projectType: 'website',
      status: 'open',
      clientName: 'Cleo Client',
      activeDeveloperCount: 0
    });
    expect(created.body.request.clientEmail).toBeUndefined();
    expect(created.body.request.userId).toBeUndefined();
    const id = created.body.request.id;

    const board = await request(app).get('/api/client-requests');
    expect(board.status).toBe(200);
    expect(board.body.requests).toHaveLength(1);
    expect(JSON.stringify(board.body)).not.toContain('cleo@client.com');
    expect(JSON.stringify(board.body)).not.toContain('userId');

    const single = await request(app).get(`/api/client-requests/${id}`);
    expect(single.status).toBe(200);
    expect(single.body.request.summary).toContain('five-page bakery site');

    const mine = await request(app)
      .get('/api/client-requests/mine')
      .set('Authorization', `Bearer ${client.body.token}`);
    expect(mine.body.requests).toHaveLength(1);

    expect(
      (
        await request(app)
          .post('/api/client-requests')
          .set('Authorization', `Bearer ${developer.body.token}`)
          .send(requestPayload())
      ).status
    ).toBe(403);
    expect((await request(app).post('/api/client-requests').send(requestPayload())).status).toBe(401);

    const start = await request(app)
      .post(`/api/client-requests/${id}/start`)
      .set('Authorization', `Bearer ${developer.body.token}`);
    expect(start.status).toBe(200);
    expect(start.body.request).toMatchObject({ status: 'in_progress', activeDeveloperCount: 1 });
    expect(start.body.request.developers).toBeUndefined();
    expect(JSON.stringify(start.body)).not.toContain('dev@studio.com');

    const repeat = await request(app)
      .post(`/api/client-requests/${id}/start`)
      .set('Authorization', `Bearer ${developer.body.token}`);
    expect(repeat.body.request.activeDeveloperCount).toBe(1);

    const secondDeveloper = await register(app, {
      name: 'Rae Developer',
      email: 'rae@studio.com',
      role: 'developer'
    });
    const secondStart = await request(app)
      .post(`/api/client-requests/${id}/start`)
      .set('Authorization', `Bearer ${secondDeveloper.body.token}`);
    expect(secondStart.body.request.activeDeveloperCount).toBe(2);
    expect((await request(app).get('/api/client-requests')).body.requests[0].activeDeveloperCount).toBe(2);

    expect(
      (
        await request(app)
          .post(`/api/client-requests/${id}/start`)
          .set('Authorization', `Bearer ${client.body.token}`)
      ).status
    ).toBe(403);
    expect((await request(app).post(`/api/client-requests/${id}/start`)).status).toBe(401);
    expect(
      (
        await request(app)
          .post('/api/client-requests/crq_missing/start')
          .set('Authorization', `Bearer ${developer.body.token}`)
      ).status
    ).toBe(404);

    const otherClient = await register(app, {
      name: 'Other Client',
      email: 'other@client.com',
      role: 'client'
    });
    expect(
      (
        await request(app)
          .delete(`/api/client-requests/${id}`)
          .set('Authorization', `Bearer ${otherClient.body.token}`)
      ).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .delete(`/api/client-requests/${id}`)
          .set('Authorization', `Bearer ${client.body.token}`)
      ).status
    ).toBe(200);
    expect((await request(app).get('/api/client-requests')).body.requests).toHaveLength(0);
  });

  it('freezes a client request copied into a developer brief and rejects later edits', async () => {
    const client = await register(app, {
      name: 'Cleo Client',
      email: 'cleo@client.com',
      role: 'client'
    });
    const developer = await register(app, {
      name: 'Dev Patel',
      email: 'dev@studio.com',
      role: 'developer'
    });

    const created = await request(app)
      .post('/api/client-requests')
      .set('Authorization', `Bearer ${client.body.token}`)
      .send(requestPayload());
    const requestId = created.body.request.id;
    await request(app)
      .post(`/api/client-requests/${requestId}/start`)
      .set('Authorization', `Bearer ${developer.body.token}`);

    const source = await request(app).get(`/api/client-requests/${requestId}`);
    const frozen = source.body.request;

    const saved = await request(app)
      .post('/api/briefs')
      .set('Authorization', `Bearer ${developer.body.token}`)
      .send({
        projectTitle: 'A title the developer made up',
        projectType: 'ai_ml',
        userOverrides: { targetDeadline: 'in 2099', budget: '₹9' },
        rawPrompt: `${frozen.summary} Target timeline: ${frozen.timeline}.`,
        result: fakeAnalysis(),
        sourceClientRequest: frozen
      });
    expect(saved.status).toBe(201);
    expect(saved.body.brief).toMatchObject({
      projectTitle: 'Bakery website with online ordering',
      projectType: 'website',
      targetDeadline: 'within 6 weeks',
      budget: '₹1,50,000'
    });
    expect(saved.body.brief.sourceClientRequest).toMatchObject({
      id: requestId,
      timeline: 'within 6 weeks'
    });

    const briefId = saved.body.brief._id;
    const tampered = await request(app)
      .put(`/api/briefs/${briefId}`)
      .set('Authorization', `Bearer ${developer.body.token}`)
      .send({
        projectTitle: 'Tampered title',
        projectType: 'ai_ml',
        userOverrides: { targetDeadline: 'tomorrow', budget: '₹1' },
        rawPrompt: frozen.summary,
        result: fakeAnalysis(),
        sourceClientRequest: { ...frozen, projectTitle: 'Tampered source', timeline: 'tomorrow' }
      });
    expect(tampered.status).toBe(200);
    expect(tampered.body.brief).toMatchObject({
      projectTitle: 'Bakery website with online ordering',
      projectType: 'website',
      targetDeadline: 'within 6 weeks',
      budget: '₹1,50,000'
    });

    const meta = await request(app)
      .patch(`/api/briefs/${briefId}/meta`)
      .set('Authorization', `Bearer ${developer.body.token}`)
      .send({
        projectTitle: 'Another tampered title',
        projectType: 'api_backend',
        targetDeadline: 'next year',
        budget: '₹2',
        tags: ['bakery', 'priority']
      });
    expect(meta.status).toBe(200);
    expect(meta.body.brief).toMatchObject({
      projectTitle: 'Bakery website with online ordering',
      projectType: 'website',
      targetDeadline: 'within 6 weeks',
      budget: '₹1,50,000',
      tags: ['bakery', 'priority']
    });
  });

  it('collects client answers as pending and lets only the owner apply or dismiss them', async () => {
    const owner = await register(app, {
      name: 'Dev Patel',
      email: 'dev@studio.com',
      role: 'developer'
    });
    const ownerToken = owner.body.token;
    const { briefId, shareToken } = await createSharedBrief(app, ownerToken, 'Bakery Website');

    const submitted = await request(app)
      .post(`/api/share/${shareToken}/responses`)
      .send(answersPayload());
    expect(submitted.status).toBe(201);
    expect(submitted.body.share.clientResponses[0]).toMatchObject({
      questionId: 'GAP-GEN_BUDGET',
      answerText: 'Around ₹1,50,000 for launch.',
      status: 'pending'
    });
    expect(JSON.stringify(submitted.body)).not.toContain('respondentUserId');
    expect(JSON.stringify(submitted.body)).not.toContain('dev@studio.com');
    const responseId = submitted.body.share.clientResponses[0].id;

    expect((await request(app).post(`/api/share/${shareToken}/responses`).send({ answers: [] })).status).toBe(400);
    expect(
      (
        await request(app)
          .post(`/api/share/${shareToken}/responses`)
          .send(answersPayload({ answers: [{ questionId: 'GAP-GEN_BUDGET', answerText: '   ' }] }))
      ).status
    ).toBe(400);
    expect(
      (
        await request(app)
          .post(`/api/share/${shareToken}/responses`)
          .send(
            answersPayload({
              answers: [{ questionId: 'GAP-GEN_BUDGET', answerText: 'x'.repeat(2001) }]
            })
          )
      ).status
    ).toBe(400);
    expect(
      (
        await request(app)
          .post(`/api/share/${shareToken}/responses`)
          .send(
            answersPayload({
              answers: Array.from({ length: 13 }, (_, index) => ({
                questionId: `Q-${index}`,
                answerText: 'An answer.'
              }))
            })
          )
      ).status
    ).toBe(400);
    expect(
      (
        await request(app)
          .post(`/api/share/${shareToken}/responses`)
          .send(
            answersPayload({
              answers: [{ questionId: 'GAP-GEN_BUDGET', answerText: 'Budget\u0001 is fine' }]
            })
          )
      ).status
    ).toBe(400);

    const client = await register(app, { name: 'Cleo Client', email: 'cleo@client.com', role: 'client' });
    const clientAnswer = await request(app)
      .post(`/api/share/${shareToken}/responses`)
      .set('Authorization', `Bearer ${client.body.token}`)
      .send({ answers: [{ questionId: 'GAP-GEN_BUDGET', answerText: '₹90,000' }] });
    expect(clientAnswer.status).toBe(201);
    expect(clientAnswer.body.share.clientResponses[0].respondentName).toBe('Cleo Client');

    const ownerView = await request(app)
      .get(`/api/briefs/${briefId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(ownerView.body.brief.clientResponses).toHaveLength(2);
    expect(
      ownerView.body.brief.clientResponses.some((entry) => Boolean(entry.respondentUserId))
    ).toBe(true);

    const outsider = await register(app, { name: 'Other Client', email: 'other@client.com', role: 'client' });
    expect(
      (
        await request(app)
          .patch(`/api/briefs/${briefId}/responses/${responseId}`)
          .set('Authorization', `Bearer ${outsider.body.token}`)
          .send({ status: 'applied' })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/briefs/${briefId}/responses/${responseId}`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ status: 'confirmed' })
      ).status
    ).toBe(400);

    const applied = await request(app)
      .patch(`/api/briefs/${briefId}/responses/${responseId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ status: 'applied' });
    expect(applied.body.response.status).toBe('applied');
    expect(applied.body.response.resolvedAt).toBeTruthy();

    const dismissed = await request(app)
      .patch(`/api/briefs/${briefId}/responses/${responseId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ status: 'dismissed' });
    expect(dismissed.body.response.status).toBe('dismissed');
    const publicAfter = await request(app).get(`/api/share/${shareToken}`);
    expect(publicAfter.body.share.clientResponses.map((entry) => entry.id)).not.toContain(responseId);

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

    await request(app)
      .post(`/api/briefs/${briefId}/share`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ enabled: false });
    expect(
      (await request(app).post(`/api/share/${shareToken}/responses`).send(answersPayload())).status
    ).toBe(404);
  });

  it('requires a direct invite and ties client approval to the reviewed version', async () => {
    const owner = await register(app, {
      name: 'Review Owner',
      email: 'review-owner@example.com',
      role: 'developer'
    });
    const client = await register(app, {
      name: 'Review Client',
      email: 'review-client@example.com',
      role: 'client'
    });
    const ownerToken = owner.body.token;
    const clientToken = client.body.token;

    const originalRequest = 'Create a bakery website.';
    const result = {
      originalRequest,
      context: { domains: ['web'] },
      items: [],
      missingEssentials: [],
      questions: [{ id: 'q1', question: 'What is the budget?', linkedItemIds: [] }]
    };
    const created = await request(app)
      .post('/api/briefs')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ projectTitle: 'Bakery site', rawPrompt: originalRequest, result });
    expect(created.status).toBe(201);
    const id = created.body.brief._id;
    const endpoint = `/api/briefs/${id}/client-review`;
    const get = (token) => request(app).get(endpoint).set('Authorization', `Bearer ${token}`);
    const post = (token, body) =>
      request(app).post(endpoint).set('Authorization', `Bearer ${token}`).send(body);

    expect((await request(app).get(endpoint)).status).toBe(401);
    expect((await get(clientToken)).status).toBe(404);
    const publicLink = await request(app)
      .post(`/api/briefs/${id}/share`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ enabled: true });
    expect(
      (
        await request(app)
          .get(`/api/share/${publicLink.body.shareToken}`)
          .set('Authorization', `Bearer ${clientToken}`)
      ).status
    ).toBe(200);
    expect((await get(clientToken)).status).toBe(404);

    const invite = await request(app)
      .post(`/api/briefs/${id}/access`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: 'review-client@example.com' });
    expect(invite.status).toBe(201);
    const clientId = invite.body.access[0].userId;

    const invited = await get(clientToken);
    expect(invited.body.draft.originalRequest).toBeUndefined();
    const answer = await post(clientToken, {
      kind: 'reply',
      questionKey: invited.body.questions[0].key,
      text: 'Our budget is ₹75,000.'
    });
    expect(answer.status).toBe(201);
    expect((await get(ownerToken)).body.replies[0].text).toBe('Our budget is ₹75,000.');
    expect(
      (await post(ownerToken, { kind: 'reply', questionKey: invited.body.questions[0].key, text: 'Invalid' }))
        .status
    ).toBe(404);
    expect((await post(clientToken, { kind: 'approval', signature: 'no-named-version' })).status).toBe(400);

    const save = async (label) => {
      const updated = await request(app)
        .put(`/api/briefs/${id}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          result: {
            ...result,
            questions: [],
            followUps: [{ clientReplyId: answer.body.entry.id, text: answer.body.entry.text }]
          }
        });
      expect(updated.status).toBe(200);
      const named = await request(app)
        .patch(`/api/briefs/${id}/versions/${updated.body.brief.currentVersion}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ label });
      expect(named.status).toBe(200);
    };

    await save('Agreed scope');
    const reviewed = (await get(clientToken)).body;
    expect(reviewed.replies[0].applied).toBe(true);
    expect(reviewed.version.canApprove).toBe(true);
    const approval = await post(clientToken, {
      kind: 'approval',
      signature: reviewed.version.signature
    });
    expect(approval.status).toBe(201);
    expect(approval.body.entry).toMatchObject({
      version: reviewed.version.number,
      authorName: 'Review Client'
    });
    expect(
      (await post(clientToken, { kind: 'approval', signature: reviewed.version.signature })).body.entry.id
    ).toBe(approval.body.entry.id);

    await save('Revised scope');
    expect(
      (await post(clientToken, { kind: 'approval', signature: reviewed.version.signature })).status
    ).toBe(400);
    expect((await get(ownerToken)).body.approvals).toHaveLength(1);

    const revoked = await request(app)
      .delete(`/api/briefs/${id}/access/${clientId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(revoked.status).toBe(200);
    expect((await get(clientToken)).status).toBe(404);
  });

  it('supports two-way feedback, client-owned projects, and developer-only settings', async () => {
    const owner = await register(app, {
      name: 'Priya Sharma',
      email: 'priya@agency.com',
      role: 'developer'
    });
    const client = await register(app, {
      name: 'Asha Rao',
      email: 'asha@client.com',
      role: 'client'
    });
    const ownerToken = owner.body.token;
    const clientToken = client.body.token;
    const briefId = (await createBrief(app, ownerToken))._id;

    await request(app)
      .post(`/api/briefs/${briefId}/access`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: 'asha@client.com' });

    const asked = await request(app)
      .post(`/api/briefs/${briefId}/feedback`)
      .set('Authorization', `Bearer ${clientToken}`)
      .send({
        targetSection: 'requirements',
        comment: 'Does the Home page include a menu section?',
        kind: 'question'
      });
    expect(asked.body.feedback[0]).toMatchObject({ authorRole: 'client', kind: 'question', status: 'open' });
    const feedbackId = asked.body.feedback[0].id;

    const replied = await request(app)
      .post(`/api/briefs/${briefId}/feedback/${feedbackId}/replies`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ comment: 'Yes, the Home page includes the menu and hours.' });
    expect(replied.body.feedback[0].replies[0].authorRole).toBe('developer');

    const clientReply = await request(app)
      .post(`/api/briefs/${briefId}/feedback/${feedbackId}/replies`)
      .set('Authorization', `Bearer ${clientToken}`)
      .send({ comment: 'Clients can answer developer questions in the same thread.' });
    expect(clientReply.body.feedback[0].replies.at(-1).authorRole).toBe('client');

    const owned = await request(app)
      .post('/api/briefs')
      .set('Authorization', `Bearer ${clientToken}`)
      .send({
        projectTitle: 'Client-owned bakery site',
        rawPrompt: 'We need a bakery website with Home and Contact pages.',
        projectType: 'website'
      });
    expect(owned.status).toBe(201);
    expect(owned.body.brief.ownerRole).toBe('client');
    expect(owned.body.brief.snapshot.mode).toBe('client_authored');
    const ownedId = owned.body.brief._id;

    await request(app)
      .post(`/api/briefs/${ownedId}/access`)
      .set('Authorization', `Bearer ${clientToken}`)
      .send({ email: 'priya@agency.com' });

    const developerList = await request(app)
      .get('/api/briefs')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(developerList.body.briefs[0]).toMatchObject({
      isOwner: false,
      ownerRole: 'client',
      accessRole: 'developer'
    });

    const devQuestion = await request(app)
      .post(`/api/briefs/${ownedId}/feedback`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ comment: 'Should the contact form send email?', kind: 'question' });
    const devQuestionId = devQuestion.body.feedback[0].id;
    const answered = await request(app)
      .post(`/api/briefs/${ownedId}/feedback/${devQuestionId}/replies`)
      .set('Authorization', `Bearer ${clientToken}`)
      .send({ comment: 'Yes, send to hello@bakery.example.' });
    expect(answered.status).toBe(201);
    const resolved = await request(app)
      .patch(`/api/briefs/${ownedId}/feedback/${devQuestionId}`)
      .set('Authorization', `Bearer ${clientToken}`)
      .send({ status: 'resolved' });
    expect(resolved.body.feedback[0].status).toBe('resolved');

    const preview = await request(app)
      .get(`/api/briefs/${ownedId}/share-preview`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(preview.status).toBe(200);
    expect(preview.body.share.projectTitle).toBe('Client-owned bakery site');

    expect(
      (
        await request(app)
          .post('/api/settings/models')
          .set('Authorization', `Bearer ${clientToken}`)
          .send({ provider: 'gemini', apiKey: 'AIzaTestKey123456' })
      ).status
    ).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/settings/test-provider')
          .set('Authorization', `Bearer ${clientToken}`)
          .send({ provider: 'gemini', apiKey: 'AIzaTestKey123456' })
      ).status
    ).toBe(403);
  });
});
