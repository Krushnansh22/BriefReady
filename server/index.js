import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { checkRateLimit, guardAndFreezeInput } from './inputGuard.js';
import { runAnalysisPipeline } from './pipeline.js';
import { buildClientReview, prepareReviewEntry } from './clientReview.js';
import { runFollowUpRecheck } from './recheckEngine.js';
import {
  hasAnyProviderConfigured,
  listProviderModels,
  testGeminiConnection,
  testProviderConnection
} from './aiProvider.js';
import {
  connectDatabase,
  getStorageMode,
  saveBriefRecord,
  listBriefRecordsByUser,
  deleteBriefRecord,
  getBriefRecord,
  getOwnedBriefRecord,
  getClientReviewRecord,
  saveClientReviewEntry,
  updateBriefRecord,
  updateBriefMeta,
  addBriefVersion,
  updateBriefVersionMeta,
  deleteBriefVersion,
  restoreBriefVersion,
  setBriefShare,
  findBriefByShareToken,
  findUserByEmail,
  listBriefAccess,
  grantBriefAccess,
  revokeBriefAccess,
  recordShareAccess,
  addDeveloperFeedback,
  addDeveloperFeedbackReply,
  updateDeveloperFeedbackStatus,
  addClientResponseByShareToken,
  updateClientResponseStatus,
  createClientRequest,
  listClientRequests,
  getClientRequest,
  listClientRequestsByUser,
  deleteClientRequest,
  startClientRequestWork,
  publicClientRequest
} from './db.js';
import { requireAuth, optionalAuth, requireAccountRole, handleRegister, handleLogin, handleMe } from './auth.js';
import {
  validateAnalysisRecheck,
  validateBriefUpdate,
  validateBriefMetaUpdate,
  validateVersionCreate,
  validateVersionUpdate,
  validateVersionRestore,
  validateShareToggle,
  validateVoiceTranscribe,
  validateDeveloperFeedbackCreate,
  validateDeveloperFeedbackReply,
  validateDeveloperFeedbackStatus,
  validateAccessGrant,
  validateClientResponsesSubmit,
  validateClientResponseStatus,
  validateClientRequestCreate,
  formatAjvErrors
} from '../shared/schemas.js';
import {
  buildBriefSnapshot,
  buildVersionRecord,
  buildSharePayload,
  recomputeBriefState
} from '../shared/briefState.js';
import { attachVersionDiffs } from '../shared/briefDiff.js';
import { deriveProjectStatus, deriveProjectType, deriveProjectTitle } from '../shared/projectMeta.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Vercel runs this file from the function bundle root (process.cwd()), while a
// plain `node server/index.js` resolves relative to this file. Check both.
const CLIENT_DIST = [
  path.resolve(process.cwd(), 'client/dist'),
  path.resolve(process.cwd(), 'public'),
  path.resolve(__dirname, '../client/dist'),
  path.resolve(__dirname, '../public')
].find((dir) => fs.existsSync(path.join(dir, 'index.html')));

if (!CLIENT_DIST) {
  console.warn('Built client not found — run "npm run build" to serve the UI.');
}

const asyncHandler = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);

export const EXAMPLE_REQUEST = `Hi! We need a modern website built quickly for our bakery, Hearth & Crumb.
We definitely need a Home page, Menu page, and Contact page with a contact form.
We do not need a blog or online payments right now.
Our designer will send the logo by Friday, and we want to launch by 15 March if all copy is ready on time.`;

function headerValue(req, name) {
  return typeof req.headers[name] === 'string' ? req.headers[name].trim() : '';
}

function providerConfigFromHeaders(req) {
  const provider = headerValue(req, 'x-ai-provider').toLowerCase();
  const geminiApiKey = headerValue(req, 'x-gemini-api-key');
  const geminiModel = headerValue(req, 'x-gemini-model');
  const groqApiKey = headerValue(req, 'x-groq-api-key');
  const groqModel = headerValue(req, 'x-groq-model');
  const sharedModel = headerValue(req, 'x-ai-model');

  if (!provider && !geminiApiKey && !groqApiKey) return null;

  const selected = provider || (groqApiKey ? 'groq' : 'gemini');

  return {
    provider: selected,
    ...(geminiApiKey ? { geminiApiKey } : {}),
    ...(geminiModel || (selected === 'gemini' && sharedModel)
      ? { geminiModel: geminiModel || sharedModel }
      : {}),
    ...(groqApiKey ? { groqApiKey } : {}),
    ...(groqModel || (selected === 'groq' && sharedModel)
      ? { groqModel: groqModel || sharedModel }
      : {})
  };
}

