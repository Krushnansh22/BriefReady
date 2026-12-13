import mongoose from 'mongoose';

const UserSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 160 },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['user', 'admin'], default: 'user' }
  },
  { timestamps: true }
);

const LedgerEntrySchema = new mongoose.Schema(
  {
    id: String,
    field: String,
    value: String,
    reason: String,
    resolvedId: String,
    source: String,
    timestamp: String
  },
  { _id: false }
);

const BriefRecordSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    projectTitle: { type: String, required: true, trim: true, maxlength: 200 },
    projectType: {
      type: String,
      enum: ['website', 'mobile_app', 'ui_ux_design', 'api_backend', 'ai_ml', 'general'],
      default: 'general',
      index: true
    },
    projectStatus: {
      type: String,
      enum: ['draft', 'in_review', 'shared', 'archived'],
      default: 'draft',
      index: true
    },
    tags: { type: [String], default: [] },
    archived: { type: Boolean, default: false },
    versionLabel: { type: String, default: '', maxlength: 80 },
    rawPrompt: { type: String, required: true, maxlength: 25000 },
    domains: { type: [String], default: ['general'] },
    targetDeadline: { type: String, default: 'To be confirmed' },
    budget: { type: String, default: 'To be confirmed' },
    definitionOfDone: { type: String, default: 'To be confirmed' },
    counts: {
      confirmed: { type: Number, default: 0 },
      unclear: { type: Number, default: 0 },
      missing: { type: Number, default: 0 },
      userConfirmed: { type: Number, default: 0 }
    },
    confirmedSummary: { type: [String], default: [] },
    questions: { type: [String], default: [] },
    assumptionLedger: { type: [LedgerEntrySchema], default: [] },
    userOverrides: { type: mongoose.Schema.Types.Mixed, default: {} },
    // Full analysis snapshot so a saved brief can be reopened exactly.
    snapshot: { type: mongoose.Schema.Types.Mixed, default: null },
    currentVersion: { type: Number, default: 1 },
    versions: { type: [mongoose.Schema.Types.Mixed], default: [] },
    // Public, revocable client-facing share token (unique only when present).
    // No default: sparse unique indexes treat explicit nulls as duplicate keys.
    shareToken: { type: String, index: { unique: true, sparse: true } },
    shareEnabled: { type: Boolean, default: false },
    shareUpdatedAt: { type: String, default: null }
  },
  { timestamps: true }
);

export const UserModel = mongoose.models.User || mongoose.model('User', UserSchema);
export const BriefRecordModel =
  mongoose.models.BriefRecord || mongoose.model('BriefRecord', BriefRecordSchema);
