import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { UserModel, BriefRecordModel, ClientRequestModel } from './models.js';
import { buildVersionRecord, recomputeBriefState } from '../shared/briefState.js';
import { attachVersionDiffs } from '../shared/briefDiff.js';
import { DEMO_ACCOUNT, DEMO_CLIENT_ACCOUNT } from '../shared/authRules.js';
import {
  deriveProjectSummary,
  deriveProjectStatus,
  deriveProjectType,
  formatVersionTag,
  normalizeProjectStatus,
  normalizeProjectType,
  normalizeTags,
  projectPublicId,
  projectStatusLabel,
  projectTypeLabel
} from '../shared/projectMeta.js';

let mongoConnected = false;

// Graceful in-memory fallback when MongoDB URI is unavailable (e.g. offline tests)
const memoryUsers = [];
const memoryBriefs = [];
const memoryClientRequests = [];

function getMongoUri() {
  const raw = process.env.MONGODB_URI;
  return typeof raw === 'string' ? raw.trim() : '';
}

// Only fall back to MONGODB_DB_NAME when the URI did not specify a database itself.
function resolveDatabaseName(uri) {
  const configured = (process.env.MONGODB_DB_NAME || '').trim();
  if (!configured) return undefined;
  try {
    const parsed = new URL(uri);
    const pathDb = parsed.pathname.replace(/^\/+/, '').split('/')[0];
    if (pathDb) return undefined;
  } catch {
    // Unparseable URI: let the driver report the problem.
    return undefined;
  }
  return configured;
}

function redactUri(value) {
  return String(value).replace(/(mongodb(?:\+srv)?:\/\/)[^@\s]*@/gi, '$1***@');
}

export function getMongoUriConfigured() {
  return Boolean(getMongoUri());
}

export async function connectDatabase() {
  const uri = getMongoUri();
  if (!uri && process.env.NODE_ENV === 'production') {
    throw new Error('MONGODB_URI must be configured in production.');
  }
  if (!uri || process.env.NODE_ENV === 'test') {
    mongoConnected = false;
    await seedDemoAccounts();
    return { connected: false, mode: 'memory_fallback' };
  }

  const dbName = resolveDatabaseName(uri);

  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 5000,
      ...(dbName ? { dbName } : {})
    });
    await Promise.all([UserModel.init(), BriefRecordModel.init()]);
    mongoConnected = true;
    const activeDb = mongoose.connection?.name;
    console.log(`Connected to MongoDB${activeDb ? ` (database: ${activeDb})` : ''}.`);
    await seedDemoAccounts();
    return { connected: true, mode: 'mongodb', database: activeDb };
  } catch (err) {
    mongoConnected = false;
    const reason = redactUri(err?.message || 'unknown connection error');
    if (mongoose.connection.readyState !== 0) {
      await mongoose.disconnect();
    }
    throw new Error(`MongoDB connection failed: ${reason}`);
  }
}

export function getStorageMode() {
  return mongoConnected ? 'mongodb' : 'memory_fallback';
}

export async function findUserByEmail(email) {
  const clean = email.trim().toLowerCase();
  if (mongoConnected) {
    return UserModel.findOne({ email: clean }).lean();
  }
  return memoryUsers.find((u) => u.email === clean) || null;
}

export async function findUserById(id) {
  if (mongoConnected) {
    return UserModel.findById(id).select('-passwordHash').lean();
  }
  const found = memoryUsers.find((u) => u._id === id);
  if (!found) return null;
  const { passwordHash: _omit, ...safe } = found;
  return safe;
}

export async function createUser({ name, email, passwordHash, role = 'developer' }) {
  const cleanEmail = email.trim().toLowerCase();
  if (mongoConnected) {
    const doc = await UserModel.create({ name: name.trim(), email: cleanEmail, passwordHash, role });
    return { _id: String(doc._id), name: doc.name, email: doc.email, role: doc.role };
  }
  if (memoryUsers.some((user) => user.email === cleanEmail)) {
    const duplicateError = new Error('Duplicate user email.');
    duplicateError.code = 11000;
    duplicateError.keyPattern = { email: 1 };
    throw duplicateError;
  }
  const doc = {
    _id: `usr_${crypto.randomUUID().slice(0, 12)}`,
    name: name.trim(),
    email: cleanEmail,
    passwordHash,
    role,
    createdAt: new Date().toISOString()
  };
  memoryUsers.push(doc);
  return { _id: doc._id, name: doc.name, email: doc.email, role: doc.role };
}

/**
 * Seed one demo account outside production so judges and testers can sign in
 * from /signin immediately. Idempotent and never touches real users.
 */
async function seedDemoAccount(account) {
  if (!account || process.env.NODE_ENV === 'production') return null;
  const existing = await findUserByEmail(account.email);
  if (existing) return existing;
  try {
    const passwordHash = await bcrypt.hash(account.password, 10);
    return await createUser({
      name: account.name,
      email: account.email,
      passwordHash,
      role: account.role
    });
  } catch (err) {
    if (err?.code === 11000) return findUserByEmail(account.email);
    return null;
  }
}

/**
 * Seed the demo developer and demo client accounts used by the sign-in page.
 */
export async function seedDemoAccounts() {
  const developer = await seedDemoAccount(DEMO_ACCOUNT);
  const client = await seedDemoAccount(DEMO_CLIENT_ACCOUNT);
  return { developer, client };
}

function normalizeOwnerRole(value) {
  return ['client', 'developer', 'user', 'admin'].includes(value) ? value : 'developer';
}

