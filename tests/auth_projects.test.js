import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../server/index.js';
import { resetMemoryDb, seedDemoAccounts } from '../server/db.js';
import { resetRateLimits } from '../server/inputGuard.js';
import { DEMO_ACCOUNT, DEMO_CLIENT_ACCOUNT } from '../shared/authRules.js';

const REQUEST_TEXT =
  'We need a bakery website with Home and Contact pages. We do not need a blog. Launch by 15 March.';

function fakeAnalysis(overrides = {}) {
  return {
    analysisId: 'an_projects',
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
    stageTimings: {},
    ...overrides
  };
}

async function register(app, email, role) {
  return request(app)
    .post('/api/auth/register')
    .send({ name: 'Project Tester', email, password: 'password123', ...(role ? { role } : {}) });
}

function createBrief(app, token, title = 'Bakery Website', extra = {}) {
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

describe('Accounts, projects, versions, and sharing', () => {
  let app;

  beforeEach(() => {
    resetMemoryDb();
    resetRateLimits();
    app = createApp();
  });

  it('registers, signs in, validates roles, and seeds demo accounts', async () => {
    const defaultUser = await request(app).post('/api/auth/register').send({
      name: 'Priya Sharma',
      email: 'priya@agency.com',
      password: 'password123'
    });
    expect(defaultUser.status).toBe(201);
    expect(defaultUser.body.user.role).toBe('developer');

    const client = await register(app, 'cleo@client.com', 'client');
    expect(client.status).toBe(201);
    expect(client.body.user.role).toBe('client');

    expect(
      (
        await request(app).post('/api/auth/register').send({
          name: 'Priya Sharma',
          email: 'priya@agency.com',
          password: 'password123'
        })
      ).status
    ).toBe(409);
    expect((await register(app, 'role@example.com', 'manager')).status).toBe(400);
    expect(
      (
        await request(app).post('/api/auth/register').send({
          name: '12345',
          email: 'name@example.com',
          password: 'password123'
        })
      ).status
    ).toBe(400);
    expect(
      (
        await request(app).post('/api/auth/register').send({
          name: 'Email Tester',
          email: 'email@invalid',
          password: 'password123'
        })
      ).status
    ).toBe(400);

    const devLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'priya@agency.com', password: 'password123', role: 'developer' });
    expect(devLogin.status).toBe(200);
    expect(
      (
        await request(app)
          .post('/api/auth/login')
          .send({ email: 'priya@agency.com', password: 'password123', role: 'client' })
      ).status
    ).toBe(403);

    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${devLogin.body.token}`);
    expect(me.body.user.name).toBe('Priya Sharma');
    expect((await request(app).get('/api/auth/me')).status).toBe(401);

    await seedDemoAccounts();
    const demoDev = await request(app)
      .post('/api/auth/login')
      .send({ email: DEMO_ACCOUNT.email, password: DEMO_ACCOUNT.password });
    const demoClient = await request(app)
      .post('/api/auth/login')
      .send({ email: DEMO_CLIENT_ACCOUNT.email, password: DEMO_CLIENT_ACCOUNT.password });
    expect(demoDev.body.user.role).toBe('developer');
    expect(demoClient.body.user.role).toBe('client');
  });

  it('scopes briefs to their owner and manages autosaved revisions', async () => {
    const owner = await register(app, 'owner@example.com');
    const other = await register(app, 'other@example.com');
    const ownerToken = owner.body.token;
    const otherToken = other.body.token;

    const created = await createBrief(app, ownerToken, 'Owned Brief');
    expect(created.status).toBe(201);
    const briefId = created.body.brief._id;

    const list = await request(app)
      .get('/api/briefs')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(list.status).toBe(200);
    expect(list.body.briefs).toHaveLength(1);
    expect(list.body.briefs[0].snapshot).toBeUndefined();
    expect(list.body.briefs[0].versions).toBeUndefined();
    expect(list.body.briefs[0].shareToken).toBeUndefined();

    expect(
      (await request(app).get('/api/briefs').set('Authorization', `Bearer ${otherToken}`)).body
        .briefs
    ).toHaveLength(0);
    expect(
      (
        await request(app)
          .get(`/api/briefs/${briefId}`)
          .set('Authorization', `Bearer ${otherToken}`)
      ).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .delete(`/api/briefs/${briefId}`)
          .set('Authorization', `Bearer ${otherToken}`)
      ).status
    ).toBe(404);

    const draft = await createBrief(app, ownerToken, 'Autosaved Brief', { autosave: true });
    const draftId = draft.body.brief._id;
    expect(draft.body.brief.currentVersion).toBe(1);
    expect(draft.body.brief.versions[0].auto).toBe(true);

    const secondAutosave = await request(app)
      .put(`/api/briefs/${draftId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        result: fakeAnalysis(),
        userOverrides: { budget: '₹75,000' },
        autosave: true,
        note: 'Autosaved workspace'
      });
    expect(secondAutosave.body.brief.currentVersion).toBe(1);
    expect(secondAutosave.body.brief.versions).toHaveLength(1);
    expect(secondAutosave.body.brief.versions[0].auto).toBe(true);

    const explicit = await request(app)
      .put(`/api/briefs/${draftId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        result: fakeAnalysis(),
        userOverrides: { budget: '₹75,000' },
        autosave: false,
        note: 'Saved workspace'
      });
    expect(explicit.body.brief.currentVersion).toBe(1);
    expect(explicit.body.brief.versions[0].auto).toBe(false);

    const nextRevision = await request(app)
      .put(`/api/briefs/${draftId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ result: fakeAnalysis(), userOverrides: { budget: '₹90,000' }, note: 'Raised budget' });
    expect(nextRevision.body.brief.currentVersion).toBe(2);
    expect(nextRevision.body.brief.versions).toHaveLength(2);
    expect(nextRevision.body.brief.versions[1].diffFromPrevious).toBeTruthy();

    expect(
      (
        await request(app)
          .delete(`/api/briefs/${briefId}`)
          .set('Authorization', `Bearer ${ownerToken}`)
      ).status
    ).toBe(200);
    expect(
      (
        await request(app)
          .get(`/api/briefs/${briefId}`)
          .set('Authorization', `Bearer ${ownerToken}`)
      ).status
    ).toBe(404);
  });

  it('filters projects and updates their metadata', async () => {
    const owner = await register(app, 'filters@example.com');
    const token = owner.body.token;

    const web = await createBrief(app, token, 'Bakery Website');
    await createBrief(app, token, 'Mobile Companion', {
      rawPrompt: 'We need an iOS app with order tracking and push notifications.',
      result: fakeAnalysis({
        originalRequest: 'We need an iOS app with order tracking and push notifications.',
        context: { domains: ['mobile'], projectShape: 'new_build', deliveryModel: 'unknown' }
      })
    });

    const byType = await request(app)
      .get('/api/briefs?type=mobile_app')
      .set('Authorization', `Bearer ${token}`);
    expect(byType.body.briefs.map((brief) => brief.projectTitle)).toEqual(['Mobile Companion']);
    expect(byType.body.briefs[0].projectTypeLabel).toBe('Mobile App');

    const byQuery = await request(app)
      .get('/api/briefs?q=bakery')
      .set('Authorization', `Bearer ${token}`);
    expect(byQuery.body.briefs.map((brief) => brief.projectTitle)).toEqual(['Bakery Website']);

    const webId = web.body.brief._id;
    const patched = await request(app)
      .patch(`/api/briefs/${webId}/meta`)
      .set('Authorization', `Bearer ${token}`)
      .send({ projectTitle: 'Bakery Launch', projectStatus: 'in_review', tags: ['launch'] });
    expect(patched.status).toBe(200);
    expect(patched.body.brief).toMatchObject({ projectTitle: 'Bakery Launch', projectStatus: 'in_review' });

    const byStatus = await request(app)
      .get('/api/briefs?status=in_review')
      .set('Authorization', `Bearer ${token}`);
    expect(byStatus.body.briefs.map((brief) => brief._id)).toEqual([webId]);
    expect(byStatus.body.briefs[0].tags).toEqual(['launch']);
    expect(byStatus.body.briefs[0].versionTag).toBe('v1');

    const outsider = await register(app, 'outsider@example.com');
    expect(
      (
        await request(app)
          .patch(`/api/briefs/${webId}/meta`)
          .set('Authorization', `Bearer ${outsider.body.token}`)
          .send({ projectTitle: 'Hijacked' })
      ).status
    ).toBe(404);
  });

  it('creates, labels, pins, restores, and guards project versions', async () => {
    const owner = await register(app, 'versions@example.com');
    const token = owner.body.token;
    const created = await createBrief(app, token, 'Versioned Project');
    const id = created.body.brief._id;

    const v2 = await request(app)
      .post(`/api/briefs/${id}/versions`)
      .set('Authorization', `Bearer ${token}`)
      .send({ label: 'Client review', note: 'Shared with client' });
    expect(v2.status).toBe(201);
    expect(v2.body.brief.currentVersion).toBe(2);
    expect(v2.body.brief.versions[1].label).toBe('Client review');

    const pinned = await request(app)
      .patch(`/api/briefs/${id}/versions/2`)
      .set('Authorization', `Bearer ${token}`)
      .send({ pinned: true, label: 'Client approved' });
    expect(pinned.body.brief.versions[1]).toMatchObject({ pinned: true, label: 'Client approved' });

    const restored = await request(app)
      .post(`/api/briefs/${id}/versions/1/restore`)
      .set('Authorization', `Bearer ${token}`)
      .send({ note: 'Back to first scope' });
    expect(restored.status).toBe(200);
    expect(restored.body.brief.currentVersion).toBe(3);
    expect(restored.body.brief.versions[2].note).toBe('Back to first scope');

    const deleted = await request(app)
      .delete(`/api/briefs/${id}/versions/2`)
      .set('Authorization', `Bearer ${token}`);
    expect(deleted.body.brief.versions.map((version) => version.version)).toEqual([1, 3]);
    expect(
      (
        await request(app)
          .delete(`/api/briefs/${id}/versions/3`)
          .set('Authorization', `Bearer ${token}`)
      ).status
    ).toBe(400);

    const outsider = await register(app, 'versions-outsider@example.com');
    expect(
      (
        await request(app)
          .post(`/api/briefs/${id}/versions`)
          .set('Authorization', `Bearer ${outsider.body.token}`)
          .send({ label: 'Hijacked' })
      ).status
    ).toBe(404);
  });

  it('shares a sanitized public link and grants direct access by email', async () => {
    const owner = await register(app, 'share-owner@example.com');
    const viewer = await register(app, 'share-viewer@example.com');
    const ownerToken = owner.body.token;
    const viewerToken = viewer.body.token;
    const id = (await createBrief(app, ownerToken, 'Shared Bakery Brief')).body.brief._id;

    expect((await request(app).get(`/api/briefs/${id}/share-preview`)).status).toBe(401);
    const preview = await request(app)
      .get(`/api/briefs/${id}/share-preview`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(preview.status).toBe(200);
    expect(preview.body.share.originalRequest).toBeUndefined();

    const share = await request(app)
      .post(`/api/briefs/${id}/share`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ enabled: true });
    expect(share.body).toMatchObject({ shareEnabled: true });
    expect(share.body.shareToken).toBeTruthy();

    const publicView = await request(app).get(`/api/share/${share.body.shareToken}`);
    expect(publicView.status).toBe(200);
    expect(publicView.body.share.projectTitle).toBe('Shared Bakery Brief');
    expect(publicView.body.share.currentVersion).toBe(1);
    const serialized = JSON.stringify(publicView.body);
    expect(serialized).not.toContain('share-owner@example.com');
    expect(serialized).not.toContain('passwordHash');
    expect(serialized).not.toContain('userId');

    expect((await request(app).get('/api/share/not-a-real-token')).status).toBe(404);
    expect(
      (await request(app).post(`/api/briefs/${id}/share`).send({ enabled: true })).status
    ).toBe(401);

    await request(app)
      .post(`/api/briefs/${id}/share`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ enabled: false });
    expect((await request(app).get(`/api/share/${share.body.shareToken}`)).status).toBe(404);

    expect(
      (
        await request(app)
          .post(`/api/briefs/${id}/access`)
          .set('Authorization', `Bearer ${ownerToken}`)
          .send({ email: 'nobody@example.com' })
      ).status
    ).toBe(404);

    const granted = await request(app)
      .post(`/api/briefs/${id}/access`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: 'share-viewer@example.com' });
    expect(granted.status).toBe(201);
    expect(granted.body.access[0].grantedVia).toBe('direct');

    const sharedRead = await request(app)
      .get(`/api/briefs/${id}`)
      .set('Authorization', `Bearer ${viewerToken}`);
    expect(sharedRead.status).toBe(200);
    expect(sharedRead.body.brief).toMatchObject({
      isOwner: false,
      accessRole: 'developer'
    });
    expect(sharedRead.body.brief.shareToken).toBeUndefined();
    expect(
      (
        await request(app)
          .put(`/api/briefs/${id}`)
          .set('Authorization', `Bearer ${viewerToken}`)
          .send({ projectTitle: 'Hijacked', result: fakeAnalysis() })
      ).status
    ).toBe(404);

    const revoked = await request(app)
      .delete(`/api/briefs/${id}/access/${granted.body.access[0].userId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(revoked.status).toBe(200);
    expect(
      (
        await request(app)
          .get(`/api/briefs/${id}`)
          .set('Authorization', `Bearer ${viewerToken}`)
      ).status
    ).toBe(404);
  });
});
