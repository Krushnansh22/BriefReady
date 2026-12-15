import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../server/index.js';
import { resetMemoryDb, seedDemoAccounts } from '../server/db.js';
import { resetRateLimits } from '../server/inputGuard.js';
import { EMAIL_REGEX, isRealName, DEMO_ACCOUNT, DEMO_CLIENT_ACCOUNT } from '../shared/authRules.js';

const REQUEST_TEXT =
  'We need a bakery website with Home and Contact pages. We do not need a blog. Launch by 15 March.';

function fakeAnalysis() {
  return {
    analysisId: 'an_access',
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
  const res = await request(app)
    .post('/api/auth/register')
    .send({ name, email, password: 'password123', role });
  return res;
}

async function createBrief(app, token) {
  return request(app)
    .post('/api/briefs')
    .set('Authorization', `Bearer ${token}`)
    .send({
      projectTitle: 'Bakery Website',
      rawPrompt: REQUEST_TEXT,
      result: fakeAnalysis(),
      userOverrides: {},
      assumptionLedger: []
    });
}

describe('Account roles and identity validation rules', () => {
  it('validates real names and standard emails', () => {
    expect(isRealName('Priya Sharma')).toBe(true);
    expect(isRealName('   ')).toBe(false);
    expect(isRealName('12345')).toBe(false);
    expect(isRealName('A')).toBe(false);
    expect(EMAIL_REGEX.test('priya@agency.com')).toBe(true);
    expect(EMAIL_REGEX.test('priya@agency')).toBe(false);
    expect(EMAIL_REGEX.test('priya agency@mail.com')).toBe(false);
  });
});

describe('Role-aware registration, login, sharing, and feedback', () => {
  let app;

  beforeEach(() => {
    resetMemoryDb();
    resetRateLimits();
    app = createApp();
  });

  it('defaults to developer and rejects invalid roles, names, and emails', async () => {
    const ok = await register(app, {
      name: 'Priya Sharma',
      email: 'priya@agency.com'
    });
    expect(ok.status).toBe(201);
    expect(ok.body.user.role).toBe('developer');

    const developer = await register(app, {
      name: 'Dev Patel',
      email: 'dev@studio.com',
      role: 'developer'
    });
    expect(developer.status).toBe(201);
    expect(developer.body.user.role).toBe('developer');

    const badRole = await register(app, {
      name: 'Role Tester',
      email: 'role@example.com',
      role: 'manager'
    });
    expect(badRole.status).toBe(400);

    const badName = await register(app, {
      name: '12345',
      email: 'name@example.com'
    });
    expect(badName.status).toBe(400);

    const badEmail = await register(app, {
      name: 'Email Tester',
      email: 'email@invalid'
    });
    expect(badEmail.status).toBe(400);
  });

  it('seeds working demo developer and demo client accounts', async () => {
    const seeded = await seedDemoAccounts();
    expect(seeded.developer?.role).toBe('developer');
    expect(seeded.client?.role).toBe('client');

    const devLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: DEMO_ACCOUNT.email, password: DEMO_ACCOUNT.password });
    expect(devLogin.status).toBe(200);
    expect(devLogin.body.user.role).toBe('developer');

    const clientLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: DEMO_CLIENT_ACCOUNT.email, password: DEMO_CLIENT_ACCOUNT.password });
    expect(clientLogin.status).toBe(200);
    expect(clientLogin.body.user.role).toBe('client');
  });

  it('registers and signs in both developer and client roles', async () => {
    const dev = await register(app, {
      name: 'Dev Patel',
      email: 'dev@studio.com',
      role: 'developer'
    });
    const client = await register(app, {
      name: 'Cleo Client',
      email: 'cleo@client.com',
      role: 'client'
    });
    expect(dev.body.user.role).toBe('developer');
    expect(client.body.user.role).toBe('client');

    const devLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'dev@studio.com', password: 'password123', role: 'developer' });
    expect(devLogin.status).toBe(200);

    const clientLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'cleo@client.com', password: 'password123', role: 'client' });
    expect(clientLogin.status).toBe(200);
  });

  it('returns 403 when the sign-in role does not match the account role', async () => {
    await register(app, {
      name: 'Priya Sharma',
      email: 'priya@agency.com',
      role: 'client'
    });

    const mismatch = await request(app)
      .post('/api/auth/login')
      .send({ email: 'priya@agency.com', password: 'password123', role: 'developer' });
    expect(mismatch.status).toBe(403);

    const match = await request(app)
      .post('/api/auth/login')
      .send({ email: 'priya@agency.com', password: 'password123', role: 'client' });
    expect(match.status).toBe(200);
    expect(match.body.user.role).toBe('client');

    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${match.body.token}`);
    expect(me.body.user.role).toBe('client');
  });

  it('scopes reads to shared access while keeping writes owner-only', async () => {
    const owner = await register(app, {
      name: 'Priya Sharma',
      email: 'priya@agency.com',
      role: 'developer'
    });
    const developer = await register(app, {
      name: 'Dev Patel',
      email: 'dev@studio.com',
      role: 'developer'
    });
    const ownerToken = owner.body.token;
    const devToken = developer.body.token;

    const created = await createBrief(app, ownerToken);
    expect(created.status).toBe(201);
    const briefId = created.body.brief._id;

    // Shared developer has no access until the owner shares or grants it.
    const before = await request(app)
      .get(`/api/briefs/${briefId}`)
      .set('Authorization', `Bearer ${devToken}`);
    expect(before.status).toBe(404);
    const devListBefore = await request(app)
      .get('/api/briefs')
      .set('Authorization', `Bearer ${devToken}`);
    expect(devListBefore.body.briefs).toHaveLength(0);

    const share = await request(app)
      .post(`/api/briefs/${briefId}/share`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ enabled: true });
    expect(share.status).toBe(200);
    expect(share.body.shareToken).toBeTruthy();

    // Opening the public share link while signed in records the viewer.
    const publicView = await request(app)
      .get(`/api/share/${share.body.shareToken}`)
      .set('Authorization', `Bearer ${devToken}`);
    expect(publicView.status).toBe(200);
    expect(publicView.body.share.projectTitle).toBeTruthy();

    const access = await request(app)
      .get(`/api/briefs/${briefId}/access`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(access.status).toBe(200);
    expect(access.body.access).toHaveLength(1);
    expect(access.body.access[0]).toMatchObject({
      name: 'Dev Patel',
      email: 'dev@studio.com',
      role: 'developer',
      grantedVia: 'share_link'
    });

    const sharedRead = await request(app)
      .get(`/api/briefs/${briefId}`)
      .set('Authorization', `Bearer ${devToken}`);
    expect(sharedRead.status).toBe(200);
    expect(sharedRead.body.brief.isOwner).toBe(false);
    expect(sharedRead.body.brief.accessRole).toBe('developer');
    expect(sharedRead.body.brief.shareToken).toBeUndefined();

    const devList = await request(app)
      .get('/api/briefs')
      .set('Authorization', `Bearer ${devToken}`);
    expect(devList.body.briefs).toHaveLength(1);
    expect(devList.body.briefs[0].isOwner).toBe(false);

    const forbiddenWrite = await request(app)
      .put(`/api/briefs/${briefId}`)
      .set('Authorization', `Bearer ${devToken}`)
      .send({ projectTitle: 'Hijacked', result: fakeAnalysis() });
    expect(forbiddenWrite.status).toBe(404);

    // The public payload must never expose owner identifiers or access lists.
    const anonymous = await request(app).get(`/api/share/${share.body.shareToken}`);
    expect(anonymous.status).toBe(200);
    expect(anonymous.body.share.userId).toBeUndefined();
    expect(anonymous.body.share.shareToken).toBeUndefined();
    expect(anonymous.body.share.sharedWith).toBeUndefined();
    expect(anonymous.body.share.developerFeedback).toBeUndefined();
    expect(JSON.stringify(anonymous.body)).not.toContain('priya@agency.com');
  });

  it('grants and revokes direct access by registered email', async () => {
    const owner = await register(app, {
      name: 'Priya Sharma',
      email: 'priya@agency.com',
      role: 'developer'
    });
    const developer = await register(app, {
      name: 'Dev Patel',
      email: 'dev@studio.com',
      role: 'developer'
    });
    const ownerToken = owner.body.token;
    const devToken = developer.body.token;
    const briefId = (await createBrief(app, ownerToken)).body.brief._id;

    const unknown = await request(app)
      .post(`/api/briefs/${briefId}/access`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: 'nobody@example.com' });
    expect(unknown.status).toBe(404);

    const granted = await request(app)
      .post(`/api/briefs/${briefId}/access`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: 'dev@studio.com' });
    expect(granted.status).toBe(201);
    expect(granted.body.access).toHaveLength(1);
    expect(granted.body.access[0].grantedVia).toBe('direct');

    const readable = await request(app)
      .get(`/api/briefs/${briefId}`)
      .set('Authorization', `Bearer ${devToken}`);
    expect(readable.status).toBe(200);

    const revoked = await request(app)
      .delete(`/api/briefs/${briefId}/access/${granted.body.access[0].userId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(revoked.status).toBe(200);
    expect(revoked.body.access).toHaveLength(0);

    const afterRevoke = await request(app)
      .get(`/api/briefs/${briefId}`)
      .set('Authorization', `Bearer ${devToken}`);
    expect(afterRevoke.status).toBe(404);
  });

  it('accepts text and voice feedback from shared developers and lets the owner update status', async () => {
    const owner = await register(app, {
      name: 'Priya Sharma',
      email: 'priya@agency.com',
      role: 'developer'
    });
    const developer = await register(app, {
      name: 'Dev Patel',
      email: 'dev@studio.com',
      role: 'developer'
    });
    const ownerToken = owner.body.token;
    const devToken = developer.body.token;
    const briefId = (await createBrief(app, ownerToken)).body.brief._id;

    await request(app)
      .post(`/api/briefs/${briefId}/access`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: 'dev@studio.com' });

    const textFeedback = await request(app)
      .post(`/api/briefs/${briefId}/feedback`)
      .set('Authorization', `Bearer ${devToken}`)
      .send({ targetSection: 'requirements', targetItemId: 'REQ-001', comment: 'Add a booking flow.', source: 'text' });
    expect(textFeedback.status).toBe(201);
    expect(textFeedback.body.feedback).toHaveLength(1);
    expect(textFeedback.body.feedback[0]).toMatchObject({
      authorName: 'Dev Patel',
      authorRole: 'developer',
      comment: 'Add a booking flow.',
      source: 'text',
      status: 'open'
    });

    const voiceFeedback = await request(app)
      .post(`/api/briefs/${briefId}/feedback`)
      .set('Authorization', `Bearer ${devToken}`)
      .send({ targetSection: 'general', comment: 'Clarify the launch date.', source: 'voice' });
    expect(voiceFeedback.status).toBe(201);
    expect(voiceFeedback.body.feedback).toHaveLength(2);
    expect(voiceFeedback.body.feedback[1].source).toBe('voice');

    const ownerView = await request(app)
      .get(`/api/briefs/${briefId}/feedback`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(ownerView.status).toBe(200);
    expect(ownerView.body.isOwner).toBe(true);
    expect(ownerView.body.feedback).toHaveLength(2);

    const feedbackId = ownerView.body.feedback[0].id;
    const acknowledged = await request(app)
      .patch(`/api/briefs/${briefId}/feedback/${feedbackId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ status: 'acknowledged' });
    expect(acknowledged.status).toBe(200);
    expect(acknowledged.body.feedback[0].status).toBe('acknowledged');

    // Shared developers can add feedback but cannot change its status.
    const forbidden = await request(app)
      .patch(`/api/briefs/${briefId}/feedback/${feedbackId}`)
      .set('Authorization', `Bearer ${devToken}`)
      .send({ status: 'resolved' });
    expect(forbidden.status).toBe(404);

    const empty = await request(app)
      .post(`/api/briefs/${briefId}/feedback`)
      .set('Authorization', `Bearer ${devToken}`)
      .send({ comment: '   ' });
    expect(empty.status).toBe(400);
  });
});