// Client-owned projects start from what the client already told us. They carry
// a minimal snapshot so the owner can share, preview, and review right away;
// developers can then add detailed scope through the normal workspace flow.
function clientProjectResult(body = {}) {
  const domainByType = {
    website: 'web',
    mobile_app: 'mobile',
    ui_ux_design: 'design',
    api_backend: 'api',
    ai_ml: 'ai',
    general: 'general'
  };
  const projectType = domainByType[body.projectType] ? body.projectType : 'general';
  const domain = domainByType[projectType];
  return {
    originalRequest: String(body.rawPrompt || '').slice(0, 25000),
    analysisId: `client_${crypto.randomUUID().slice(0, 12)}`,
    requestHash: '',
    mode: 'client_authored',
    provider: 'client',
    isProjectRequest: true,
    context: { domains: [domain], projectShape: 'new_build', deliveryModel: 'unknown' },
    flags: { degradedMode: false, isLowSignal: false, coversEssentials: false },
    items: [],
    conflicts: [],
    missingEssentials: [],
    recommendedConsiderations: [],
    suggestions: [],
    questions: [],
    brief: {
      overview: {
        domains: [domain],
        targetDeadline: { value: body.targetDeadline || 'To be confirmed' },
        budget: { value: body.budget || 'To be confirmed' },
        definitionOfDone: { value: body.definitionOfDone || 'To be confirmed' },
        responsibilities: []
      }
    },
    deliverablesChecklist: { confirmed: [], provisional: [] },
    markdown: '',
    stageTimings: {},
    followUps: []
  };
}

// Public status uses selected evidence quotes. The full intake stays private.
function savedSharePreview(brief) {
  const { originalRequest, ...share } = buildSharePayload({
    result: brief.snapshot,
    userOverrides: brief.userOverrides || {},
    assumptionLedger: brief.assumptionLedger || [],
    projectTitle: brief.projectTitle,
    versions: brief.versions || [],
    currentVersion: brief.currentVersion || 1,
    shareUpdatedAt: brief.shareUpdatedAt || null,
    clientResponses: brief.clientResponses || []
  });
  return share;
}

const MAX_BRIEF_SNAPSHOT_BYTES = 1_500_000;

function briefSnapshotTooLarge(body) {
  try {
    return Buffer.byteLength(JSON.stringify(body?.result || {}), 'utf8') > MAX_BRIEF_SNAPSHOT_BYTES;
  } catch {
    return true;
  }
}

