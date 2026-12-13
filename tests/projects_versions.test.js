import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../server/index.js';
import { resetMemoryDb } from '../server/db.js';
import { resetRateLimits } from '../server/inputGuard.js';
import { createVoiceSession } from '../client/src/utils/voiceSession.js';
import {
  deriveProjectType,
  formatVersionTag,
  normalizeTags
} from '../shared/projectMeta.js';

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

async function register(app, email) {
  const res = await request(app).post('/api/auth/register').send({
    name: 'Project Tester',
    email,
    password: 'password123'
  });
  return res.body.token;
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

describe('Project metadata helpers', () => {
  it('maps analysis domains to stable project types', () => {
    expect(deriveProjectType({ domains: ['web'] })).toBe('website');
    expect(deriveProjectType({ domains: ['mobile'] })).toBe('mobile_app');
    expect(deriveProjectType({ domains: ['design'] })).toBe('ui_ux_design');
    expect(deriveProjectType({ domains: ['software_api'] })).toBe('api_backend');
    expect(deriveProjectType({ domains: ['ai_ml'] })).toBe('ai_ml');
    expect(deriveProjectType({ domains: ['general'], rawPrompt: 'no specifics here' })).toBe(
      'general'
    );
  });

  it('formats version tags and normalizes tags', () => {
    expect(formatVersionTag(3)).toBe('v3');
    expect(formatVersionTag(3, 'Client review')).toBe('v3 · Client review');
    expect(normalizeTags([' Bakery ', 'bakery', 'launch', '', 'extra'])).toEqual([
      'Bakery',
      'launch',
      'extra'
    ]);
  });
});

describe('Project filters, metadata, and version control', () => {
  let app;
  let token;

  beforeEach(async () => {
    resetMemoryDb();
    resetRateLimits();
    app = createApp();
    token = await register(app, 'projects@example.com');
  });

  it('filters projects by free text, type, and status', async () => {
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
    await request(app)
      .patch(`/api/briefs/${webId}/meta`)
      .set('Authorization', `Bearer ${token}`)
      .send({ projectType: 'website', projectStatus: 'in_review', tags: ['launch'] });

    const byStatus = await request(app)
      .get('/api/briefs?status=in_review')
      .set('Authorization', `Bearer ${token}`);
    expect(byStatus.body.briefs.map((brief) => brief._id)).toEqual([webId]);
    expect(byStatus.body.briefs[0].tags).toEqual(['launch']);
    expect(byStatus.body.briefs[0].versionTag).toBe('v1');
  });

  it('renames a project through the metadata endpoint', async () => {
    const created = await createBrief(app, token, 'Old Name');
    const id = created.body.brief._id;

    const patched = await request(app)
      .patch(`/api/briefs/${id}/meta`)
      .set('Authorization', `Bearer ${token}`)
      .send({ projectTitle: 'New Name', projectStatus: 'draft' });

    expect(patched.status).toBe(200);
    expect(patched.body.brief.projectTitle).toBe('New Name');
    expect(patched.body.brief.projectStatus).toBe('draft');
  });

  it('creates, labels, pins, restores, and guards project versions', async () => {
    const created = await createBrief(app, token, 'Versioned Project');
    const id = created.body.brief._id;

    const v2 = await request(app)
      .post(`/api/briefs/${id}/versions`)
      .set('Authorization', `Bearer ${token}`)
      .send({ label: 'Client review', note: 'Shared with client' });
    expect(v2.status).toBe(201);
    expect(v2.body.brief.currentVersion).toBe(2);
    expect(v2.body.brief.versions).toHaveLength(2);
    expect(v2.body.brief.versions[1].label).toBe('Client review');

    const pinned = await request(app)
      .patch(`/api/briefs/${id}/versions/2`)
      .set('Authorization', `Bearer ${token}`)
      .send({ pinned: true, label: 'Client approved' });
    expect(pinned.status).toBe(200);
    expect(pinned.body.brief.versions[1].pinned).toBe(true);
    expect(pinned.body.brief.versions[1].label).toBe('Client approved');

    const restored = await request(app)
      .post(`/api/briefs/${id}/versions/1/restore`)
      .set('Authorization', `Bearer ${token}`)
      .send({ note: 'Back to first scope' });
    expect(restored.status).toBe(200);
    expect(restored.body.brief.currentVersion).toBe(3);
    expect(restored.body.brief.versions).toHaveLength(3);
    expect(restored.body.brief.versions[2].note).toBe('Back to first scope');

    const deleted = await request(app)
      .delete(`/api/briefs/${id}/versions/2`)
      .set('Authorization', `Bearer ${token}`);
    expect(deleted.status).toBe(200);
    expect(deleted.body.brief.versions.map((version) => version.version)).toEqual([1, 3]);

    const deleteCurrent = await request(app)
      .delete(`/api/briefs/${id}/versions/3`)
      .set('Authorization', `Bearer ${token}`);
    expect(deleteCurrent.status).toBe(400);
  });

  it('scopes metadata and version changes to the owner', async () => {
    const created = await createBrief(app, token, 'Private Project');
    const id = created.body.brief._id;
    const otherToken = await register(app, 'other-projects@example.com');

    const forbiddenMeta = await request(app)
      .patch(`/api/briefs/${id}/meta`)
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ projectTitle: 'Hijacked' });
    expect(forbiddenMeta.status).toBe(404);

    const forbiddenVersion = await request(app)
      .post(`/api/briefs/${id}/versions`)
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ label: 'Hijacked' });
    expect(forbiddenVersion.status).toBe(404);
  });
});

describe('Voice session timeouts', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('stops once when no speech is detected', () => {
    vi.useFakeTimers();
    const onNoSpeech = vi.fn();
    const onSilence = vi.fn();
    const session = createVoiceSession({ onNoSpeech, onSilence });

    session.start();
    vi.advanceTimersByTime(6999);
    expect(onNoSpeech).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onNoSpeech).toHaveBeenCalledTimes(1);
    expect(onSilence).not.toHaveBeenCalled();
    expect(session.isActive()).toBe(false);
  });

  it('stops after speech followed by silence', () => {
    vi.useFakeTimers();
    const onNoSpeech = vi.fn();
    const onSilence = vi.fn();
    const session = createVoiceSession({ onNoSpeech, onSilence });

    session.start();
    vi.advanceTimersByTime(2000);
    session.noteActivity(true);
    vi.advanceTimersByTime(6999);
    expect(onSilence).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onSilence).toHaveBeenCalledTimes(1);
    expect(onNoSpeech).not.toHaveBeenCalled();
    expect(session.hasSpeech()).toBe(true);
  });

  it('does not fire callbacks after a manual stop', () => {
    vi.useFakeTimers();
    const onNoSpeech = vi.fn();
    const onSilence = vi.fn();
    const session = createVoiceSession({ onNoSpeech, onSilence });

    session.start();
    session.stop();
    vi.advanceTimersByTime(20000);
    expect(onNoSpeech).not.toHaveBeenCalled();
    expect(onSilence).not.toHaveBeenCalled();
  });
});
