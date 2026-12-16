import Ajv from 'ajv';
import {
  REQUIREMENT_CATEGORIES,
  PRIORITY_LEVELS,
  PROJECT_DOMAINS,
  PROJECT_SHAPES,
  DELIVERY_MODELS
} from './reasonCodes.js';

const ajv = new Ajv({ allErrors: true, strict: false });

export const AnalysisInputSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['requestText'],
  properties: {
    requestText: {
      type: 'string',
      minLength: 1,
      maxLength: 25000
    },
    forceDegraded: {
      type: 'boolean'
    },
    idempotencyKey: {
      type: 'string',
      maxLength: 128
    }
  }
};

export const Call1ExtractionSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['isProjectRequest', 'context', 'candidates'],
  properties: {
    isProjectRequest: { type: 'boolean' },
    nonProjectReason: { type: 'string', maxLength: 300 },
    context: {
      type: 'object',
      additionalProperties: false,
      required: ['domains', 'projectShape', 'deliveryModel', 'confidence'],
      properties: {
        domains: {
          type: 'array',
          minItems: 1,
          maxItems: 3,
          items: { type: 'string', enum: PROJECT_DOMAINS }
        },
        projectShape: { type: 'string', enum: PROJECT_SHAPES },
        deliveryModel: { type: 'string', enum: DELIVERY_MODELS },
        confidence: { type: 'number', minimum: 0, maximum: 1 }
      }
    },
    candidates: {
      type: 'array',
      maxItems: 40,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'category', 'description', 'priority', 'evidence'],
        properties: {
          id: { type: 'string', minLength: 2, maxLength: 32 },
          category: { type: 'string', enum: REQUIREMENT_CATEGORIES },
          description: { type: 'string', minLength: 4, maxLength: 500 },
          priority: { type: 'string', enum: PRIORITY_LEVELS },
          evidence: {
            type: 'object',
            additionalProperties: false,
            required: ['quote', 'start', 'end'],
            properties: {
              quote: { type: 'string', minLength: 4, maxLength: 1000 },
              start: { type: 'integer', minimum: 0 },
              end: { type: 'integer', minimum: 1 }
            }
          }
        }
      }
    }
  }
};

export const Call2VerdictSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['verdicts'],
  properties: {
    verdicts: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['id', 'verdict', 'addedContent', 'reasoning'],
        properties: {
          id: { type: 'string', minLength: 2, maxLength: 32 },
          verdict: {
            type: 'string',
            enum: ['entails', 'partial', 'contradicts', 'unsupported']
          },
          addedContent: {
            type: 'array',
            items: { type: 'string', maxLength: 200 }
          },
          reasoning: { type: 'string', maxLength: 400 }
        }
      }
    }
  }
};

export const Call3GapContextSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['contextualisedQuestions', 'suggestions'],
  properties: {
    contextualisedQuestions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['fieldId', 'question'],
        properties: {
          fieldId: { type: 'string', minLength: 2, maxLength: 64 },
          question: { type: 'string', minLength: 8, maxLength: 400 }
        }
      }
    },
    suggestions: {
      type: 'array',
      maxItems: 3,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'question', 'whyItMatters'],
        properties: {
          title: { type: 'string', minLength: 3, maxLength: 120 },
          question: { type: 'string', minLength: 8, maxLength: 300 },
          whyItMatters: { type: 'string', minLength: 5, maxLength: 250 }
        }
      }
    }
  }
};

const LedgerEntrySchema = {
  type: 'object',
  additionalProperties: true,
  properties: {
    id: { type: 'string', maxLength: 80 },
    field: { type: 'string', maxLength: 300 },
    value: { type: 'string', maxLength: 1000 },
    reason: { type: 'string', maxLength: 600 },
    resolvedId: { type: 'string', maxLength: 120 },
    source: { type: 'string', maxLength: 40 },
    timestamp: { type: 'string', maxLength: 60 }
  }
};

export const AnalysisRecheckSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['replyText', 'result'],
  properties: {
    replyText: { type: 'string', minLength: 1, maxLength: 12000 },
    result: { type: 'object' },
    forceDegraded: { type: 'boolean' }
  }
};