function persistablePayload(body, baseVersion = null) {
  const result = body.result || null;
  const sourceClientRequest = baseVersion?.sourceClientRequest || body.sourceClientRequest || null;
  // A brief started from a public client request is a frozen copy. The client's
  // title, type, timeline and budget win over anything the browser sends.
  const sourceLocked = Boolean(sourceClientRequest);
  const userOverrides = { ...(body.userOverrides || {}) };
  if (sourceLocked) {
    if (sourceClientRequest.timeline) userOverrides.targetDeadline = sourceClientRequest.timeline;
    if (sourceClientRequest.budget) userOverrides.budget = sourceClientRequest.budget;
  }
  const assumptionLedger = Array.isArray(body.assumptionLedger) ? body.assumptionLedger : [];
  const requestedTitle = String(body.projectTitle || '').trim();
  const projectTitle = (
    sourceLocked && sourceClientRequest.projectTitle
      ? sourceClientRequest.projectTitle
      : requestedTitle && requestedTitle !== 'Untitled Project Brief'
        ? requestedTitle
        : deriveProjectTitle(result, userOverrides)
  ).slice(0, 200);
  const snapshot = result ? buildBriefSnapshot(result, { projectTitle }) : body.snapshot || null;
  const state = result
    ? recomputeBriefState({ result, userOverrides, assumptionLedger })
    : null;
  const autosave = body.autosave === true;
  const baseVersions = Array.isArray(baseVersion?.versions) ? baseVersion.versions : [];
  let versions;

  if (Array.isArray(body.versions)) {
    versions = body.versions;
  } else if (baseVersion) {
    const last = baseVersions[baseVersions.length - 1];
    // An autosaved revision is a draft of the current state: refresh it in
    // place on later autosaves and promote it when the user saves explicitly.
    const replaceDraft = last?.auto === true;
    versions = replaceDraft
      ? [
          ...baseVersions.slice(0, -1),
          buildVersionRecord({
            result,
            userOverrides,
            assumptionLedger,
            projectTitle,
            version: last.version,
            note: body.note || (autosave ? 'Autosaved workspace' : 'Saved workspace'),
            auto: autosave
          })
        ]
      : [
          ...baseVersions,
          buildVersionRecord({
            result,
            userOverrides,
            assumptionLedger,
            projectTitle,
            version: (baseVersion.currentVersion || baseVersions.length) + 1,
            note: body.note || (autosave ? 'Autosaved workspace' : ''),
            auto: autosave
          })
        ];
  } else if (result) {
    versions = [
      buildVersionRecord({
        result,
        userOverrides,
        assumptionLedger,
        projectTitle,
        version: 1,
        note: body.note || (autosave ? 'Autosaved workspace' : 'Initial brief'),
        auto: autosave
      })
    ];
  } else {
    versions = [];
  }

  const withDiffs = attachVersionDiffs(versions);
  const currentVersion =
    withDiffs.length > 0 ? withDiffs[withDiffs.length - 1].version : Number(body.currentVersion || 1);

  return {
    publicId: body.publicId || baseVersion?.publicId || '',
    projectTitle,
    projectType:
      (sourceLocked && sourceClientRequest.projectType) ||
      body.projectType ||
      baseVersion?.projectType ||
      deriveProjectType({
        domains: result?.context?.domains || body.domains,
        projectShape: result?.context?.projectShape,
        rawPrompt: body.rawPrompt || result?.originalRequest
      }),
    projectStatus: deriveProjectStatus({
      archived: body.archived ?? baseVersion?.archived,
      shareEnabled: baseVersion?.shareEnabled,
      explicitStatus: body.projectStatus || baseVersion?.projectStatus
    }),
    tags: body.tags ?? baseVersion?.tags ?? [],
    archived: body.archived ?? baseVersion?.archived ?? false,
    versionLabel: body.versionLabel ?? baseVersion?.versionLabel ?? '',
    rawPrompt: String(body.rawPrompt || result?.originalRequest || '').slice(0, 25000),
    domains: result?.context?.domains || body.domains || ['general'],
    targetDeadline:
      userOverrides.targetDeadline ||
      state?.brief?.overview?.targetDeadline?.value ||
      body.targetDeadline ||
      'To be confirmed',
    budget:
      userOverrides.budget ||
      state?.brief?.overview?.budget?.value ||
      body.budget ||
      'To be confirmed',
    definitionOfDone: userOverrides.definitionOfDone || body.definitionOfDone || 'To be confirmed',
    counts: state?.counts || body.counts || {},
    confirmedSummary: state
      ? state.confirmedItems.map((item) => item.description)
      : body.confirmedSummary || [],
    questions: state
      ? state.questions.map((question) => question.question)
      : body.questions || [],
    assumptionLedger,
    userOverrides,
    snapshot,
    sourceClientRequest: sourceLocked
      ? {
          id: String(sourceClientRequest.id || '').slice(0, 120),
          projectTitle: String(sourceClientRequest.projectTitle || '').slice(0, 120),
          clientName: String(sourceClientRequest.clientName || 'Client').slice(0, 80),
          projectType: String(sourceClientRequest.projectType || 'general').slice(0, 40),
          timeline: String(sourceClientRequest.timeline || '').slice(0, 120),
          budget: String(sourceClientRequest.budget || '').slice(0, 120),
          summary: String(sourceClientRequest.summary || '').slice(0, 2000)
        }
      : null,
    currentVersion,
    versions: withDiffs
  };
}

