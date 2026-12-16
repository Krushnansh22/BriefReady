import mongoose from 'mongoose';

const UserSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 160 },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['client', 'developer', 'user', 'admin'], default: 'developer' }
  },
  { timestamps: true }
);

const SharedAccessSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, lowercase: true, trim: true },
    role: { type: String, enum: ['client', 'developer', 'user', 'admin'], required: true },
    grantedAt: { type: String, required: true },
    grantedVia: { type: String, enum: ['share_link', 'direct'], default: 'share_link' }
  },
  { _id: false }
);

const FeedbackReplySchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    authorId: { type: String, required: true },
    authorName: { type: String, required: true },
    authorRole: { type: String, default: 'developer' },
    comment: { type: String, required: true },
    source: { type: String, enum: ['text', 'voice'], default: 'text' },
    createdAt: { type: String, required: true }
  },
  { _id: false }
);

const DeveloperFeedbackSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    authorId: { type: String, required: true },
    authorName: { type: String, required: true },
    authorRole: { type: String, default: 'developer' },
    targetSection: { type: String, default: 'general' },
    targetItemId: { type: String, default: '' },
    comment: { type: String, required: true },
    source: { type: String, enum: ['text', 'voice'], default: 'text' },
    kind: { type: String, enum: ['note', 'question', 'change_request'], default: 'note' },
    status: { type: String, enum: ['open', 'acknowledged', 'resolved'], default: 'open' },
    replies: { type: [FeedbackReplySchema], default: [] },
    createdAt: { type: String, required: true }
  },
  { _id: false }
);

const ClientResponseSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    questionId: { type: String, required: true },
    questionText: { type: String, default: '' },
    answerText: { type: String, required: true },
    respondentName: { type: String, default: 'Client' },
    respondentUserId: { type: String, default: null },
    status: {
      type: String,
      enum: ['pending', 'applied', 'dismissed'],
      default: 'pending'
    },
    createdAt: { type: String, required: true },
    resolvedAt: { type: String, default: null }
  },
  { _id: false }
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
    // Owner role is separate from the account role of whoever is viewing the
    // project. A client can own a project and invite developers to it.
    ownerRole: {
      type: String,
      enum: ['client', 'developer', 'user', 'admin'],
      default: 'developer'
    },
    projectTitle: { type: String, required: true, trim: true, maxlength: 200 },
    publicId: { type: String, index: { unique: true, sparse: true }, trim: true, maxlength: 24 },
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
    // Frozen source request when a developer starts from a public client
    // request. Its title, type, timeline, budget and text cannot be edited.
    sourceClientRequest: { type: mongoose.Schema.Types.Mixed, default: null },
    currentVersion: { type: Number, default: 1 },
    versions: { type: [mongoose.Schema.Types.Mixed], default: [] },
    // Public, revocable client-facing share token (unique only when present).
    // No default: sparse unique indexes treat explicit nulls as duplicate keys.
    shareToken: { type: String, index: { unique: true, sparse: true } },
    shareEnabled: { type: Boolean, default: false },
    shareUpdatedAt: { type: String, default: null },
    sharedWith: { type: [SharedAccessSchema], default: [] },
    workspaceSettings: { type: mongoose.Schema.Types.Mixed, default: {} },
    clientReview: { type: [mongoose.Schema.Types.Mixed], default: [] },
    clientResponses: { type: [ClientResponseSchema], default: [] },
    developerFeedback: { type: [DeveloperFeedbackSchema], default: [] }
  },
  { timestamps: true }
);

/**
 * A lightweight project request posted by a client. Clients cannot create full
 * analysed briefs; instead they describe what they want built so developers can
 * browse the public request board.
 */
const ClientRequestSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    clientName: { type: String, required: true, trim: true, maxlength: 80 },
    clientEmail: { type: String, required: true, lowercase: true, trim: true, maxlength: 160 },
    projectTitle: { type: String, required: true, trim: true, maxlength: 120 },
    summary: { type: String, required: true, trim: true, maxlength: 2000 },
    projectType: {
      type: String,
      enum: ['website', 'mobile_app', 'ui_ux_design', 'api_backend', 'ai_ml', 'general'],
      default: 'general',
      index: true
    },
    budget: { type: String, default: '', maxlength: 120 },
    timeline: { type: String, default: '', maxlength: 120 },
    status: {
      type: String,
      enum: ['open', 'in_progress', 'closed'],
      default: 'open',
      index: true
    },
    developers: {
      type: [
        {
          _id: false,
          userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
          name: { type: String, default: 'Developer', maxlength: 80 },
          startedAt: { type: Date, default: Date.now }
        }
      ],
      default: []
    }
  },
  { timestamps: true }
);

export const UserModel = mongoose.models.User || mongoose.model('User', UserSchema);
export const BriefRecordModel =
  mongoose.models.BriefRecord || mongoose.model('BriefRecord', BriefRecordSchema);
export const ClientRequestModel =
  mongoose.models.ClientRequest || mongoose.model('ClientRequest', ClientRequestSchema);