// Shared content moderation for both account roles. Every user-authored string
// is stripped of control characters and invisible formatting before storage.
function moderateText(value) {
  return String(value || '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E]/g, ' ')
    .trim();
}

/**
 * Freeze the public client request that a developer started from. These values
 * are the client's own words, so they are copied verbatim and never edited.
 */
function normalizeSourceClientRequest(value) {
  if (!value || typeof value !== 'object') return null;
  const pick = (key, max) => String(value[key] || '').trim().slice(0, max);
  const id = pick('id', 120);
  const projectTitle = pick('projectTitle', 120);
  if (!id && !projectTitle) return null;
  return {
    id,
    projectTitle,
    clientName: pick('clientName', 80) || 'Client',
    projectType: normalizeProjectType(value.projectType || 'general'),
    timeline: pick('timeline', 120),
    budget: pick('budget', 120),
    summary: String(value.summary || '').slice(0, 2000)
  };
}

function buildRecordPayload(payload = {}) {
  const projectType = normalizeProjectType(
    payload.projectType ||
      deriveProjectType({
        domains: payload.domains,
        projectShape: payload.snapshot?.context?.projectShape,
        rawPrompt: payload.rawPrompt
      })
  );
  const projectStatus = deriveProjectStatus({
    archived: payload.archived === true,
    shareEnabled: payload.shareEnabled === true,
    explicitStatus: payload.projectStatus
  });

  return {
    publicId: String(payload.publicId || '').trim(),
    ownerRole: normalizeOwnerRole(payload.ownerRole),
    projectTitle: moderateText(payload.projectTitle || 'Untitled Project Brief').slice(0, 200),
    projectType,
    projectStatus,
    tags: normalizeTags(payload.tags),
    archived: payload.archived === true || projectStatus === 'archived',
    versionLabel: String(payload.versionLabel || '').slice(0, 80),
    rawPrompt: String(payload.rawPrompt || '').slice(0, 25000),
    domains: Array.isArray(payload.domains) ? payload.domains.slice(0, 3) : ['general'],
    targetDeadline: String(payload.targetDeadline || 'To be confirmed').slice(0, 160),
    budget: String(payload.budget || 'To be confirmed').slice(0, 160),
    definitionOfDone: String(payload.definitionOfDone || 'To be confirmed').slice(0, 300),
    counts: {
      confirmed: Number(payload.counts?.confirmed || 0),
      unclear: Number(payload.counts?.unclear || 0),
      missing: Number(payload.counts?.missing || 0),
      userConfirmed: Number(payload.counts?.userConfirmed || 0)
    },
    confirmedSummary: Array.isArray(payload.confirmedSummary)
      ? payload.confirmedSummary.slice(0, 30).map(String)
      : [],
    questions: Array.isArray(payload.questions)
      ? payload.questions.slice(0, 8).map(String)
      : [],
    assumptionLedger: Array.isArray(payload.assumptionLedger)
      ? payload.assumptionLedger.slice(0, 200).map((a) => ({
          id: String(a.id || ''),
          field: String(a.field || ''),
          value: String(a.value || ''),
          reason: String(a.reason || ''),
          resolvedId: String(a.resolvedId || ''),
          source: String(a.source || 'manual'),
          timestamp: String(a.timestamp || '')
        }))
      : [],
    userOverrides:
      payload.userOverrides && typeof payload.userOverrides === 'object'
        ? payload.userOverrides
        : {},
    snapshot: payload.snapshot && typeof payload.snapshot === 'object' ? payload.snapshot : null,
    sourceClientRequest: normalizeSourceClientRequest(payload.sourceClientRequest),
    currentVersion: Number(payload.currentVersion || 1),
    versions: Array.isArray(payload.versions) ? payload.versions.slice(-40) : []
  };
}

function generatePublicId() {
  return `BR-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

export async function saveBriefRecord(userId, payload) {
  const record = buildRecordPayload(payload);
  if (!record.publicId) record.publicId = generatePublicId();

  if (mongoConnected) {
    const doc = await BriefRecordModel.create({ ...record, userId });
    return doc.toObject();
  }

  const memDoc = {
    _id: `brf_${crypto.randomUUID().slice(0, 12)}`,
    userId,
    ...record,
    shareToken: null,
    shareEnabled: false,
    shareUpdatedAt: null,
    sharedWith: [],
    workspaceSettings: {},
    clientResponses: [],
    developerFeedback: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  memoryBriefs.unshift(memDoc);
  return memDoc;
}

function sharedEntryFor(brief, userId) {
  return (
    (Array.isArray(brief?.sharedWith) ? brief.sharedWith : []).find(
      (entry) => String(entry.userId) === String(userId)
    ) || null
  );
}

function briefWithAccess(brief, userId) {
  if (!brief) return null;
  const isOwner = String(brief.userId) === String(userId);
  const access = isOwner ? null : sharedEntryFor(brief, userId);
  const view = {
    ...brief,
    ownerRole: normalizeOwnerRole(brief.ownerRole),
    isOwner,
    accessRole: isOwner ? 'owner' : access?.role || 'viewer'
  };
  delete view.clientReview;
  if (!isOwner) {
    delete view.shareToken;
    delete view.clientResponses;
  }
  return view;
}

/**
 * Read access for the owner and anyone granted access through a share link or a
 * direct grant. Mutation helpers stay owner-only.
 */
export async function getBriefRecord(userId, briefId) {
  if (mongoConnected) {
    try {
      const brief = await BriefRecordModel.findOne({
        _id: briefId,
        $or: [{ userId }, { 'sharedWith.userId': userId }]
      }).lean();
      return briefWithAccess(brief, userId);
    } catch {
      return null;
    }
  }
  const found =
    memoryBriefs.find(
      (b) =>
        b._id === briefId &&
        (String(b.userId) === String(userId) || Boolean(sharedEntryFor(b, userId)))
    ) || null;
  return briefWithAccess(found, userId);
}

export async function getOwnedBriefRecord(userId, briefId) {
  if (mongoConnected) {
    try {
      return await BriefRecordModel.findOne({ _id: briefId, userId }).lean();
    } catch {
      return null;
    }
  }
  return (
    memoryBriefs.find(
      (b) => b._id === briefId && String(b.userId) === String(userId)
    ) || null
  );
}

export async function updateBriefRecord(userId, briefId, payload) {
  const patch = buildRecordPayload(payload);
  // Never overwrite a stored project id with an empty value on older records.
  if (!patch.publicId) delete patch.publicId;

  if (mongoConnected) {
    try {
      return await BriefRecordModel.findOneAndUpdate(
        { _id: briefId, userId },
        { $set: patch },
        { new: true }
      ).lean();
    } catch {
      return null;
    }
  }

  const found = memoryBriefs.find(
    (b) => b._id === briefId && String(b.userId) === String(userId)
  );
  if (!found) return null;
  Object.assign(found, patch, { updatedAt: new Date().toISOString() });
  return found;
}

export async function setBriefShare(userId, briefId, { enabled, token = null }) {
  const timestamp = new Date().toISOString();
  const baseStatus = enabled ? 'shared' : 'draft';

  if (mongoConnected) {
    try {
      const update = enabled
        ? {
            $set: {
              shareEnabled: true,
              shareToken: token || crypto.randomBytes(24).toString('base64url'),
              shareUpdatedAt: timestamp,
              projectStatus: baseStatus
            }
          }
        : {
            $set: {
              shareEnabled: false,
              shareUpdatedAt: timestamp,
              projectStatus: baseStatus
            },
            $unset: { shareToken: '' }
          };
      return await BriefRecordModel.findOneAndUpdate(
        { _id: briefId, userId },
        update,
        { new: true }
      ).lean();
    } catch {
      return null;
    }
  }

  const found = memoryBriefs.find(
    (b) => b._id === briefId && String(b.userId) === String(userId)
  );
  if (!found) return null;
  found.shareEnabled = Boolean(enabled);
  found.shareToken = enabled
    ? token || crypto.randomBytes(24).toString('base64url')
    : null;
  found.shareUpdatedAt = timestamp;
  found.projectStatus = found.archived === true ? 'archived' : baseStatus;
  found.updatedAt = timestamp;
  return found;
}

function versionSnapshotOf(version) {
  return version?.snapshot && typeof version.snapshot === 'object' ? version.snapshot : null;
}

function versionNumber(value) {
  return Number(value) || 0;
}

function nextVersionNumber(versions = []) {
  return versions.reduce((max, version) => Math.max(max, versionNumber(version.version)), 0) + 1;
}

function trimVersions(versions = [], currentVersion) {
  const cap = 40;
  if (versions.length <= cap) return versions;
  const keep = [...versions];
  // Prune the oldest autosaved, unpinned, non-current revision first.
  while (keep.length > cap) {
    const index = keep.findIndex(
      (version) =>
        version.auto === true &&
        version.pinned !== true &&
        versionNumber(version.version) !== versionNumber(currentVersion)
    );
    if (index === -1) break;
    keep.splice(index, 1);
  }
  return keep.slice(-cap);
}

function withVersionDiffs(versions = []) {
  return attachVersionDiffs(versions);
}

function applyRestoredVersion(record, target, { label = '', note = '' } = {}) {
  const versions = Array.isArray(record.versions) ? record.versions : [];
  const version = nextVersionNumber(versions);
  const snapshot = versionSnapshotOf(target);
  if (!snapshot) return null;

  const userOverrides = { ...(target.userOverrides || {}) };
  if (record.sourceClientRequest) {
    if (record.sourceClientRequest.timeline) {
      userOverrides.targetDeadline = record.sourceClientRequest.timeline;
    }
    if (record.sourceClientRequest.budget) {
      userOverrides.budget = record.sourceClientRequest.budget;
    }
  }
  const assumptionLedger = Array.isArray(target.assumptionLedger) ? target.assumptionLedger : [];
  const state = recomputeBriefState({ result: snapshot, userOverrides, assumptionLedger });
  const restored = buildVersionRecord({
    result: snapshot,
    userOverrides,
    assumptionLedger,
    projectTitle: record.projectTitle,
    version,
    label,
    note: note || `Restored from v${target.version}`,
    auto: false,
    pinned: false
  });
  const nextVersions = withVersionDiffs(trimVersions([...versions, restored], version));

  return {
    versions: nextVersions,
    currentVersion: version,
    snapshot,
    userOverrides,
    assumptionLedger,
    versionLabel: restored.label,
    counts: state.counts,
    confirmedSummary: state.confirmedItems.map((item) => item.description),
    questions: state.questions.map((question) => question.question),
    budget:
      userOverrides.budget ||
      state.brief?.overview?.budget?.value ||
      record.budget ||
      'To be confirmed',
    targetDeadline:
      userOverrides.targetDeadline ||
      state.brief?.overview?.targetDeadline?.value ||
      record.targetDeadline ||
      'To be confirmed',
    definitionOfDone:
      userOverrides.definitionOfDone || record.definitionOfDone || 'To be confirmed'
  };
}

const WORKSPACE_DEFAULTS = Object.freeze({
  allowDeveloperSuggestions: true,
  allowVoiceFeedback: true,
  defaultView: 'workspace'
});

function normalizeWorkspaceSettings(value = {}, base = {}) {
  const merged = { ...WORKSPACE_DEFAULTS, ...(base || {}), ...(value || {}) };
  return {
    allowDeveloperSuggestions: merged.allowDeveloperSuggestions !== false,
    allowVoiceFeedback: merged.allowVoiceFeedback !== false,
    defaultView: merged.defaultView === 'developer' ? 'developer' : 'workspace'
  };
}

export async function updateBriefMeta(userId, briefId, patch = {}) {
  const timestamp = new Date().toISOString();
  const clean = {};
  if (typeof patch.projectTitle === 'string' && patch.projectTitle.trim()) {
    clean.projectTitle = patch.projectTitle.trim().slice(0, 200);
  }
  if (typeof patch.projectType === 'string') {
    clean.projectType = normalizeProjectType(patch.projectType);
  }
  if (patch.tags !== undefined) clean.tags = normalizeTags(patch.tags);
  if (patch.archived !== undefined) clean.archived = patch.archived === true;
  if (typeof patch.targetDeadline === 'string') {
    clean.targetDeadline = patch.targetDeadline.trim().slice(0, 160) || 'To be confirmed';
  }
  if (typeof patch.budget === 'string') {
    clean.budget = patch.budget.trim().slice(0, 160) || 'To be confirmed';
  }
  if (typeof patch.definitionOfDone === 'string') {
    clean.definitionOfDone = patch.definitionOfDone.trim().slice(0, 300) || 'To be confirmed';
  }
  const overrideFields = ['targetDeadline', 'budget', 'definitionOfDone'].filter(
    (field) => clean[field] !== undefined
  );

  if (mongoConnected) {
    try {
      const existing = await BriefRecordModel.findOne({ _id: briefId, userId }).lean();
      if (!existing) return null;
      // A project started from a public client request is a frozen copy:
      // title, type, timeline and budget keep the client's values.
      if (existing.sourceClientRequest) {
        delete clean.projectTitle;
        delete clean.projectType;
        delete clean.targetDeadline;
        delete clean.budget;
        overrideFields.splice(0, overrideFields.length, ...['definitionOfDone'].filter(
          (field) => clean[field] !== undefined
        ));
      }
      const explicitStatus =
        typeof patch.projectStatus === 'string'
          ? patch.projectStatus
          : existing.projectStatus === 'archived' && clean.archived === false
            ? 'draft'
            : existing.projectStatus;
      clean.projectStatus = deriveProjectStatus({
        archived: clean.archived ?? existing.archived === true,
        shareEnabled: existing.shareEnabled === true,
        explicitStatus
      });
      if (overrideFields.length > 0) {
        clean.userOverrides = { ...(existing.userOverrides || {}) };
        for (const field of overrideFields) clean.userOverrides[field] = clean[field];
      }
      if (patch.workspaceSettings !== undefined) {
        clean.workspaceSettings = normalizeWorkspaceSettings(
          patch.workspaceSettings,
          existing.workspaceSettings
        );
      }
      return await BriefRecordModel.findOneAndUpdate(
        { _id: briefId, userId },
        { $set: { ...clean, updatedAt: timestamp } },
        { new: true }
      ).lean();
    } catch {
      return null;
    }
  }

  const found = memoryBriefs.find(
    (b) => b._id === briefId && String(b.userId) === String(userId)
  );
  if (!found) return null;
  if (found.sourceClientRequest) {
    delete clean.projectTitle;
    delete clean.projectType;
    delete clean.targetDeadline;
    delete clean.budget;
    overrideFields.splice(0, overrideFields.length, ...['definitionOfDone'].filter(
      (field) => clean[field] !== undefined
    ));
  }
  Object.assign(found, clean);
  if (overrideFields.length > 0) {
    found.userOverrides = { ...(found.userOverrides || {}) };
    for (const field of overrideFields) found.userOverrides[field] = clean[field];
  }
  if (patch.workspaceSettings !== undefined) {
    found.workspaceSettings = normalizeWorkspaceSettings(
      patch.workspaceSettings,
      found.workspaceSettings
    );
  }
  found.projectStatus = deriveProjectStatus({
    archived: found.archived === true,
    shareEnabled: found.shareEnabled === true,
    explicitStatus:
      typeof patch.projectStatus === 'string'
        ? patch.projectStatus
        : found.projectStatus === 'archived' && clean.archived === false
          ? 'draft'
          : found.projectStatus
  });
  found.updatedAt = timestamp;
  return found;
}

export async function addBriefVersion(userId, briefId, { label = '', note = '' } = {}) {
  const timestamp = new Date().toISOString();

  if (mongoConnected) {
    try {
      const record = await BriefRecordModel.findOne({ _id: briefId, userId }).lean();
      if (!record || !record.snapshot) return null;
      const versions = Array.isArray(record.versions) ? record.versions : [];
      const version = nextVersionNumber(versions);
      const created = buildVersionRecord({
        result: record.snapshot,
        userOverrides: record.userOverrides || {},
        assumptionLedger: record.assumptionLedger || [],
        projectTitle: record.projectTitle,
        version,
        label,
        note: note || 'Saved version',
        auto: false,
        pinned: false
      });
      const nextVersions = withVersionDiffs(trimVersions([...versions, created], version));
      return await BriefRecordModel.findOneAndUpdate(
        { _id: briefId, userId },
        {
          $set: {
            versions: nextVersions,
            currentVersion: version,
            versionLabel: created.label,
            updatedAt: timestamp
          }
        },
        { new: true }
      ).lean();
    } catch {
      return null;
    }
  }

  const found = memoryBriefs.find(
    (b) => b._id === briefId && String(b.userId) === String(userId)
  );
  if (!found || !found.snapshot) return null;
  const versions = Array.isArray(found.versions) ? found.versions : [];
  const version = nextVersionNumber(versions);
  const created = buildVersionRecord({
    result: found.snapshot,
    userOverrides: found.userOverrides || {},
    assumptionLedger: found.assumptionLedger || [],
    projectTitle: found.projectTitle,
    version,
    label,
    note: note || 'Saved version',
    auto: false,
    pinned: false
  });
  found.versions = withVersionDiffs(trimVersions([...versions, created], version));
  found.currentVersion = version;
  found.versionLabel = created.label;
  found.updatedAt = timestamp;
  return found;
}

export async function updateBriefVersionMeta(userId, briefId, targetVersion, patch = {}) {
  const timestamp = new Date().toISOString();
  const versionNo = versionNumber(targetVersion);

  if (mongoConnected) {
    try {
      const record = await BriefRecordModel.findOne({ _id: briefId, userId }).lean();
      if (!record || !Array.isArray(record.versions)) return null;
      let changed = false;
      const versions = record.versions.map((version) => {
        if (versionNumber(version.version) !== versionNo) return version;
        changed = true;
        return {
          ...version,
          ...(typeof patch.label === 'string' ? { label: patch.label.slice(0, 80) } : {}),
          ...(typeof patch.note === 'string' ? { note: patch.note.slice(0, 300) } : {}),
          ...(typeof patch.pinned === 'boolean' ? { pinned: patch.pinned } : {})
        };
      });
      if (!changed) return null;
      const isCurrent = versionNumber(record.currentVersion) === versionNo;
      const current = versions.find((version) => versionNumber(version.version) === versionNo);
      return await BriefRecordModel.findOneAndUpdate(
        { _id: briefId, userId },
        {
          $set: {
            versions,
            ...(isCurrent ? { versionLabel: current?.label || '' } : {}),
            updatedAt: timestamp
          }
        },
        { new: true }
      ).lean();
    } catch {
      return null;
    }
  }

  const found = memoryBriefs.find(
    (b) => b._id === briefId && String(b.userId) === String(userId)
  );
  if (!found || !Array.isArray(found.versions)) return null;
  const target = found.versions.find((version) => versionNumber(version.version) === versionNo);
  if (!target) return null;
  if (typeof patch.label === 'string') target.label = patch.label.slice(0, 80);
  if (typeof patch.note === 'string') target.note = patch.note.slice(0, 300);
  if (typeof patch.pinned === 'boolean') target.pinned = patch.pinned;
  if (versionNumber(found.currentVersion) === versionNo) found.versionLabel = target.label || '';
  found.updatedAt = timestamp;
  return found;
}

export async function deleteBriefVersion(userId, briefId, targetVersion) {
  const timestamp = new Date().toISOString();
  const versionNo = versionNumber(targetVersion);

  if (mongoConnected) {
    try {
      const record = await BriefRecordModel.findOne({ _id: briefId, userId }).lean();
      if (!record || !Array.isArray(record.versions)) return null;
      const versions = record.versions;
      const target = versions.find((version) => versionNumber(version.version) === versionNo);
      if (!target) return null;
      if (versionNumber(record.currentVersion) === versionNo || versions.length <= 1) {
        return { error: 'The current or only revision cannot be deleted.' };
      }
      const nextVersions = withVersionDiffs(
        versions.filter((version) => versionNumber(version.version) !== versionNo)
      );
      return await BriefRecordModel.findOneAndUpdate(
        { _id: briefId, userId },
        { $set: { versions: nextVersions, updatedAt: timestamp } },
        { new: true }
      ).lean();
    } catch {
      return null;
    }
  }

  const found = memoryBriefs.find(
    (b) => b._id === briefId && String(b.userId) === String(userId)
  );
  if (!found || !Array.isArray(found.versions)) return null;
  const target = found.versions.find((version) => versionNumber(version.version) === versionNo);
  if (!target) return null;
  if (versionNumber(found.currentVersion) === versionNo || found.versions.length <= 1) {
    return { error: 'The current or only revision cannot be deleted.' };
  }
  found.versions = withVersionDiffs(
    found.versions.filter((version) => versionNumber(version.version) !== versionNo)
  );
  found.updatedAt = timestamp;
  return found;
}

export async function restoreBriefVersion(userId, briefId, targetVersion, options = {}) {
  const timestamp = new Date().toISOString();
  const versionNo = versionNumber(targetVersion);

  if (mongoConnected) {
    try {
      const record = await BriefRecordModel.findOne({ _id: briefId, userId }).lean();
      if (!record || !Array.isArray(record.versions)) return null;
      const target = record.versions.find((version) => versionNumber(version.version) === versionNo);
      if (!target) return null;
      const patch = applyRestoredVersion(record, target, options);
      if (!patch) return null;
      return await BriefRecordModel.findOneAndUpdate(
        { _id: briefId, userId },
        { $set: { ...patch, updatedAt: timestamp } },
        { new: true }
      ).lean();
    } catch {
      return null;
    }
  }

  const found = memoryBriefs.find(
    (b) => b._id === briefId && String(b.userId) === String(userId)
  );
  if (!found || !Array.isArray(found.versions)) return null;
  const target = found.versions.find((version) => versionNumber(version.version) === versionNo);
  if (!target) return null;
  const patch = applyRestoredVersion(found, target, options);
  if (!patch) return null;
  Object.assign(found, patch, { updatedAt: timestamp });
  return found;
}

export async function findBriefByShareToken(token) {
  const clean = typeof token === 'string' ? token.trim() : '';
  if (!clean) return null;

  if (mongoConnected) {
    return BriefRecordModel.findOne({ shareToken: clean, shareEnabled: true }).lean();
  }
  return (
    memoryBriefs.find((brief) => brief.shareToken === clean && brief.shareEnabled === true) || null
  );
}


function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesHistoryQuery(brief, filters = {}) {
  const query = String(filters.q || '').trim().toLowerCase();
  if (query) {
    const haystack = [
      brief.projectTitle,
      brief.rawPrompt,
      (brief.domains || []).join(' '),
      (brief.tags || []).join(' '),
      brief.versionLabel,
      projectTypeLabel(brief.projectType),
      projectStatusLabel(brief.projectStatus)
    ]
      .join(' ')
      .toLowerCase();
    if (!haystack.includes(query)) return false;
  }

  const type = filters.type && filters.type !== 'all' ? normalizeProjectType(filters.type) : '';
  if (type && normalizeProjectType(brief.projectType) !== type) return false;

  const status =
    filters.status && filters.status !== 'all' ? normalizeProjectStatus(filters.status) : '';
  if (status) {
    const derived = deriveProjectStatus({
      archived: brief.archived === true,
      shareEnabled: brief.shareEnabled === true,
      explicitStatus: brief.projectStatus
    });
    if (derived !== status) return false;
  }

  if (filters.shared === 'true' && brief.shareEnabled !== true) return false;
  if (filters.shared === 'false' && brief.shareEnabled === true) return false;

  return true;
}

function sortHistoryBriefs(briefs, sort = 'recent') {
  const list = [...briefs];
  if (sort === 'name') {
    return list.sort((a, b) =>
      String(a.projectTitle || '').localeCompare(String(b.projectTitle || ''), undefined, {
        sensitivity: 'base'
      })
    );
  }
  if (sort === 'version') {
    return list.sort(
      (a, b) =>
        (Number(b.currentVersion) || 1) - (Number(a.currentVersion) || 1) ||
        new Date(b.updatedAt || b.createdAt || 0).getTime() -
          new Date(a.updatedAt || a.createdAt || 0).getTime()
    );
  }
  return list.sort(
    (a, b) =>
      new Date(b.updatedAt || b.createdAt || 0).getTime() -
      new Date(a.updatedAt || a.createdAt || 0).getTime()
  );
}

function summarizeBriefForHistory(brief) {
  const meta = deriveProjectSummary(brief);
  const feedback = Array.isArray(brief.developerFeedback) ? brief.developerFeedback : [];
  const sharedWith = (Array.isArray(brief.sharedWith) ? brief.sharedWith : []).map((entry) => ({
    userId: String(entry.userId),
    name: entry.name || '',
    role: entry.role || 'client',
    grantedAt: entry.grantedAt || null,
    grantedVia: entry.grantedVia || 'share_link'
  }));
  return {
    _id: brief._id,
    ownerRole: normalizeOwnerRole(brief.ownerRole),
    publicId: projectPublicId(brief),
    projectTitle: brief.projectTitle || 'Untitled Project Brief',
    projectType: meta.projectType,
    projectTypeLabel: meta.projectTypeLabel,
    projectStatus: meta.projectStatus,
    projectStatusLabel: meta.projectStatusLabel,
    versionTag: meta.versionTag,
    versionLabel: meta.versionLabel,
    tags: meta.tags,
    archived: brief.archived === true,
    rawPrompt: String(brief.rawPrompt || '').slice(0, 600),
    domains: brief.domains || ['general'],
    targetDeadline: brief.targetDeadline || 'To be confirmed',
    budget: brief.budget || 'To be confirmed',
    definitionOfDone: brief.definitionOfDone || 'To be confirmed',
    counts: brief.counts || {},
    openCount: meta.openCount,
    currentVersion: brief.currentVersion || 1,
    shareEnabled: Boolean(brief.shareEnabled),
    sharedWith,
    sharedCount: sharedWith.length,
    feedbackCount: feedback.length,
    openFeedback: feedback.filter((entry) => entry.status === 'open').length,
    workspaceSettings: normalizeWorkspaceSettings(brief.workspaceSettings),
    createdAt: brief.createdAt || null,
    updatedAt: brief.updatedAt || brief.createdAt || null
  };
}

export async function listBriefRecordsByUser(userId, filters = {}) {
  const limit = Math.min(Math.max(Number(filters.limit) || 50, 1), 50);
  const type = filters.type && filters.type !== 'all' ? normalizeProjectType(filters.type) : '';
  const status =
    filters.status && filters.status !== 'all' ? normalizeProjectStatus(filters.status) : '';
  const query = String(filters.q || '').trim().slice(0, 120);
  const shared = filters.shared;
  const sort = ['recent', 'name', 'version'].includes(filters.sort) ? filters.sort : 'recent';

  if (mongoConnected) {
    const mongoQuery = { $or: [{ userId }, { 'sharedWith.userId': userId }] };
    if (type) mongoQuery.projectType = type;
    if (status) mongoQuery.projectStatus = status;
    if (shared === 'true') mongoQuery.shareEnabled = true;
    if (shared === 'false') mongoQuery.shareEnabled = { $ne: true };
    if (query) {
      const rx = new RegExp(escapeRegex(query), 'i');
      mongoQuery.$and = [
        {
          $or: [
            { projectTitle: rx },
            { rawPrompt: rx },
            { tags: rx },
            { versionLabel: rx },
            { domains: rx }
          ]
        }
      ];
    }
    const sortSpec =
      sort === 'name'
        ? { projectTitle: 1 }
        : sort === 'version'
          ? { currentVersion: -1, updatedAt: -1 }
          : { updatedAt: -1 };
    const docs = await BriefRecordModel.find(mongoQuery)
      .sort(sortSpec)
      .limit(limit)
      .select(
        'userId ownerRole publicId projectTitle projectType projectStatus tags archived versionLabel rawPrompt domains targetDeadline budget definitionOfDone counts currentVersion shareEnabled sharedWith developerFeedback workspaceSettings createdAt updatedAt'
      )
      .lean();
    return docs.map((brief) => {
      const summary = summarizeBriefForHistory(brief);
      const isOwner = String(brief.userId) === String(userId);
      return {
        ...summary,
        isOwner,
        canClientReview: !isOwner && hasClientReviewAccess(brief, userId),
        accessRole: isOwner ? 'owner' : sharedEntryFor(brief, userId)?.role || 'viewer'
      };
    });
  }

  return sortHistoryBriefs(
    memoryBriefs.filter(
      (brief) =>
        (String(brief.userId) === String(userId) || Boolean(sharedEntryFor(brief, userId))) &&
        matchesHistoryQuery(brief, filters)
    ),
    sort
  )
    .slice(0, limit)
    .map((brief) => {
      const isOwner = String(brief.userId) === String(userId);
      return {
        ...summarizeBriefForHistory(brief),
        isOwner,
        canClientReview: !isOwner && hasClientReviewAccess(brief, userId),
        accessRole: isOwner ? 'owner' : sharedEntryFor(brief, userId)?.role || 'viewer'
      };
    });
}

export async function deleteBriefRecord(userId, briefId) {
  if (mongoConnected) {
    const res = await BriefRecordModel.deleteOne({ _id: briefId, userId });
    return res.deletedCount > 0;
  }
  const idx = memoryBriefs.findIndex(
    (b) => b._id === briefId && String(b.userId) === String(userId)
  );
  if (idx === -1) return false;
  memoryBriefs.splice(idx, 1);
  return true;
}

function accessEntryFromUser(user, grantedVia = 'share_link') {
  return {
    userId: String(user._id || user.id || user.userId),
    name: String(user.name || 'Signed-in user').slice(0, 80),
    email: String(user.email || '').toLowerCase().slice(0, 160),
    role: user.role || 'client',
    grantedAt: new Date().toISOString(),
    grantedVia
  };
}

/**
 * Record an authenticated visitor who opened a share link, so the owner can see
 * exactly who has access. Deduplicated by userId and never records the owner.
 */
export async function recordShareAccess(token, user) {
  const brief = await findBriefByShareToken(token);
  if (!brief || !user) return null;
  if (String(brief.userId) === String(user.id || user._id)) return brief;
  if (sharedEntryFor(brief, user.id || user._id)) return brief;

  const entry = accessEntryFromUser(user, 'share_link');
  if (mongoConnected) {
    try {
      return await BriefRecordModel.findOneAndUpdate(
        { _id: brief._id, 'sharedWith.userId': { $ne: entry.userId } },
        { $push: { sharedWith: entry } },
        { new: true }
      ).lean();
    } catch {
      return null;
    }
  }
  const found = memoryBriefs.find((item) => item._id === brief._id);
  if (!found) return null;
  if (!Array.isArray(found.sharedWith)) found.sharedWith = [];
  if (!sharedEntryFor(found, entry.userId)) found.sharedWith.push(entry);
  found.updatedAt = new Date().toISOString();
  return found;
}

export async function listBriefAccess(userId, briefId) {
  const brief = await getOwnedBriefRecord(userId, briefId);
  if (!brief) return null;
  return (Array.isArray(brief.sharedWith) ? brief.sharedWith : []).map((entry) => ({
    userId: String(entry.userId),
    name: entry.name || '',
    email: entry.email || '',
    role: entry.role || 'client',
    grantedAt: entry.grantedAt || null,
    grantedVia: entry.grantedVia || 'share_link'
  }));
}

export async function grantBriefAccess(userId, briefId, targetUser) {
  const brief = await getOwnedBriefRecord(userId, briefId);
  if (!brief || !targetUser) return null;
  const targetId = String(targetUser._id || targetUser.userId);
  if (targetId === String(userId)) {
    return { error: 'The project owner already has full access.' };
  }
  const existing = sharedEntryFor(brief, targetId);
  const entry = accessEntryFromUser(targetUser, 'direct');
  const targetObjectId = mongoose.Types.ObjectId.isValid(targetId)
    ? new mongoose.Types.ObjectId(targetId)
    : targetId;
  if (mongoConnected) {
    try {
      const update = existing
        ? { $set: {
            'sharedWith.$[entry].name': entry.name,
            'sharedWith.$[entry].role': entry.role,
            'sharedWith.$[entry].email': entry.email,
            'sharedWith.$[entry].grantedVia': 'direct'
          } }
        : { $push: { sharedWith: entry } };
      return await BriefRecordModel.findOneAndUpdate(
        { _id: briefId, userId },
        update,
        existing
          ? { new: true, arrayFilters: [{ 'entry.userId': targetObjectId }] }
          : { new: true }
      ).lean();
    } catch {
      return null;
    }
  }
  const found = memoryBriefs.find(
    (b) => b._id === briefId && String(b.userId) === String(userId)
  );
  if (!found) return null;
  if (!Array.isArray(found.sharedWith)) found.sharedWith = [];
  if (existing) {
    existing.name = entry.name;
    existing.role = entry.role;
    existing.email = entry.email;
    existing.grantedVia = 'direct';
  } else {
    found.sharedWith.push(entry);
  }
  found.updatedAt = new Date().toISOString();
  return found;
}

export async function revokeBriefAccess(userId, briefId, targetUserId) {
  const targetObjectId = mongoose.Types.ObjectId.isValid(targetUserId)
    ? new mongoose.Types.ObjectId(targetUserId)
    : targetUserId;
  if (mongoConnected) {
    try {
      return await BriefRecordModel.findOneAndUpdate(
        { _id: briefId, userId },
        { $pull: { sharedWith: { userId: targetObjectId } } },
        { new: true }
      ).lean();
    } catch {
      return null;
    }
  }
  const found = memoryBriefs.find(
    (b) => b._id === briefId && String(b.userId) === String(userId)
  );
  if (!found) return null;
  found.sharedWith = (Array.isArray(found.sharedWith) ? found.sharedWith : []).filter(
    (entry) => String(entry.userId) !== String(targetUserId)
  );
  found.updatedAt = new Date().toISOString();
  return found;
}

function feedbackEntry(author, payload = {}) {
  return {
    id: `fb_${crypto.randomUUID().slice(0, 12)}`,
    authorId: String(author.id || author._id),
    authorName: String(author.name || 'Reviewer').slice(0, 80),
    authorRole: author.role || 'developer',
    targetSection: String(payload.targetSection || 'general').slice(0, 80),
    targetItemId: String(payload.targetItemId || '').slice(0, 120),
    comment: moderateText(payload.comment).slice(0, 2000),
    source: payload.source === 'voice' ? 'voice' : 'text',
    kind: ['question', 'change_request'].includes(payload.kind) ? payload.kind : 'note',
    status: 'open',
    replies: [],
    createdAt: new Date().toISOString()
  };
}

function feedbackReplyEntry(author, payload = {}) {
  return {
    id: `fr_${crypto.randomUUID().slice(0, 12)}`,
    authorId: String(author.id || author._id),
    authorName: String(author.name || 'Developer').slice(0, 80),
    authorRole: author.role || 'developer',
    comment: moderateText(payload.comment).slice(0, 2000),
    source: payload.source === 'voice' ? 'voice' : 'text',
    createdAt: new Date().toISOString()
  };
}

export async function addDeveloperFeedback(readerId, briefId, author, payload = {}) {
  const brief = await getBriefRecord(readerId, briefId);
  if (!brief) return null;
  const entry = feedbackEntry(author, payload);
  if (!entry.comment) return { error: 'Feedback cannot be empty.' };

  if (mongoConnected) {
    try {
      return await BriefRecordModel.findOneAndUpdate(
        { _id: briefId, $or: [{ userId: readerId }, { 'sharedWith.userId': readerId }] },
        { $push: { developerFeedback: entry } },
        { new: true }
      ).lean();
    } catch {
      return null;
    }
  }
  const found = memoryBriefs.find(
    (b) => b._id === briefId && Boolean(sharedEntryFor(b, readerId))
  ) || memoryBriefs.find((b) => b._id === briefId && String(b.userId) === String(readerId));
  if (!found) return null;
  if (!Array.isArray(found.developerFeedback)) found.developerFeedback = [];
  found.developerFeedback.push(entry);
  found.updatedAt = new Date().toISOString();
  return found;
}

export async function addDeveloperFeedbackReply(readerId, briefId, feedbackId, author, payload = {}) {
  const brief = await getBriefRecord(readerId, briefId);
  if (!brief) return null;
  const reply = feedbackReplyEntry(author, payload);
  if (!reply.comment) return { error: 'Reply cannot be empty.' };

  if (mongoConnected) {
    try {
      return await BriefRecordModel.findOneAndUpdate(
        {
          _id: briefId,
          'developerFeedback.id': feedbackId,
          $or: [{ userId: readerId }, { 'sharedWith.userId': readerId }]
        },
        { $push: { 'developerFeedback.$.replies': reply } },
        { new: true }
      ).lean();
    } catch {
      return null;
    }
  }
  const found = memoryBriefs.find(
    (b) => b._id === briefId &&
      (String(b.userId) === String(readerId) || Boolean(sharedEntryFor(b, readerId)))
  );
  if (!found) return null;
  const entry = (Array.isArray(found.developerFeedback) ? found.developerFeedback : []).find(
    (item) => item.id === feedbackId
  );
  if (!entry) return null;
  if (!Array.isArray(entry.replies)) entry.replies = [];
  entry.replies.push(reply);
  found.updatedAt = new Date().toISOString();
  return found;
}

export async function updateDeveloperFeedbackStatus(userId, briefId, feedbackId, status) {
  if (!['open', 'acknowledged', 'resolved'].includes(status)) return null;

  if (mongoConnected) {
    try {
      return await BriefRecordModel.findOneAndUpdate(
        { _id: briefId, userId, 'developerFeedback.id': feedbackId },
        { $set: { 'developerFeedback.$.status': status, updatedAt: new Date().toISOString() } },
        { new: true }
      ).lean();
    } catch {
      return null;
    }
  }
  const found = memoryBriefs.find(
    (b) => b._id === briefId && String(b.userId) === String(userId)
  );
  if (!found) return null;
  const entry = (Array.isArray(found.developerFeedback) ? found.developerFeedback : []).find(
    (item) => item.id === feedbackId
  );
  if (!entry) return null;
  entry.status = status;
  found.updatedAt = new Date().toISOString();
  return found;
}

function hasClientReviewAccess(brief, userId) {
  const access = sharedEntryFor(brief, userId);
  return access?.role === 'client' && access.grantedVia === 'direct';
}

export async function getClientReviewRecord(userId, briefId) {
  if (mongoConnected) {
    if (!mongoose.Types.ObjectId.isValid(briefId)) return null;
    return BriefRecordModel.findOne({
      _id: briefId,
      $or: [
        { userId },
        { sharedWith: { $elemMatch: { userId, role: 'client', grantedVia: 'direct' } } }
      ]
    }).lean();
  }
  return memoryBriefs.find((brief) => brief._id === briefId &&
    (String(brief.userId) === String(userId) || hasClientReviewAccess(brief, userId))) || null;
}

function sanitizeClientAnswer(value) {
  return String(value || '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, 2000);
}

function clientResponseEntry(answer = {}, { respondentName = '', user = null } = {}) {
  const answerText = sanitizeClientAnswer(answer.answerText);
  if (!answerText) return null;
  const name =
    String(respondentName || user?.name || 'Client').replace(/\s+/g, ' ').trim().slice(0, 80) ||
    'Client';
  return {
    id: `cr_${crypto.randomUUID().slice(0, 12)}`,
    questionId: String(answer.questionId || '').trim().slice(0, 120),
    questionText: String(answer.questionText || '').trim().slice(0, 400),
    answerText,
    respondentName: name,
    respondentUserId: user?.id ? String(user.id) : null,
    status: 'pending',
    createdAt: new Date().toISOString(),
    resolvedAt: null
  };
}

/**
 * Store client answers submitted through a public share link. Answers always
 * start as `pending`; they never promote requirements on their own.
 */
export async function addClientResponseByShareToken(
  token,
  { answers = [], respondentName = '', user = null } = {}
) {
  const brief = await findBriefByShareToken(token);
  if (!brief || !brief.shareEnabled) return null;

  const entries = (Array.isArray(answers) ? answers : [])
    .map((answer) => clientResponseEntry(answer, { respondentName, user }))
    .filter(Boolean)
    .slice(0, 12);
  if (entries.length === 0) return { error: 'Enter an answer before sending.' };

  const existing = Array.isArray(brief.clientResponses) ? brief.clientResponses.length : 0;
  const accepted = entries.slice(0, Math.max(0, 200 - existing));
  if (accepted.length === 0) {
    return { error: 'This brief has reached its client reply limit.' };
  }

  const timestamp = new Date().toISOString();
  if (mongoConnected) {
    try {
      return await BriefRecordModel.findOneAndUpdate(
        { _id: brief._id, shareEnabled: true },
        {
          $push: { clientResponses: { $each: accepted } },
          $set: { updatedAt: timestamp }
        },
        { new: true }
      ).lean();
    } catch {
      return null;
    }
  }

  const found = memoryBriefs.find((item) => item._id === brief._id);
  if (!found) return null;
  if (!Array.isArray(found.clientResponses)) found.clientResponses = [];
  found.clientResponses.push(...accepted);
  found.updatedAt = timestamp;
  return found;
}

/**
 * Owner-only status transition for a client answer: pending → applied or
 * dismissed. Applying is a developer decision recorded in the Assumption
 * Ledger; it is never treated as client confirmation.
 */
export async function updateClientResponseStatus(userId, briefId, responseId, status) {
  if (!['pending', 'applied', 'dismissed'].includes(status)) return null;
  const resolvedAt = status === 'pending' ? null : new Date().toISOString();
  const timestamp = new Date().toISOString();

  if (mongoConnected) {
    try {
      const updated = await BriefRecordModel.findOneAndUpdate(
        { _id: briefId, userId, 'clientResponses.id': responseId },
        {
          $set: {
            'clientResponses.$.status': status,
            'clientResponses.$.resolvedAt': resolvedAt,
            updatedAt: timestamp
          }
        },
        { new: true }
      ).lean();
      return updated || null;
    } catch {
      return null;
    }
  }

  const found = memoryBriefs.find(
    (brief) => brief._id === briefId && String(brief.userId) === String(userId)
  );
  if (!found) return null;
  const entry = (Array.isArray(found.clientResponses) ? found.clientResponses : []).find(
    (item) => item.id === responseId
  );
  if (!entry) return null;
  entry.status = status;
  entry.resolvedAt = resolvedAt;
  found.updatedAt = timestamp;
  return found;
}

export async function saveClientReviewEntry(brief, entry) {
  const maxEntries = 250;
  if (mongoConnected) {
    const filters = {
      _id: brief._id,
      updatedAt: brief.updatedAt,
      userId: { $ne: entry.authorId },
      sharedWith: { $elemMatch: { userId: entry.authorId, role: 'client', grantedVia: 'direct' } },
      [`clientReview.${maxEntries - 1}`]: { $exists: false }
    };
    if (entry.kind === 'approval') {
      filters.clientReview = { $not: { $elemMatch: { authorId: entry.authorId, signature: entry.signature } } };
    }
    return Boolean(await BriefRecordModel.findOneAndUpdate(filters, { $push: { clientReview: entry } },
      { timestamps: false }).lean());
  }
  const record = memoryBriefs.find((item) => item._id === brief._id);
  if (!record || record.updatedAt !== brief.updatedAt || !hasClientReviewAccess(record, entry.authorId)) return false;
  const entries = (record.clientReview ||= []);
  if (entries.length >= maxEntries || (entry.kind === 'approval' && entries.some(
    (item) => item.signature === entry.signature && item.authorId === entry.authorId
  ))) return false;
  entries.push(entry);
  return true;
}

export function resetMemoryDb() {
  memoryUsers.length = 0;
  memoryBriefs.length = 0;
  memoryClientRequests.length = 0;
}

function normalizeClientRequest(row = {}) {
  const developers = Array.isArray(row.developers)
    ? row.developers.map((entry) => ({
        userId: String(entry?.userId || ''),
        name: entry?.name || 'Developer',
        startedAt: entry?.startedAt ? new Date(entry.startedAt).toISOString() : null
      }))
    : [];
  return {
    id: String(row._id || row.id || ''),
    projectTitle: row.projectTitle || '',
    summary: row.summary || '',
    projectType: row.projectType || 'general',
    budget: row.budget || '',
    timeline: row.timeline || '',
    status: row.status || 'open',
    clientName: row.clientName || 'Client',
    clientEmail: row.clientEmail || '',
    userId: String(row.userId || ''),
    developers,
    activeDeveloperCount: developers.length,
    createdAt: row.createdAt ? new Date(row.createdAt).toISOString() : null,
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : null
  };
}

/** Public, sanitized projection: no owner id, no email, no developer identities. */
export function publicClientRequest(row = {}) {
  const request = normalizeClientRequest(row);
  return {
    id: request.id,
    projectTitle: request.projectTitle,
    summary: request.summary,
    projectType: request.projectType,
    budget: request.budget,
    timeline: request.timeline,
    status: request.status,
    clientName: request.clientName,
    activeDeveloperCount: request.activeDeveloperCount,
    createdAt: request.createdAt,
    updatedAt: request.updatedAt
  };
}

export async function createClientRequest(user, payload = {}) {
  const doc = {
    userId: user.id,
    clientName: String(user.name || 'Client').slice(0, 80),
    clientEmail: String(user.email || '').toLowerCase(),
    projectTitle: moderateText(payload.projectTitle).slice(0, 120),
    summary: moderateText(payload.summary).slice(0, 2000),
    projectType: payload.projectType || 'general',
    budget: String(payload.budget || '').trim().slice(0, 120),
    timeline: String(payload.timeline || '').trim().slice(0, 120),
    status: 'open'
  };
  if (mongoConnected) {
    const created = await ClientRequestModel.create(doc);
    return normalizeClientRequest(created.toObject());
  }
  const now = new Date().toISOString();
  const record = {
    _id: `crq_${crypto.randomUUID().slice(0, 12)}`,
    ...doc,
    createdAt: now,
    updatedAt: now
  };
  memoryClientRequests.push(record);
  return normalizeClientRequest(record);
}

export async function listClientRequests(filters = {}) {
  const limit = Math.min(Math.max(Number(filters.limit) || 50, 1), 100);
  if (mongoConnected) {
    const query = { status: filters.status || { $ne: 'closed' } };
    const docs = await ClientRequestModel.find(query).sort({ createdAt: -1 }).limit(limit).lean();
    return docs.map(publicClientRequest);
  }
  return memoryClientRequests
    .filter((row) => (filters.status ? row.status === filters.status : row.status !== 'closed'))
    .slice()
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .slice(0, limit)
    .map(publicClientRequest);
}

export async function getClientRequest(id) {
  if (mongoConnected) {
    if (!mongoose.isValidObjectId(id)) return null;
    const doc = await ClientRequestModel.findById(id).lean();
    return doc ? publicClientRequest(doc) : null;
  }
  const found = memoryClientRequests.find((row) => row._id === id);
  return found ? publicClientRequest(found) : null;
}

export async function listClientRequestsByUser(userId) {
  if (mongoConnected) {
    const docs = await ClientRequestModel.find({ userId })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    return docs.map(normalizeClientRequest);
  }
  return memoryClientRequests
    .filter((row) => String(row.userId) === String(userId))
    .slice()
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .map(normalizeClientRequest);
}

export async function deleteClientRequest(userId, id) {
  if (mongoConnected) {
    if (!mongoose.isValidObjectId(id)) return false;
    const res = await ClientRequestModel.deleteOne({ _id: id, userId });
    return res.deletedCount > 0;
  }
  const index = memoryClientRequests.findIndex(
    (row) => row._id === id && String(row.userId) === String(userId)
  );
  if (index === -1) return false;
  memoryClientRequests.splice(index, 1);
  return true;
}

/**
 * Mark a developer as active on a public client request. Idempotent: a developer
 * who starts the same request twice is counted once. Public output exposes only
 * the aggregate count, never developer identities.
 */
export async function startClientRequestWork(user, id) {
  const entry = {
    userId: user.id,
    name: String(user.name || 'Developer').slice(0, 80),
    startedAt: new Date()
  };
  if (mongoConnected) {
    if (!mongoose.isValidObjectId(id)) return null;
    let doc = await ClientRequestModel.findOneAndUpdate(
      {
        _id: id,
        status: { $ne: 'closed' },
        'developers.userId': { $ne: user.id }
      },
      { $push: { developers: entry }, $set: { status: 'in_progress' } },
      { new: true }
    ).lean();
    if (!doc) {
      doc = await ClientRequestModel.findOne({ _id: id, status: { $ne: 'closed' } }).lean();
    }
    return doc ? publicClientRequest(doc) : null;
  }

  const found = memoryClientRequests.find((row) => row._id === id && row.status !== 'closed');
  if (!found) return null;
  if (!Array.isArray(found.developers)) found.developers = [];
  const already = found.developers.some((dev) => String(dev.userId) === String(user.id));
  if (!already) {
    found.developers.push({ ...entry, startedAt: entry.startedAt.toISOString() });
    found.status = 'in_progress';
    found.updatedAt = new Date().toISOString();
  }
  return publicClientRequest(found);
}