export function createApp() {
  const app = express();

  // Security headers
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; script-src 'self'"
    );
    res.setHeader('Permissions-Policy', 'microphone=(self)');
    next();
  });

  // 8 MB accommodates a 5 MB audio clip plus base64 overhead for voice fallback.
  app.use(express.json({ limit: '8mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      providerConfigured: hasAnyProviderConfigured(),
      storageMode: getStorageMode(),
      persistence: getStorageMode() === 'mongodb' ? 'mongodb_opt_in' : 'memory_opt_in'
    });
  });

  // Authentication & Authorization routes
  app.post('/api/auth/register', asyncHandler(handleRegister));
  app.post('/api/auth/login', asyncHandler(handleLogin));
  app.get('/api/auth/me', requireAuth, asyncHandler(handleMe));

  // Case-specific Brief persistence routes (MongoDB, user-scoped)
  app.get('/api/briefs', requireAuth, asyncHandler(async (req, res) => {
    const briefs = await listBriefRecordsByUser(req.user.id, {
      q: req.query?.q,
      type: req.query?.type,
      status: req.query?.status,
      shared: req.query?.shared,
      sort: req.query?.sort,
      limit: req.query?.limit
    });
    return res.json({ briefs });
  }));

  app.post('/api/briefs', requireAuth, asyncHandler(async (req, res) => {
    const body = req.body || {};
    const { rawPrompt, projectTitle } = body;
    if (!rawPrompt || !projectTitle) {
      return res.status(400).json({ error: 'projectTitle and rawPrompt are required.' });
    }
    if (briefSnapshotTooLarge(body)) {
      return res.status(413).json({ error: 'Brief snapshot is too large to save.' });
    }
    // Clients own their projects too. A client-created project always starts
    // from the lightweight client snapshot; only developers can supply analysed
    // scope, so a client cannot bypass the developer-only analysis pipeline.
    const result = req.user.role === 'client' ? clientProjectResult(body) : body.result || null;
    const payload = {
      ...persistablePayload({ ...body, ...(result ? { result } : {}) }),
      ownerRole: req.user.role
    };
    const saved = await saveBriefRecord(req.user.id, payload);
    return res.status(201).json({ brief: saved });
  }));

  app.get('/api/briefs/:id', requireAuth, asyncHandler(async (req, res) => {
    const brief = await getBriefRecord(req.user.id, req.params.id);
    if (!brief) {
      return res.status(404).json({ error: 'Saved brief not found.' });
    }
    return res.json({ brief });
  }));

  app.put('/api/briefs/:id', requireAuth, requireAccountRole('developer'), asyncHandler(async (req, res) => {
    if (!validateBriefUpdate(req.body)) {
      return res.status(400).json({ error: `Invalid update: ${formatAjvErrors(validateBriefUpdate.errors)}` });
    }
    if (briefSnapshotTooLarge(req.body)) {
      return res.status(413).json({ error: 'Brief snapshot is too large to save.' });
    }
    const existing = await getOwnedBriefRecord(req.user.id, req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Saved brief not found.' });
    }
    const updated = await updateBriefRecord(
      req.user.id,
      req.params.id,
      persistablePayload(req.body, existing)
    );
    if (!updated) {
      return res.status(404).json({ error: 'Saved brief not found.' });
    }
    return res.json({ brief: updated });
  }));

  app.patch('/api/briefs/:id/meta', requireAuth, asyncHandler(async (req, res) => {
    if (!validateBriefMetaUpdate(req.body)) {
      return res.status(400).json({
        error: `Invalid project metadata: ${formatAjvErrors(validateBriefMetaUpdate.errors)}`
      });
    }
    const updated = await updateBriefMeta(req.user.id, req.params.id, req.body);
    if (!updated) {
      return res.status(404).json({ error: 'Saved brief not found.' });
    }
    return res.json({ brief: updated });
  }));

  app.post('/api/briefs/:id/versions', requireAuth, requireAccountRole('developer'), asyncHandler(async (req, res) => {
    if (!validateVersionCreate(req.body || {})) {
      return res.status(400).json({
        error: `Invalid version: ${formatAjvErrors(validateVersionCreate.errors)}`
      });
    }
    const updated = await addBriefVersion(req.user.id, req.params.id, req.body || {});
    if (!updated) {
      return res.status(404).json({ error: 'Saved brief not found.' });
    }
    return res.status(201).json({ brief: updated });
  }));

  app.patch('/api/briefs/:id/versions/:version', requireAuth, requireAccountRole('developer'), asyncHandler(async (req, res) => {
    if (!validateVersionUpdate(req.body)) {
      return res.status(400).json({
        error: `Invalid version update: ${formatAjvErrors(validateVersionUpdate.errors)}`
      });
    }
    const version = Number(req.params.version);
    if (!Number.isInteger(version) || version < 1) {
      return res.status(400).json({ error: 'Version must be a positive integer.' });
    }
    const updated = await updateBriefVersionMeta(req.user.id, req.params.id, version, req.body);
    if (!updated) {
      return res.status(404).json({ error: 'Revision not found.' });
    }
    return res.json({ brief: updated });
  }));

  app.delete('/api/briefs/:id/versions/:version', requireAuth, requireAccountRole('developer'), asyncHandler(async (req, res) => {
    const version = Number(req.params.version);
    if (!Number.isInteger(version) || version < 1) {
      return res.status(400).json({ error: 'Version must be a positive integer.' });
    }
    const updated = await deleteBriefVersion(req.user.id, req.params.id, version);
    if (!updated) {
      return res.status(404).json({ error: 'Revision not found.' });
    }
    if (updated.error) {
      return res.status(400).json({ error: updated.error });
    }
    return res.json({ brief: updated });
  }));

  app.post(
    '/api/briefs/:id/versions/:version/restore',
    requireAuth,
    requireAccountRole('developer'),
    asyncHandler(async (req, res) => {
      if (!validateVersionRestore(req.body || {})) {
        return res.status(400).json({
          error: `Invalid restore request: ${formatAjvErrors(validateVersionRestore.errors)}`
        });
      }
      const version = Number(req.params.version);
      if (!Number.isInteger(version) || version < 1) {
        return res.status(400).json({ error: 'Version must be a positive integer.' });
      }
      const updated = await restoreBriefVersion(
        req.user.id,
        req.params.id,
        version,
        req.body || {}
      );
      if (!updated) {
        return res.status(404).json({ error: 'Revision not found or cannot be restored.' });
      }
      return res.json({ brief: updated });
    })
  );

  app.get('/api/briefs/:id/access', requireAuth, asyncHandler(async (req, res) => {
    const access = await listBriefAccess(req.user.id, req.params.id);
    if (!access) {
      return res.status(404).json({ error: 'Saved brief not found.' });
    }
    return res.json({ access });
  }));

  app.post('/api/briefs/:id/access', requireAuth, asyncHandler(async (req, res) => {
    if (!validateAccessGrant(req.body)) {
      return res.status(400).json({ error: `Invalid access grant: ${formatAjvErrors(validateAccessGrant.errors)}` });
    }
    const target = await findUserByEmail(String(req.body.email || '').trim().toLowerCase());
    if (!target) {
      return res.status(404).json({ error: 'No registered account uses that email.' });
    }
    const updated = await grantBriefAccess(req.user.id, req.params.id, target);
    if (!updated) {
      return res.status(404).json({ error: 'Saved brief not found.' });
    }
    if (updated.error) {
      return res.status(400).json({ error: updated.error });
    }
    const access = await listBriefAccess(req.user.id, req.params.id);
    return res.status(201).json({ access: access || [] });
  }));

  app.delete('/api/briefs/:id/access/:targetUserId', requireAuth, asyncHandler(async (req, res) => {
    const updated = await revokeBriefAccess(req.user.id, req.params.id, req.params.targetUserId);
    if (!updated) {
      return res.status(404).json({ error: 'Saved brief not found.' });
    }
    const access = await listBriefAccess(req.user.id, req.params.id);
    return res.json({ access: access || [] });
  }));

  app.get('/api/briefs/:id/feedback', requireAuth, asyncHandler(async (req, res) => {
    const brief = await getBriefRecord(req.user.id, req.params.id);
    if (!brief) {
      return res.status(404).json({ error: 'Saved brief not found.' });
    }
    return res.json({
      feedback: Array.isArray(brief.developerFeedback) ? brief.developerFeedback : [],
      isOwner: brief.isOwner === true
    });
  }));

  app.post('/api/briefs/:id/feedback', requireAuth, asyncHandler(async (req, res) => {
    if (!validateDeveloperFeedbackCreate(req.body || {})) {
      return res.status(400).json({
        error: `Invalid feedback: ${formatAjvErrors(validateDeveloperFeedbackCreate.errors)}`
      });
    }
    const updated = await addDeveloperFeedback(req.user.id, req.params.id, req.user, req.body || {});
    if (!updated) {
      return res.status(404).json({ error: 'Saved brief not found or not shared with you.' });
    }
    if (updated.error) {
      return res.status(400).json({ error: updated.error });
    }
    return res.status(201).json({
      feedback: Array.isArray(updated.developerFeedback) ? updated.developerFeedback : []
    });
  }));

  app.post('/api/briefs/:id/feedback/:feedbackId/replies', requireAuth, asyncHandler(async (req, res) => {
    if (!validateDeveloperFeedbackReply(req.body || {})) {
      return res.status(400).json({
        error: `Invalid reply: ${formatAjvErrors(validateDeveloperFeedbackReply.errors)}`
      });
    }
    const updated = await addDeveloperFeedbackReply(
      req.user.id,
      req.params.id,
      req.params.feedbackId,
      req.user,
      req.body || {}
    );
    if (!updated) {
      return res.status(404).json({ error: 'Feedback entry not found.' });
    }
    if (updated.error) {
      return res.status(400).json({ error: updated.error });
    }
    return res.status(201).json({
      feedback: Array.isArray(updated.developerFeedback) ? updated.developerFeedback : []
    });
  }));

  app.patch('/api/briefs/:id/feedback/:feedbackId', requireAuth, asyncHandler(async (req, res) => {
    if (!validateDeveloperFeedbackStatus(req.body || {})) {
      return res.status(400).json({
        error: `Invalid feedback status: ${formatAjvErrors(validateDeveloperFeedbackStatus.errors)}`
      });
    }
    const updated = await updateDeveloperFeedbackStatus(
      req.user.id,
      req.params.id,
      req.params.feedbackId,
      req.body.status
    );
    if (!updated) {
      return res.status(404).json({ error: 'Feedback entry not found.' });
    }
    return res.json({
      feedback: Array.isArray(updated.developerFeedback) ? updated.developerFeedback : []
    });
  }));

  app.get('/api/briefs/:id/client-review', requireAuth, asyncHandler(async (req, res) => {
    const brief = await getClientReviewRecord(req.user.id, req.params.id);
    if (!brief?.snapshot) return res.status(404).json({ error: 'This project has not been shared with your account for client review.' });
    const isOwner = String(brief.userId) === req.user.id;
    return res.set('Cache-Control', 'no-store').json(buildClientReview(brief, req.user.id, isOwner));
  }));

  app.post('/api/briefs/:id/client-review', requireAuth, asyncHandler(async (req, res) => {
    const limit = checkRateLimit(`client-review:${req.user.id}`);
    if (!limit.allowed) return res.status(429).json({ error: 'Too many review submissions. Try again shortly.' });
    const brief = await getClientReviewRecord(req.user.id, req.params.id);
    if (!brief?.snapshot || String(brief.userId) === req.user.id) {
      return res.status(404).json({ error: 'An invited client account is required to submit a review.' });
    }
    const { entry, error, existing } = prepareReviewEntry({ brief, user: req.user, input: req.body });
    if (error) return res.status(400).json({ error });
    if (existing) return res.json({ entry: existing });
    if (!await saveClientReviewEntry(brief, entry)) {
      return res.status(409).json({ error: 'This review could not be saved. Refresh before trying again.' });
    }
    return res.status(201).json({ entry });
  }));

  app.get('/api/briefs/:id/share-preview', requireAuth, asyncHandler(async (req, res) => {
    const brief = await getBriefRecord(req.user.id, req.params.id);
    if (!brief?.snapshot) return res.status(404).json({ error: 'Saved brief not found.' });
    return res.set('Cache-Control', 'no-store').json({ share: savedSharePreview(brief) });
  }));

  app.post('/api/briefs/:id/share', requireAuth, asyncHandler(async (req, res) => {
    if (!validateShareToggle(req.body)) {
      return res.status(400).json({ error: `Invalid share toggle: ${formatAjvErrors(validateShareToggle.errors)}` });
    }
    const { enabled } = req.body;
    const updated = await setBriefShare(req.user.id, req.params.id, { enabled });
    if (!updated) {
      return res.status(404).json({ error: 'Saved brief not found.' });
    }
    return res.json({
      shareEnabled: updated.shareEnabled,
      shareToken: updated.shareToken || null,
      shareUpdatedAt: updated.shareUpdatedAt || null
    });
  }));

  app.delete('/api/briefs/:id', requireAuth, asyncHandler(async (req, res) => {
    const deleted = await deleteBriefRecord(req.user.id, req.params.id);
    if (!deleted) {
      return res.status(404).json({ error: 'Saved brief not found.' });
    }
    return res.json({ ok: true });
  }));

  // Client project requests: clients post a lightweight brief, developers
  // browse a public board. These are separate from analysed BriefRecords.
  app.get('/api/client-requests', asyncHandler(async (req, res) => {
    const requests = await listClientRequests({
      status: req.query?.status,
      limit: req.query?.limit
    });
    return res.json({ requests });
  }));

  app.get('/api/client-requests/mine', requireAuth, asyncHandler(async (req, res) => {
    const requests = await listClientRequestsByUser(req.user.id);
    return res.json({ requests: requests.map(publicClientRequest) });
  }));

  app.get('/api/client-requests/:id', asyncHandler(async (req, res) => {
    const request = await getClientRequest(req.params.id);
    if (!request) return res.status(404).json({ error: 'Project request not found.' });
    return res.json({ request });
  }));

  app.post(
    '/api/client-requests',
    requireAuth,
    requireAccountRole('client'),
    asyncHandler(async (req, res) => {
      if (!validateClientRequestCreate(req.body || {})) {
        return res.status(400).json({
          error: `Invalid project request: ${formatAjvErrors(validateClientRequestCreate.errors)}`
        });
      }
      const request = await createClientRequest(req.user, req.body || {});
      return res.status(201).json({ request: publicClientRequest(request) });
    })
  );

  app.post(
    '/api/client-requests/:id/start',
    requireAuth,
    requireAccountRole('developer'),
    asyncHandler(async (req, res) => {
      const request = await startClientRequestWork(req.user, req.params.id);
      if (!request) {
        return res.status(404).json({ error: 'Project request not found or already closed.' });
      }
      return res.json({ request });
    })
  );

  app.delete(
    '/api/client-requests/:id',
    requireAuth,
    requireAccountRole('client'),
    asyncHandler(async (req, res) => {
      const deleted = await deleteClientRequest(req.user.id, req.params.id);
      if (!deleted) return res.status(404).json({ error: 'Project request not found.' });
      return res.json({ ok: true });
    })
  );

  // Public, sanitized client-facing share view (no owner identifiers or keys).
  app.get('/api/share/:token', optionalAuth, asyncHandler(async (req, res) => {
    const rate = checkRateLimit(`share:${req.ip || 'local'}`);
    if (!rate.allowed) {
      return res.status(429).json({ error: 'Too many share requests. Please try again shortly.' });
    }
    const brief = await findBriefByShareToken(req.params.token);
    if (!brief || !brief.shareEnabled || !brief.snapshot) {
      return res.status(404).json({ error: 'This share link is invalid or has been revoked.' });
    }
    // A signed-in viewer is recorded for the owner's access list, but the
    // public payload itself never includes identities.
    if (req.user) {
      try {
        await recordShareAccess(req.params.token, req.user);
      } catch {
        // Access tracking must never block the public read-only view.
      }
    }
    const share = savedSharePreview(brief);
    return res.json({ share });
  }));

  app.post('/api/share/:token/access', requireAuth, asyncHandler(async (req, res) => {
    const updated = await recordShareAccess(req.params.token, req.user);
    if (!updated) {
      return res.status(404).json({ error: 'This share link is invalid or has been revoked.' });
    }
    return res.json({ ok: true });
  }));

  // Clients answer developer questions from the public share page. Answers are
  // stored as `pending` and never promote items without developer verification.
  app.post('/api/share/:token/responses', optionalAuth, asyncHandler(async (req, res) => {
    const rate = checkRateLimit(`share-response:${req.ip || 'local'}`);
    if (!rate.allowed) {
      return res.status(429).json({ error: 'Too many replies. Please try again shortly.' });
    }
    if (!validateClientResponsesSubmit(req.body || {})) {
      return res.status(400).json({
        error: `Invalid client response: ${formatAjvErrors(validateClientResponsesSubmit.errors)}`
      });
    }
    const { answers, respondentName } = req.body || {};
    const updated = await addClientResponseByShareToken(req.params.token, {
      answers,
      respondentName: req.user?.name || respondentName || '',
      user: req.user || null
    });
    if (!updated) {
      return res.status(404).json({ error: 'This share link is invalid or has been revoked.' });
    }
    if (updated.error) {
      return res.status(400).json({ error: updated.error });
    }
    return res.status(201).json({ ok: true, share: savedSharePreview(updated) });
  }));

  // Owner-only review of client answers: verify & apply or dismiss.
  app.patch('/api/briefs/:id/responses/:responseId', requireAuth, requireAccountRole('developer'), asyncHandler(async (req, res) => {
    if (!validateClientResponseStatus(req.body || {})) {
      return res.status(400).json({
        error: `Invalid response status: ${formatAjvErrors(validateClientResponseStatus.errors)}`
      });
    }
    const updated = await updateClientResponseStatus(
      req.user.id,
      req.params.id,
      req.params.responseId,
      req.body.status
    );
    if (!updated) {
      return res.status(404).json({ error: 'Client response not found.' });
    }
    const responses = Array.isArray(updated.clientResponses) ? updated.clientResponses : [];
    return res.json({
      response: responses.find((entry) => entry.id === req.params.responseId) || null,
      clientResponses: responses,
      brief: updated
    });
  }));

  // Settings: list live models and test a user-supplied provider key before saving
  app.post('/api/settings/models', requireAuth, requireAccountRole('developer'), async (req, res) => {
    const { provider, apiKey } = req.body || {};
    const outcome = await listProviderModels({ provider, apiKey });
    if (!outcome.ok) {
      return res.status(outcome.status || 400).json({ ok: false, error: outcome.error });
    }
    return res.json(outcome);
  });

  app.post('/api/settings/test-provider', requireAuth, requireAccountRole('developer'), async (req, res) => {
    const { provider, apiKey, model } = req.body || {};
    const outcome = await testProviderConnection({ provider, apiKey, model });
    if (!outcome.ok) {
      return res.status(outcome.status || 400).json({ ok: false, error: outcome.error });
    }
    return res.json(outcome);
  });

  // Backwards-compatible Gemini-only route.
  app.post('/api/settings/test-gemini', requireAuth, requireAccountRole('developer'), async (req, res) => {
    const { apiKey, model } = req.body || {};
    const outcome = await testGeminiConnection({ apiKey, model });
    if (!outcome.ok) {
      return res.status(outcome.status || 400).json({ ok: false, error: outcome.error });
    }
    return res.json(outcome);
  });

  app.get('/api/example', requireAuth, (_req, res) => {
    res.json({
      label: 'Example client message (illustrative)',
      requestText: EXAMPLE_REQUEST
    });
  });

  app.post('/api/analyze', requireAuth, requireAccountRole('developer'), asyncHandler(async (req, res) => {
    const clientIp = req.ip || 'local';
    const rate = checkRateLimit(clientIp);
    if (!rate.allowed) {
      return res.status(429).json({
        error: `Rate limit exceeded. Please wait ${rate.retryAfterSec}s before trying again.`
      });
    }

    const guarded = guardAndFreezeInput(req.body);
    if (!guarded.ok) {
      return res.status(guarded.status).json({ error: guarded.error });
    }

    const providerConfig = providerConfigFromHeaders(req);

    const streaming = req.get('Accept') === 'application/x-ndjson';
    const send = (message) => {
      if (!res.destroyed) res.write(`${JSON.stringify(message)}\n`);
    };
    if (streaming) {
      res.set({
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'no-store, no-transform',
        'X-Accel-Buffering': 'no'
      });
      res.flushHeaders();
    }

    try {
      const result = await runAnalysisPipeline({
        ...guarded,
        providerConfig,
        onStage: streaming ? (stage) => send({ stage }) : undefined
      });
      if (!streaming) return res.json(result);
      send({ result });
    } catch {
      const error = 'Analysis could not be completed. Your input was preserved. Please retry.';
      if (!streaming) return res.status(500).json({ error });
      send({ error });
    }
    if (!res.destroyed) res.end();
  }));

  app.post('/api/analyze/recheck', requireAuth, requireAccountRole('developer'), asyncHandler(async (req, res) => {
    const rate = checkRateLimit(`recheck:${req.ip || 'local'}`);
    if (!rate.allowed) {
      return res.status(429).json({
        error: `Rate limit exceeded. Please wait ${rate.retryAfterSec}s before trying again.`
      });
    }
    if (!validateAnalysisRecheck(req.body)) {
      return res.status(400).json({ error: `Invalid re-check input: ${formatAjvErrors(validateAnalysisRecheck.errors)}` });
    }
    const { replyText, result, forceDegraded } = req.body;
    if (!result || !Array.isArray(result.items)) {
      return res.status(400).json({ error: 'A base analysis result with items is required.' });
    }
    try {
      const updated = await runFollowUpRecheck({
        result,
        replyText,
        forceDegraded: Boolean(forceDegraded),
        providerConfig: providerConfigFromHeaders(req)
      });
      return res.json({ result: updated });
    } catch {
      return res.status(500).json({
        error: 'The follow-up re-check could not be completed. The previous brief is unchanged.'
      });
    }
  }));

  // Optional server-side speech-to-text fallback for browsers without Web Speech.
  app.post('/api/voice/transcribe', requireAuth, asyncHandler(async (req, res) => {
    const rate = checkRateLimit(`voice:${req.ip || 'local'}`);
    if (!rate.allowed) {
      return res.status(429).json({ error: 'Too many voice requests. Please try again shortly.' });
    }
    if (!validateVoiceTranscribe(req.body)) {
      return res.status(400).json({ error: 'Invalid audio payload.' });
    }
    const apiKey = (process.env.OPENAI_API_KEY || '').trim();
    if (!apiKey) {
      return res.status(503).json({
        error: 'Server transcription is not configured. Please type the answer or use a supported browser.'
      });
    }
    try {
      const buffer = Buffer.from(req.body.audio, 'base64');
      if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
        return res.status(413).json({ error: 'Audio clip must be between 1 byte and 5 MB.' });
      }
      const form = new FormData();
      form.append('file', new Blob([buffer], { type: req.body.mimeType }), 'clip.webm');
      form.append('model', 'whisper-1');
      if (req.body.language) form.append('language', req.body.language);
      const upstream = await fetch('https://api.openai.com/v1/audio/transcriptions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form,
        signal: AbortSignal.timeout(45000)
      });
      if (!upstream.ok) {
        return res.status(502).json({ error: 'Transcription service could not process this recording.' });
      }
      const data = await upstream.json();
      return res.json({ text: typeof data.text === 'string' ? data.text.slice(0, 4000) : '' });
    } catch {
      return res.status(502).json({ error: 'Transcription service could not be reached.' });
    }
  }));

  // Serve built React frontend in production
  if (CLIENT_DIST) {
    // Vite emits content-hashed files under /assets, so they can be cached hard.
    app.use(
      '/assets',
      express.static(path.join(CLIENT_DIST, 'assets'), {
        immutable: true,
        maxAge: '1y'
      })
    );
    app.use(express.static(CLIENT_DIST, { index: false, maxAge: '1h' }));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      res.setHeader('Cache-Control', 'no-cache');
      return res.sendFile(path.join(CLIENT_DIST, 'index.html'));
    });
  }

  // Unknown API routes must answer with JSON, never the SPA HTML shell. A stale
  // server process then produces a clear message instead of an opaque parse
  // failure in the client.
  app.use('/api', (_req, res) => {
    return res.status(404).json({
      error: 'This API route is not available on the running server. Restart the server and try again.'
    });
  });

  // Safe JSON parse error handler
  app.use((err, _req, res, _next) => {
    if (err && err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Malformed JSON request body.' });
    }
    if (err?.code === 11000 && err?.keyPattern?.email) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }
    console.error(`Request failed (${err?.name || 'Error'}).`);
    return res.status(500).json({ error: 'Unexpected server error.' });
  });

  return app;
}

const isMainModule = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMainModule) {
  const PORT = Number(process.env.API_PORT || process.env.PORT || 3001);
  connectDatabase().then(({ mode }) => {
    const app = createApp();
    app.listen(PORT, () => {
      console.log(`BriefReady server listening on http://localhost:${PORT} (storage: ${mode})`);
    });
  }).catch((err) => {
    console.error(`Startup failed: ${err?.message || 'Database initialization failed.'}`);
    process.exitCode = 1;
  });
}
