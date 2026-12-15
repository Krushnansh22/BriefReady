import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../server/index.js';

describe('Private client review', () => {
  it('requires a direct invite, collects replies, and keeps approval tied to the reviewed version', async () => {
    const app = createApp();
    async function register(name, email, role) {
      const response = await request(app).post('/api/auth/register').send({ name, email, password: 'test-password', role });
      expect(response.status).toBe(201);
      return response.body.token;
    }
    const owner = await register('Review Owner', 'review-owner@example.com', 'developer');
    const client = await register('Review Client', 'review-client@example.com', 'client');
    const originalRequest = 'Create a bakery website.';
    const result = {
      originalRequest, context: { domains: ['web'] }, items: [], missingEssentials: [],
      questions: [{ id: 'q1', question: 'What is the budget?', linkedItemIds: [] }]
    };
    const created = await request(app).post('/api/briefs').auth(owner, { type: 'bearer' })
      .send({ projectTitle: 'Bakery site', rawPrompt: originalRequest, result });
    expect(created.status).toBe(201);
    const id = created.body.brief._id;
    const endpoint = `/api/briefs/${id}/client-review`;
    const get = (token) => request(app).get(endpoint).auth(token, { type: 'bearer' });
    const post = (token, body) => request(app).post(endpoint).auth(token, { type: 'bearer' }).send(body);

    expect((await request(app).get(endpoint)).status).toBe(401);
    expect((await get(client)).status).toBe(404);
    const publicLink = await request(app).post(`/api/briefs/${id}/share`).auth(owner, { type: 'bearer' }).send({ enabled: true });
    const publicView = await request(app).get(`/api/share/${publicLink.body.shareToken}`).auth(client, { type: 'bearer' });
    expect(publicView.status).toBe(200);
    expect((await get(client)).status).toBe(404);
    const invite = await request(app).post(`/api/briefs/${id}/access`).auth(owner, { type: 'bearer' })
      .send({ email: 'review-client@example.com' });
    expect(invite.status).toBe(201);
    const clientId = invite.body.access[0].userId;
    const invited = await get(client);
    expect(invited.body.draft.originalRequest).toBeUndefined();
    const answer = await post(client, { kind: 'reply', questionKey: invited.body.questions[0].key, text: 'Our budget is ₹75,000.' });
    expect(answer.status).toBe(201);
    expect((await get(owner)).body.replies[0].text).toBe('Our budget is ₹75,000.');
    expect((await post(owner, { kind: 'reply', questionKey: invited.body.questions[0].key, text: 'Invalid' })).status).toBe(404);
    expect((await post(client, { kind: 'approval', signature: 'no-named-version' })).status).toBe(400);

    const save = async (label) => {
      const updated = await request(app).put(`/api/briefs/${id}`).auth(owner, { type: 'bearer' })
        .send({ result: { ...result, questions: [], followUps: [{ clientReplyId: answer.body.entry.id, text: answer.body.entry.text }] } });
      expect(updated.status).toBe(200);
      const named = await request(app).patch(`/api/briefs/${id}/versions/${updated.body.brief.currentVersion}`)
        .auth(owner, { type: 'bearer' }).send({ label });
      expect(named.status).toBe(200);
    };

    await save('Agreed scope');
    const reviewed = (await get(client)).body;
    expect(reviewed.replies[0].applied).toBe(true);
    expect(reviewed.version.canApprove).toBe(true);
    const approval = await post(client, { kind: 'approval', signature: reviewed.version.signature });
    expect(approval.status).toBe(201);
    expect(approval.body.entry).toMatchObject({ version: reviewed.version.number, authorName: 'Review Client' });
    expect((await post(client, { kind: 'approval', signature: reviewed.version.signature })).body.entry.id)
      .toBe(approval.body.entry.id);
    await save('Revised scope');
    expect((await post(client, { kind: 'approval', signature: reviewed.version.signature })).status).toBe(400);
    expect((await get(owner)).body.approvals).toHaveLength(1);

    const revoked = await request(app).delete(`/api/briefs/${id}/access/${clientId}`).auth(owner, { type: 'bearer' });
    expect(revoked.status).toBe(200);
    expect((await get(client)).status).toBe(404);
  });
});
