import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { UserModel, BriefRecordModel } from './models.js';
import { buildVersionRecord, recomputeBriefState } from '../shared/briefState.js';
import { attachVersionDiffs } from '../shared/briefDiff.js';
import {
  deriveProjectSummary,
  deriveProjectStatus,
  deriveProjectType,
  formatVersionTag,
  normalizeProjectStatus,
  normalizeProjectType,
  normalizeTags,
  projectStatusLabel,
  projectTypeLabel
} from '../shared/projectMeta.js';

let mongoConnected = false;

// Graceful in-memory fallback when MongoDB URI is unavailable (e.g. offline tests)
const memoryUsers = [];
const memoryBriefs = [];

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

export async function createUser({ name, email, passwordHash, role = 'user' }) {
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
    projectTitle: String(payload.projectTitle || 'Untitled Project Brief').slice(0, 200),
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
    currentVersion: Number(payload.currentVersion || 1),
    versions: Array.isArray(payload.versions) ? payload.versions.slice(-40) : []
  };
}

export async function saveBriefRecord(userId, payload) {
  const record = buildRecordPayload(payload);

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
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
  memoryBriefs.unshift(memDoc);
  return memDoc;
}

export async function getBriefRecord(userId, briefId) {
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

  const userOverrides = target.userOverrides || {};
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

  if (mongoConnected) {
    try {
      const existing = await BriefRecordModel.findOne({ _id: briefId, userId }).lean();
      if (!existing) return null;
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
  Object.assign(found, clean);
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
  return {
    _id: brief._id,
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
    counts: brief.counts || {},
    openCount: meta.openCount,
    currentVersion: brief.currentVersion || 1,
    shareEnabled: Boolean(brief.shareEnabled),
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
    const mongoQuery = { userId };
    if (type) mongoQuery.projectType = type;
    if (status) mongoQuery.projectStatus = status;
    if (shared === 'true') mongoQuery.shareEnabled = true;
    if (shared === 'false') mongoQuery.shareEnabled = { $ne: true };
    if (query) {
      const rx = new RegExp(escapeRegex(query), 'i');
      mongoQuery.$or = [
        { projectTitle: rx },
        { rawPrompt: rx },
        { tags: rx },
        { versionLabel: rx },
        { domains: rx }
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
        'projectTitle projectType projectStatus tags archived versionLabel rawPrompt domains targetDeadline budget counts currentVersion shareEnabled createdAt updatedAt'
      )
      .lean();
    return docs.map(summarizeBriefForHistory);
  }

  return sortHistoryBriefs(
    memoryBriefs.filter(
      (brief) => String(brief.userId) === String(userId) && matchesHistoryQuery(brief, filters)
    ),
    sort
  )
    .slice(0, limit)
    .map(summarizeBriefForHistory);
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

export function resetMemoryDb() {
  memoryUsers.length = 0;
  memoryBriefs.length = 0;
}
