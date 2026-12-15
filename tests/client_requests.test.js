import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../server/index.js';
import { resetMemoryDb } from '../server/db.js';
import { resetRateLimits } from '../server/inputGuard.js';

const REQUEST_TEXT =
  'We need a bakery website with Home and Contact pages. We do not need a blog. Launch by 15 March.';

function fakeAnalysis() {
  return {
    analysisId: 'an_client_requests',
    requestHash: 'hash',
    originalRequest: REQUEST_TEXT,
    mode: 'degraded_rules_only',
    provider: 'rules_only',
    isProjectRequest: true,
    context: { domains: ['web'], projectShape: 'new_build', deliveryModel: 'unknown' },
    flags: { degradedMode: true, isLowSignal: false, coversEssentials: false },
    counts: { confirmed: 0, unclear: 0, missing: 0, userConfirmed: 0, questions: 0 },
    items: [],
    conflicts: [],
    missingEssentials: [],
    recommendedConsiderations: [],
    suggestions: [],
    questions: [],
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

describe('Client project requests and role boundaries', () => {
  let app;
  let client;
  let developer;

  beforeEach(async () => {
    resetMemoryDb();
    resetRateLimits();
    app = createApp();
    client = await register(app, {
      name: 'Cleo Client',
      email: 'cleo@client.com',
      role: 'client'
    });
    developer = await register(app, {
      name: 'Dev Patel',
      email: 'dev@studio.com',
      role: 'developer'
    });
  });

  it('lets clients post a lightweight project request and keeps the public board sanitized', async () => {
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

    const board = await request(app).get('/api/client-requests');
    expect(board.status).toBe(200);
    expect(board.body.requests).toHaveLength(1);
    expect(board.body.requests[0].clientName).toBe('Cleo Client');
    expect(board.body.requests[0].clientEmail).toBeUndefined();
    expect(board.body.requests[0].userId).toBeUndefined();
    expect(JSON.stringify(board.body)).not.toContain('cleo@client.com');

    const single = await request(app).get(`/api/client-requests/${created.body.request.id}`);
    expect(single.status).toBe(200);
    expect(single.body.request.summary).toContain('five-page bakery site');

    const mine = await request(app)
      .get('/api/client-requests/mine')
      .set('Authorization', `Bearer ${client.body.token}`);
    expect(mine.status).toBe(200);
    expect(mine.body.requests).toHaveLength(1);
  });

  it('rejects empty, malformed, and undersized requests', async () => {
    const empty = await request(app)
      .post('/api/client-requests')
      .set('Authorization', `Bearer ${client.body.token}`)
      .send({});
    expect(empty.status).toBe(400);

    const shortSummary = await request(app)
      .post('/api/client-requests')
      .set('Authorization', `Bearer ${client.body.token}`)
      .send(requestPayload({ summary: 'too short' }));
    expect(shortSummary.status).toBe(400);

    const controlChars = await request(app)
      .post('/api/client-requests')
      .set('Authorization', `Bearer ${client.body.token}`)
      .send(requestPayload({ summary: 'A valid summary with a bad \u0001 character.' }));
    expect(controlChars.status).toBe(400);
  });

  it('blocks developers and anonymous visitors from posting client requests', async () => {
    const asDeveloper = await request(app)
      .post('/api/client-requests')
      .set('Authorization', `Bearer ${developer.body.token}`)
      .send(requestPayload());
    expect(asDeveloper.status).toBe(403);

    const anonymous = await request(app).post('/api/client-requests').send(requestPayload());
    expect(anonymous.status).toBe(401);
  });

  it('tracks active developers on a request without exposing their identities', async () => {
    const created = await request(app)
      .post('/api/client-requests')
      .set('Authorization', `Bearer ${client.body.token}`)
      .send(requestPayload());
    const id = created.body.request.id;

    const firstStart = await request(app)
      .post(`/api/client-requests/${id}/start`)
      .set('Authorization', `Bearer ${developer.body.token}`);
    expect(firstStart.status).toBe(200);
    expect(firstStart.body.request).toMatchObject({
      id,
      status: 'in_progress',
      activeDeveloperCount: 1
    });
    expect(firstStart.body.request.developers).toBeUndefined();
    expect(JSON.stringify(firstStart.body)).not.toContain('dev@studio.com');
    expect(JSON.stringify(firstStart.body)).not.toContain(developer.body.user._id);

    // Starting twice is idempotent.
    const repeatStart = await request(app)
      .post(`/api/client-requests/${id}/start`)
      .set('Authorization', `Bearer ${developer.body.token}`);
    expect(repeatStart.status).toBe(200);
    expect(repeatStart.body.request.activeDeveloperCount).toBe(1);

    const secondDeveloper = await register(app, {
      name: 'Rae Developer',
      email: 'rae@studio.com',
      role: 'developer'
    });
    const secondStart = await request(app)
      .post(`/api/client-requests/${id}/start`)
      .set('Authorization', `Bearer ${secondDeveloper.body.token}`);
    expect(secondStart.status).toBe(200);
    expect(secondStart.body.request.activeDeveloperCount).toBe(2);

    const board = await request(app).get('/api/client-requests');
    expect(board.body.requests[0].activeDeveloperCount).toBe(2);
    expect(JSON.stringify(board.body)).not.toContain('rae@studio.com');
    expect(JSON.stringify(board.body)).not.toContain('dev@studio.com');
    expect(JSON.stringify(board.body)).not.toContain('developers');
  });

  it('blocks clients and anonymous visitors from starting work, and rejects unknown requests', async () => {
    const created = await request(app)
      .post('/api/client-requests')
      .set('Authorization', `Bearer ${client.body.token}`)
      .send(requestPayload());
    const id = created.body.request.id;

    const asClient = await request(app)
      .post(`/api/client-requests/${id}/start`)
      .set('Authorization', `Bearer ${client.body.token}`);
    expect(asClient.status).toBe(403);

    const anonymous = await request(app).post(`/api/client-requests/${id}/start`);
    expect(anonymous.status).toBe(401);

    const missing = await request(app)
      .post('/api/client-requests/crq_missing/start')
      .set('Authorization', `Bearer ${developer.body.token}`);
    expect(missing.status).toBe(404);
  });

  it('lets only the owning client delete a request', async () => {
    const created = await request(app)
      .post('/api/client-requests')
      .set('Authorization', `Bearer ${client.body.token}`)
      .send(requestPayload());
    const id = created.body.request.id;

    const otherClient = await register(app, {
      name: 'Other Client',
      email: 'other@client.com',
      role: 'client'
    });

    const forbidden = await request(app)
      .delete(`/api/client-requests/${id}`)
      .set('Authorization', `Bearer ${otherClient.body.token}`);
    expect(forbidden.status).toBe(404);

    const deleted = await request(app)
      .delete(`/api/client-requests/${id}`)
      .set('Authorization', `Bearer ${client.body.token}`);
    expect(deleted.status).toBe(200);

    const board = await request(app).get('/api/client-requests');
    expect(board.body.requests).toHaveLength(0);
  });

  it('keeps analysed brief creation developer-only', async () => {
    const clientAnalyze = await request(app)
      .post('/api/analyze')
      .set('Authorization', `Bearer ${client.body.token}`)
      .send({ requestText: REQUEST_TEXT });
    expect(clientAnalyze.status).toBe(403);

    const clientCreate = await request(app)
      .post('/api/briefs')
      .set('Authorization', `Bearer ${client.body.token}`)
      .send({ projectTitle: 'Bakery', rawPrompt: REQUEST_TEXT, result: fakeAnalysis() });
    expect(clientCreate.status).toBe(403);

    const developerCreate = await request(app)
      .post('/api/briefs')
      .set('Authorization', `Bearer ${developer.body.token}`)
      .send({ projectTitle: 'Bakery', rawPrompt: REQUEST_TEXT, result: fakeAnalysis() });
    expect(developerCreate.status).toBe(201);
  });
});