export const BriefUpdateSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['result'],
  properties: {
    projectTitle: { type: 'string', minLength: 1, maxLength: 200 },
    projectType: {
      type: 'string',
      enum: ['website', 'mobile_app', 'ui_ux_design', 'api_backend', 'ai_ml', 'general']
    },
    projectStatus: { type: 'string', enum: ['draft', 'in_review', 'shared', 'archived'] },
    tags: {
      type: 'array',
      maxItems: 8,
      items: { type: 'string', minLength: 1, maxLength: 32 }
    },
    archived: { type: 'boolean' },
    versionLabel: { type: 'string', maxLength: 80 },
    rawPrompt: { type: 'string', maxLength: 25000 },
    result: { type: 'object' },
    userOverrides: {
      type: 'object',
      additionalProperties: false,
      properties: {
        projectTitle: { type: 'string', maxLength: 200 },
        targetDeadline: { type: 'string', maxLength: 160 },
        budget: { type: 'string', maxLength: 160 },
        definitionOfDone: { type: 'string', maxLength: 300 }
      }
    },
    assumptionLedger: { type: 'array', maxItems: 200, items: LedgerEntrySchema },
    // Frozen public client request copied into a developer brief. Extra fields
    // from the request board are accepted but discarded by the server.
    sourceClientRequest: {
      type: 'object',
      additionalProperties: true,
      properties: {
        id: { type: 'string', maxLength: 120 },
        projectTitle: { type: 'string', maxLength: 120 },
        clientName: { type: 'string', maxLength: 80 },
        projectType: { type: 'string', maxLength: 40 },
        timeline: { type: 'string', maxLength: 120 },
        budget: { type: 'string', maxLength: 120 },
        summary: { type: 'string', maxLength: 2000 }
      }
    },
    note: { type: 'string', maxLength: 300 },
    autosave: { type: 'boolean' }
  }
};

export const BriefMetaUpdateSchema = {
  type: 'object',
  additionalProperties: false,
  minProperties: 1,
  properties: {
    projectTitle: { type: 'string', minLength: 1, maxLength: 200 },
    projectType: {
      type: 'string',
      enum: ['website', 'mobile_app', 'ui_ux_design', 'api_backend', 'ai_ml', 'general']
    },
    projectStatus: { type: 'string', enum: ['draft', 'in_review', 'shared', 'archived'] },
    tags: {
      type: 'array',
      maxItems: 8,
      items: { type: 'string', minLength: 1, maxLength: 32 }
    },
    archived: { type: 'boolean' },
    targetDeadline: { type: 'string', maxLength: 160 },
    budget: { type: 'string', maxLength: 160 },
    definitionOfDone: { type: 'string', maxLength: 300 },
    workspaceSettings: {
      type: 'object',
      additionalProperties: false,
      properties: {
        allowDeveloperSuggestions: { type: 'boolean' },
        allowVoiceFeedback: { type: 'boolean' },
        defaultView: { type: 'string', enum: ['workspace', 'developer'] }
      }
    }
  }
};

export const DeveloperFeedbackCreateSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['comment'],
  properties: {
    targetSection: { type: 'string', maxLength: 80 },
    targetItemId: { type: 'string', maxLength: 120 },
    comment: { type: 'string', minLength: 1, maxLength: 2000 },
    source: { type: 'string', enum: ['text', 'voice'] },
    kind: { type: 'string', enum: ['note', 'question', 'change_request'] }
  }
};

export const DeveloperFeedbackReplySchema = {
  type: 'object',
  additionalProperties: false,
  required: ['comment'],
  properties: {
    comment: { type: 'string', minLength: 1, maxLength: 2000 },
    source: { type: 'string', enum: ['text', 'voice'] }
  }
};

export const DeveloperFeedbackStatusSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['status'],
  properties: {
    status: { type: 'string', enum: ['open', 'acknowledged', 'resolved'] }
  }
};

export const AccessGrantSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['email'],
  properties: {
    email: { type: 'string', minLength: 3, maxLength: 160 }
  }
};

