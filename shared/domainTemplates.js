/**
 * Versioned Domain Checklists for CAMRD (IMP-2) and ICQP (IMP-3).
 * Version: 1.0.0
 * Tiers:
 *   - essential: blocks a credible estimate or definition of done -> enters Missing section
 *   - recommended: quality and risk -> collapsed under "Other considerations"
 *   - optional: nice to have -> never shown
 *
 * 7 ICQP Factors (each 0-3):
 *   scope, deliveryDependency, acceptance, reworkRisk, budget, deadline, implementationUncertainty
 */

export const TAXONOMY_VERSION = '1.0.0';

export const ICQP_FACTOR_WEIGHTS = Object.freeze({
  scope: 1.4,
  deliveryDependency: 1.3,
  acceptance: 1.2,
  reworkRisk: 1.3,
  budget: 1.1,
  deadline: 1.2,
  implementationUncertainty: 1.0
});

export const ICQP_FACTOR_LABELS = Object.freeze({
  scope: 'Scope boundary',
  deliveryDependency: 'Delivery dependency',
  acceptance: 'Acceptance criteria',
  reworkRisk: 'Rework risk',
  budget: 'Budget alignment',
  deadline: 'Timeline & deadline',
  implementationUncertainty: 'Technical uncertainty'
});

export const DOMAIN_TEMPLATES = {
  general: [
    {
      fieldId: 'gen_deadline',
      label: 'Target deadline or launch date',
      tier: 'essential',
      dependsOn: null,
      questionTemplate: 'What exact target date or week do you need this delivered by?',
      delegationQuestionTemplate: 'Since timeline is flexible, what target week would you like us to plan around?',
      whyItMatters: 'Without a concrete date, capacity planning and milestone scheduling cannot be confirmed.',
      presencePatterns: [
        /\b\d{1,2}\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i,
        /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}\b/i,
        /\b\d+\s+(days?|weeks?|months?)\b/i,
        /\bdeadline\b/i,
        /\bby\s+(monday|tuesday|wednesday|thursday|friday|next\s+week|end\s+of)\b/i,
        /\bq[1-4]\s*20\d{2}\b/i
      ],
      exclusionPatterns: [/\bno\s+(fixed\s+)?deadline\b/i, /\bno\s+rush\b/i],
      delegationPatterns: [/\bwhenever\s+you\s+can\b/i, /\byou\s+tell\s+us\s+the\s+timeline\b/i],
      factorScores: { scope: 1, deliveryDependency: 3, acceptance: 1, reworkRisk: 2, budget: 1, deadline: 3, implementationUncertainty: 1 }
    },
    {
      fieldId: 'gen_budget',
      label: 'Budget range or ceiling',
      tier: 'essential',
      dependsOn: null,
      questionTemplate: 'Do you have a target budget range or ceiling for this project, and in which currency?',
      delegationQuestionTemplate: 'Would you prefer a phased estimate (MVP first) or a single fixed-scope quote?',
      whyItMatters:
        'Budget determines whether to propose a lean MVP or full-featured build. Agree a range, currency and ceiling up front.',
      presencePatterns: [
        /[\$₹€£]\s*\d+/i,
        /\b\d+\s*(usd|inr|eur|gbp|dollars?|rupees?|k)\b/i,
        /\bbudget\s+(is|of|around|under|up\s+to)\s+\d+/i
      ],
      exclusionPatterns: [/\bpro\s+bono\b/i, /\bno\s+budget\s+limit\b/i],
      delegationPatterns: [/\bsend\s+(me\s+)?a\s+quote\b/i, /\bquote\s+me\b/i, /\bhow\s+much\s+will\s+it\s+cost\b/i],
      factorScores: { scope: 2, deliveryDependency: 1, acceptance: 1, reworkRisk: 2, budget: 3, deadline: 1, implementationUncertainty: 1 }
    },
    {
      fieldId: 'gen_definition_of_done',
      label: 'Definition of done & acceptance criteria',
      tier: 'essential',
      dependsOn: null,
      questionTemplate: 'What concrete deliverables or sign-off criteria will mark this project as complete?',
      delegationQuestionTemplate: null,
      whyItMatters: 'Prevents end-of-project disputes over what "finished" means.',
      presencePatterns: [
        /\bdefinition\s+of\s+done\b/i,
        /\bacceptance\s+criteria\b/i,
        /\bsign[- ]?off\b/i,
        /\bdelivered\s+(as|via|to)\b/i,
        /\bhandover\b/i
      ],
      exclusionPatterns: [],
      delegationPatterns: [],
      factorScores: { scope: 3, deliveryDependency: 2, acceptance: 3, reworkRisk: 3, budget: 1, deadline: 1, implementationUncertainty: 2 }
    },
    {
      fieldId: 'gen_stakeholder_approver',
      label: 'Primary decision-maker / approver',
      tier: 'recommended',
      dependsOn: null,
      questionTemplate: 'Who has final sign-off authority on deliverables and feedback?',
      delegationQuestionTemplate: null,
      whyItMatters: 'Avoids late-stage reversals from uninvolved stakeholders.',
      presencePatterns: [/\bapprover\b/i, /\bdecision\s+maker\b/i, /\bsign\s+off\b/i, /\breports?\s+to\b/i],
      exclusionPatterns: [],
      delegationPatterns: [],
      factorScores: { scope: 1, deliveryDependency: 2, acceptance: 2, reworkRisk: 2, budget: 0, deadline: 1, implementationUncertainty: 1 }
    }
  ],

  web: [
    {
      fieldId: 'web_pages_list',
      label: 'Exact list of pages or views',
      tier: 'essential',
      dependsOn: null,
      questionTemplate: 'Which specific pages or views does the website need (e.g., Home, About, Pricing, Contact)?',
      delegationQuestionTemplate: 'Since you left the page structure open, are you comfortable starting with a 4-page core set (Home, Services, About, Contact)?',
      whyItMatters: 'Page count and structure directly drive design, content, and build effort.',
      presencePatterns: [
        /\b\d+\s+pages?\b/i,
        /\b(home|about|contact|pricing|faq|landing|dashboard|checkout|cart|blog|portfolio)\s+page/i,
        /\bpages?\s*(:|are|include)\b/i,
        /\bsingle[- ]page\b/i,
        /\bone[- ]page\b/i
      ],
      exclusionPatterns: [],
      delegationPatterns: [/\byou\s+(choose|pick|decide)\s+(the\s+)?pages\b/i, /\bstandard\s+pages\b/i],
      factorScores: { scope: 3, deliveryDependency: 2, acceptance: 2, reworkRisk: 3, budget: 2, deadline: 2, implementationUncertainty: 1 }
    },
    {
      fieldId: 'web_content_ownership',
      label: 'Content & media ownership (copy, images, logo)',
      tier: 'essential',
      dependsOn: 'web_pages_list',
      questionTemplate: 'Who will supply the final written copy, images, and brand assets — and when will they be ready?',
      delegationQuestionTemplate: null,
      whyItMatters: 'Waiting on client copy or imagery is a primary cause of missed website deadlines.',
      presencePatterns: [
        /\b(we|client|i|our\s+team|designer)\s+(will\s+)?(provide|supply|send|write|have)\s+(the\s+)?(copy|text|content|images|photos|logo|assets)\b/i,
        /\bcopywriting\b/i,
        /\bplaceholder\s+(text|content)\b/i,
        /\bcontent\s+is\s+(ready|provided)\b/i
      ],
      exclusionPatterns: [/\bno\s+custom\s+images\b/i, /\buse\s+stock\b/i],
      delegationPatterns: [/\bcan\s+you\s+write\s+(the\s+)?(copy|text|content)\b/i],
      factorScores: { scope: 2, deliveryDependency: 3, acceptance: 2, reworkRisk: 3, budget: 2, deadline: 3, implementationUncertainty: 1 }
    },
    {
      fieldId: 'web_core_features',
      label: 'Interactive features & integrations (forms, booking, payments, CMS)',
      tier: 'essential',
      dependsOn: null,
      questionTemplate: 'Besides static pages, what interactive features are required (e.g., contact form, CMS, online payments, booking, user login)?',
      delegationQuestionTemplate: null,
      whyItMatters: 'Adding payments, CMS, or authentication changes architecture and estimate significantly.',
      presencePatterns: [
        /\b(contact\s+form|cms|wordpress|shopify|stripe|payment|checkout|cart|booking|auth|login|search|filter|blog)\b/i,
        /\bstatic\s+(site|website|only)\b/i
      ],
      exclusionPatterns: [/\bno\s+(blog|cms|payments?|login|ecommerce|e-commerce)\b/i],
      delegationPatterns: [],
      factorScores: { scope: 3, deliveryDependency: 2, acceptance: 2, reworkRisk: 3, budget: 3, deadline: 2, implementationUncertainty: 2 }
    },
    {
      fieldId: 'web_hosting_domain',
      label: 'Hosting, domain & deployment responsibility',
      tier: 'recommended',
      dependsOn: null,
      questionTemplate: 'Do you already have a domain and hosting provider, or should deployment setup be included?',
      delegationQuestionTemplate: null,
      whyItMatters: 'Clarifies whether DNS, SSL, and hosting accounts are part of the deliverable.',
      presencePatterns: [/\b(domain|hosting|vercel|netlify|render|aws|dns|cpanel|deploy)\b/i],
      exclusionPatterns: [/\bwe\s+will\s+host\b/i, /\bself[- ]hosted\b/i],
      delegationPatterns: [],
      factorScores: { scope: 1, deliveryDependency: 2, acceptance: 1, reworkRisk: 1, budget: 1, deadline: 1, implementationUncertainty: 1 }
    },
    {
      fieldId: 'web_seo_analytics',
      label: 'SEO & analytics setup',
      tier: 'optional',
      dependsOn: null,
      questionTemplate: 'Do you need basic SEO metadata and analytics tracking configured?',
      delegationQuestionTemplate: null,
      whyItMatters: 'Nice-to-have post-launch visibility item.',
      presencePatterns: [/\b(seo|analytics|google\s+analytics|meta\s+tags)\b/i],
      exclusionPatterns: [],
      delegationPatterns: [],
      factorScores: { scope: 1, deliveryDependency: 0, acceptance: 1, reworkRisk: 0, budget: 0, deadline: 0, implementationUncertainty: 0 }
    }
  ],

  mobile: [
    {
      fieldId: 'mob_platforms',
      label: 'Target platforms (iOS, Android, or both)',
      tier: 'essential',
      dependsOn: null,
      questionTemplate: 'Should the app target iOS, Android, or both — and does it need tablet support?',
      delegationQuestionTemplate: null,
      whyItMatters: 'Platform choice dictates framework, testing matrix, and store submission effort.',
      presencePatterns: [/\b(ios|android|cross[- ]platform|react\s+native|flutter|iphone|ipad)\b/i],
      exclusionPatterns: [/\b(ios\s+only|android\s+only|no\s+tablet)\b/i],
      delegationPatterns: [],
      factorScores: { scope: 3, deliveryDependency: 2, acceptance: 2, reworkRisk: 3, budget: 3, deadline: 2, implementationUncertainty: 2 }
    },
    {
      fieldId: 'mob_auth_offline',
      label: 'User accounts & offline behaviour',
      tier: 'essential',
      dependsOn: 'mob_platforms',
      questionTemplate: 'Do users need to sign in, and must the app work offline or sync data locally?',
      delegationQuestionTemplate: null,
      whyItMatters: 'Offline sync and authentication add substantial state-management complexity.',
      presencePatterns: [/\b(login|auth|sign\s+in|account|offline|sync|local\s+storage)\b/i],
      exclusionPatterns: [/\bno\s+login\b/i, /\bonline\s+only\b/i],
      delegationPatterns: [],
      factorScores: { scope: 3, deliveryDependency: 2, acceptance: 2, reworkRisk: 2, budget: 2, deadline: 2, implementationUncertainty: 3 }
    },
    {
      fieldId: 'mob_store_submission',
      label: 'App Store / Play Store submission ownership',
      tier: 'recommended',
      dependsOn: 'mob_platforms',
      questionTemplate: 'Will you publish under your own Apple/Google developer accounts, or do you need submission support?',
      delegationQuestionTemplate: null,
      whyItMatters: 'Store review timelines and developer account setup can delay launch by 1–2 weeks.',
      presencePatterns: [/\b(app\s+store|play\s+store|testflight|apk|ipa|publish|store\s+account)\b/i],
      exclusionPatterns: [/\binternal\s+only\b/i],
      delegationPatterns: [],
      factorScores: { scope: 1, deliveryDependency: 3, acceptance: 2, reworkRisk: 1, budget: 1, deadline: 2, implementationUncertainty: 1 }
    }
  ],

  software_api: [
    {
      fieldId: 'api_contracts_integrations',
      label: 'External APIs, data sources & schemas',
      tier: 'essential',
      dependsOn: null,
      questionTemplate: 'Which third-party APIs, databases, or data formats must this system integrate with, and is documentation available?',
      delegationQuestionTemplate: null,
      whyItMatters: 'Undocumented external APIs or data migrations are major sources of technical risk.',
      presencePatterns: [/\b(rest|graphql|webhook|postgres|mysql|mongodb|csv|json|oauth|stripe|twilio|api\s+docs)\b/i],
      exclusionPatterns: [/\bno\s+external\s+integrations\b/i, /\bstandalone\b/i],
      delegationPatterns: [],
      factorScores: { scope: 3, deliveryDependency: 3, acceptance: 2, reworkRisk: 3, budget: 2, deadline: 2, implementationUncertainty: 3 }
    },
    {
      fieldId: 'api_auth_roles',
      label: 'Authentication, roles & access control',
      tier: 'essential',
      dependsOn: null,
      questionTemplate: 'Who are the user roles (e.g., admin, member, public), and what authentication method is required?',
      delegationQuestionTemplate: null,
      whyItMatters: 'Role-based access control affects every endpoint and data model.',
      presencePatterns: [/\b(jwt|oauth|rbac|role|roles|admin|permission|api\s+key|auth|public\s+endpoint)\b/i],
      exclusionPatterns: [/\bno\s+auth\b/i, /\bno\s+login\b/i, /\bpublic\s+only\b/i],
      delegationPatterns: [],
      factorScores: { scope: 3, deliveryDependency: 2, acceptance: 2, reworkRisk: 3, budget: 2, deadline: 1, implementationUncertainty: 2 }
    },
    {
      fieldId: 'api_deployment_env',
      label: 'Target hosting & runtime environment',
      tier: 'recommended',
      dependsOn: null,
      questionTemplate: 'Where will this service be deployed (cloud provider, Docker, on-prem) and who manages production secrets?',
      delegationQuestionTemplate: null,
      whyItMatters: 'Environment constraints affect packaging, CI/CD, and security configuration.',
      presencePatterns: [/\b(docker|kubernetes|aws|gcp|azure|render|railway|heroku|vps|linux)\b/i],
      exclusionPatterns: [],
      delegationPatterns: [],
      factorScores: { scope: 1, deliveryDependency: 2, acceptance: 1, reworkRisk: 2, budget: 1, deadline: 1, implementationUncertainty: 2 }
    }
  ],

  design: [
    {
      fieldId: 'des_deliverable_format',
      label: 'Design deliverable format & handoff',
      tier: 'essential',
      dependsOn: null,
      questionTemplate: 'What final design format do you expect (e.g., Figma components, clickable prototype, exported SVGs, or coded HTML/CSS)?',
      delegationQuestionTemplate: null,
      whyItMatters: 'Prevents confusion between static mockups, interactive prototypes, and production code.',
      presencePatterns: [/\b(figma|sketch|adobe\s+xd|prototype|wireframe|svg|html|css|design\s+system)\b/i],
      exclusionPatterns: [/\bno\s+code\b/i, /\bdesign\s+only\b/i],
      delegationPatterns: [],
      factorScores: { scope: 3, deliveryDependency: 2, acceptance: 3, reworkRisk: 3, budget: 2, deadline: 1, implementationUncertainty: 1 }
    },
    {
      fieldId: 'des_brand_guidelines',
      label: 'Existing brand guidelines & visual references',
      tier: 'essential',
      dependsOn: null,
      questionTemplate: 'Do you have existing brand colours, fonts, and logos, or should visual direction be created from scratch?',
      delegationQuestionTemplate: null,
      whyItMatters: 'Creating brand identity from scratch is a separate workstream from UI design.',
      presencePatterns: [/\b(brand\s+guidelines|logo|font|typography|color\s+palette|colour\s+palette|style\s+guide)\b/i],
      exclusionPatterns: [/\bno\s+branding\b/i],
      delegationPatterns: [],
      factorScores: { scope: 2, deliveryDependency: 3, acceptance: 2, reworkRisk: 2, budget: 2, deadline: 2, implementationUncertainty: 1 }
    },
    {
      fieldId: 'des_revision_rounds',
      label: 'Included revision rounds',
      tier: 'recommended',
      dependsOn: null,
      questionTemplate: 'How many rounds of design revisions should be included in the initial scope?',
      delegationQuestionTemplate: null,
      whyItMatters: 'Caps open-ended iteration loops.',
      presencePatterns: [/\b\d+\s+revisions?\b/i, /\brevision\s+rounds?\b/i],
      exclusionPatterns: [],
      delegationPatterns: [],
      factorScores: { scope: 2, deliveryDependency: 1, acceptance: 2, reworkRisk: 3, budget: 2, deadline: 1, implementationUncertainty: 0 }
    }
  ],

  ai_ml: [
    {
      fieldId: 'ai_data_source_privacy',
      label: 'Data sources, privacy & retention rules',
      tier: 'essential',
      dependsOn: null,
      questionTemplate: 'What data will the AI process, and are there privacy, PII, or zero-retention constraints on external model providers?',
      delegationQuestionTemplate: null,
      whyItMatters: 'Determines whether hosted APIs are allowed or local/private models are required.',
      presencePatterns: [/\b(pii|gdpr|hipaa|privacy|retention|dataset|training\s+data|local\s+model|openai|gemini|anthropic)\b/i],
      exclusionPatterns: [/\bno\s+sensitive\s+data\b/i, /\bno\s+retention\b/i],
      delegationPatterns: [],
      factorScores: { scope: 2, deliveryDependency: 3, acceptance: 2, reworkRisk: 3, budget: 2, deadline: 2, implementationUncertainty: 3 }
    },
    {
      fieldId: 'ai_eval_accuracy',
      label: 'Accuracy benchmark & human-in-the-loop fallback',
      tier: 'essential',
      dependsOn: 'ai_data_source_privacy',
      questionTemplate: 'How will output quality be evaluated, and what happens when the model is uncertain or wrong?',
      delegationQuestionTemplate: null,
      whyItMatters: 'Defines acceptable error rates and prevents silent hallucination failures.',
      presencePatterns: [/\b(accuracy|eval|evaluation|benchmark|human\s+in\s+the\s+loop|fallback|hallucination|confidence)\b/i],
      exclusionPatterns: [],
      delegationPatterns: [],
      factorScores: { scope: 3, deliveryDependency: 2, acceptance: 3, reworkRisk: 3, budget: 1, deadline: 1, implementationUncertainty: 3 }
    },
    {
      fieldId: 'ai_cost_latency',
      label: 'Latency & per-request cost ceiling',
      tier: 'recommended',
      dependsOn: null,
      questionTemplate: 'Are there target response-time limits or monthly API cost caps?',
      delegationQuestionTemplate: null,
      whyItMatters: 'Guides model size selection and caching strategy.',
      presencePatterns: [/\b(latency|response\s+time|seconds|ms|token\s+cost|api\s+cost)\b/i],
      exclusionPatterns: [],
      delegationPatterns: [],
      factorScores: { scope: 1, deliveryDependency: 1, acceptance: 2, reworkRisk: 1, budget: 3, deadline: 1, implementationUncertainty: 2 }
    }
  ]
};