export const ClientResponsesSubmitSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['answers'],
  properties: {
    respondentName: { type: 'string', maxLength: 80 },
    answers: {
      type: 'array',
      minItems: 1,
      maxItems: 12,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['questionId', 'answerText'],
        properties: {
          questionId: { type: 'string', minLength: 1, maxLength: 120 },
          questionText: { type: 'string', maxLength: 400 },
          answerText: {
            type: 'string',
            minLength: 1,
            maxLength: 2000,
            pattern: '^(?=.*\\S)[^\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F]*$'
          }
        }
      }
    }
  }
};

export const ClientResponseStatusSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['status'],
  properties: {
    status: { type: 'string', enum: ['pending', 'applied', 'dismissed'] }
  }
};

export const ClientRequestCreateSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['projectTitle', 'summary'],
  properties: {
    projectTitle: {
      type: 'string',
      minLength: 3,
      maxLength: 120,
      pattern: '^(?=.*\\S)[^\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F]*$'
    },
    summary: {
      type: 'string',
      minLength: 10,
      maxLength: 2000,
      pattern: '^(?=.*\\S)[^\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F]*$'
    },
    projectType: {
      type: 'string',
      enum: ['website', 'mobile_app', 'ui_ux_design', 'api_backend', 'ai_ml', 'general']
    },
    budget: { type: 'string', maxLength: 120 },
    timeline: { type: 'string', maxLength: 120 }
  }
};

export const VersionCreateSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    label: { type: 'string', maxLength: 80 },
    note: { type: 'string', maxLength: 300 }
  }
};

export const VersionUpdateSchema = {
  type: 'object',
  additionalProperties: false,
  minProperties: 1,
  properties: {
    label: { type: 'string', maxLength: 80 },
    note: { type: 'string', maxLength: 300 },
    pinned: { type: 'boolean' }
  }
};

export const VersionRestoreSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    label: { type: 'string', maxLength: 80 },
    note: { type: 'string', maxLength: 300 }
  }
};

export const ShareToggleSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['enabled'],
  properties: {
    enabled: { type: 'boolean' }
  }
};

export const VoiceTranscribeSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['audio', 'mimeType'],
  properties: {
    audio: { type: 'string', minLength: 16, maxLength: 7000000 },
    mimeType: { type: 'string', minLength: 3, maxLength: 120 },
    language: { type: 'string', maxLength: 20 }
  }
};

export const validateAnalysisInput = ajv.compile(AnalysisInputSchema);
export const validateAnalysisRecheck = ajv.compile(AnalysisRecheckSchema);
export const validateBriefUpdate = ajv.compile(BriefUpdateSchema);
export const validateBriefMetaUpdate = ajv.compile(BriefMetaUpdateSchema);
export const validateDeveloperFeedbackCreate = ajv.compile(DeveloperFeedbackCreateSchema);
export const validateDeveloperFeedbackReply = ajv.compile(DeveloperFeedbackReplySchema);
export const validateDeveloperFeedbackStatus = ajv.compile(DeveloperFeedbackStatusSchema);
export const validateAccessGrant = ajv.compile(AccessGrantSchema);
export const validateClientResponsesSubmit = ajv.compile(ClientResponsesSubmitSchema);
export const validateClientResponseStatus = ajv.compile(ClientResponseStatusSchema);
export const validateClientRequestCreate = ajv.compile(ClientRequestCreateSchema);
export const validateVersionCreate = ajv.compile(VersionCreateSchema);
export const validateVersionUpdate = ajv.compile(VersionUpdateSchema);
export const validateVersionRestore = ajv.compile(VersionRestoreSchema);
export const validateShareToggle = ajv.compile(ShareToggleSchema);
export const validateVoiceTranscribe = ajv.compile(VoiceTranscribeSchema);
export const validateCall1Extraction = ajv.compile(Call1ExtractionSchema);
export const validateCall2Verdict = ajv.compile(Call2VerdictSchema);
export const validateCall3GapContext = ajv.compile(Call3GapContextSchema);

export function formatAjvErrors(errors = []) {
  return (errors || []).map((e) => `${e.instancePath || '/'} ${e.message}`).join('; ');
}
