# Architecture

This document explains how BriefReady is put together, why the pieces are ordered the way they are, and where to change things safely.

For setup instructions, see the [README](../README.md). For endpoint-level details, see [API.md](API.md).

---

## 1. Design in one paragraph

BriefReady is a **single Node.js service**. Express exposes a small JSON API and, in production, serves the built React app from `client/dist`. The analysis pipeline is a deterministic core wrapped around a small number of constrained model calls. Models may only *propose* requirements and verdicts; deterministic code decides what becomes `Confirmed`. Shared JSON Schemas and enums live in `shared/` so the API boundary, the AI boundary, and the tests agree on the same contracts. JWT authentication and MongoDB-backed saved briefs sit around the pipeline; an in-memory store keeps development and tests runnable without a database.

### 1.1 Overall system architecture

```mermaid
flowchart TB
  subgraph Browser["Browser - React 19 + Vite"]
    UI["Public pages, workspace, client dashboard, review views"]
    Session["JWT session, role-aware navigation, local drafts"]
    Export["In-browser PDF, DOCX, and Markdown export"]
  end

  subgraph Platform["Deployment"]
    Vercel["Vercel - builds client/dist, hosts Express function, SPA fallback"]
  end

  subgraph Server["Express Service - server/index.js"]
    Routes["REST + NDJSON API"]
    Guard["inputGuard - validation, rate limit, request freeze"]
    Auth["auth.js - JWT, role and ownership checks"]
    Pipeline["pipeline.js - analysis orchestration"]
    Recheck["recheckEngine.js - incremental follow-up"]
    Modules["EGRV, CAMRD, conflictDetector, ICQP, briefCompiler, rules fallback"]
    Collab["clientReview.js - client answers, feedback threads, access"]
  end

  subgraph Data["Persistence - server/db.js"]
    Store["Storage layer"]
    Mongo[("MongoDB Atlas - users, projects, versions, requests")]
    Memory["In-memory fallback - development and tests"]
  end

  subgraph Providers["External AI Providers"]
    AI["Gemini, Groq, OpenAI - structured JSON at temperature 0"]
  end

  Shared["shared/ - schemas, enums, state, diffs, templates, lexicons"]

  Session --> UI
  Export --> UI
  UI --> Routes
  Routes --> Guard
  Guard --> Auth
  Routes --> Pipeline
  Routes --> Recheck
  Routes --> Collab
  Pipeline --> Modules
  Recheck --> Modules
  Pipeline --> AI
  Recheck --> AI
  Auth --> Store
  Collab --> Store
  Routes --> Store
  Store --> Mongo
  Store --> Memory
  Shared -.->|contracts and rules| UI
  Shared -.->|validation and logic| Pipeline
  Shared -.->|lexicons and templates| Modules
  Vercel -.->|serves SPA| UI
  Vercel -.->|hosts API| Routes
```

The browser is untrusted and holds no server secret. Express is the trusted boundary: it validates input, enforces accounts and ownership, runs the deterministic core, and calls providers. Models may propose only; deterministic rules in `shared/` and `server/verification/` decide every status. MongoDB stores accounts, saved projects, versions and client requests; the in-memory store keeps development and tests runnable without a database.

### 1.2 Project creation, API call workflow, and transitions

```mermaid
flowchart TB
  subgraph Dev["Developer (user) - Create and Manage Project"]
    D0["1. Sign in or register - POST /api/auth/login or /register"]
    D1["2. Paste request or claim card - POST /api/client-requests/:id/start"]
    D2["3. Run analysis stream - POST /api/analyze"]
    D3["4. Review 4 states and resolve decisions - PUT /api/briefs/:id"]
    D4["5. Save project and version - POST /api/briefs and .../versions"]
    D5["6. Update metadata or restore - PATCH .../meta and POST .../restore"]
    D6["7. Share link or invite client - POST .../share and .../access"]
    D7["8. Apply or dismiss answers - PATCH .../responses/:rid"]
    D8["9. Follow-up re-check - POST /api/analyze/recheck"]
    D9["10. Revoke link or access - POST .../share and DELETE .../access/:uid"]

    D0 --> D1
    D1 --> D2
    D2 --> D3
    D3 --> D4
    D4 --> D5
    D4 --> D6
    D6 --> D7
    D7 -->|apply or dismiss| D3
    D3 --> D8
    D6 --> D9
  end

  subgraph SharedState["Shared Workflow States and Transitions"]
    R1["Client Request Board: open -> in_progress"]
    R2["Client Submissions: pending -> applied or dismissed"]
  end

  subgraph Cli["Client - Create and Manage Project"]
    C0["1. Sign in or register - POST /api/auth/login or /register"]
    C1["2. Post public request - POST /api/client-requests"]
    C2["3. Create client-owned project - POST /api/briefs"]
    C3["4. Manage metadata, share, access - PATCH .../meta, POST .../share"]
    C4["5. Open review or share link - GET .../client-review or /api/share/:token"]
    C5["6. Answer open questions - POST /api/share/:token/responses"]
    C6["7. Approve named version - POST .../client-review"]
    C7["8. Request change or reply - POST .../feedback and .../replies"]
    C8["9. Manage own request - DELETE /api/client-requests/:id"]
    C9["10. Read-only dev/client view - scope edits blocked with 403"]

    C0 --> C1
    C0 --> C2
    C2 --> C3
    C3 --> C4
    C4 --> C5
    C4 --> C6
    C4 --> C7
    C1 --> C8
    C4 --> C9
  end

  C1 -.->|sanitized public card| R1
  R1 -.->|developer claims card| D1
  D6 -.->|share link or access grant| C4
  C5 -.->|submits answer| R2
  C6 -.->|submits approval| R2
  C7 -.->|submits feedback| R2
  R2 -.->|owner reviews| D7
```

Transitions are enforced server-side: only a developer account runs analysis or edits brief scope; a client answer stays `pending` until the project owner applies or dismisses it; a saved version can be named, pinned and restored but is never rewritten in place; and revoking a share token makes the link return `404`. A client who owns a project can manage its metadata, sharing and access, but still cannot edit confirmed scope.


---

## 2. Module map

| File | Responsibility | Key exports |
| :--- | :--- | :--- |
| `server/index.js` | Express app factory, security headers, routes, SPA fallback, error handler. | `createApp`, `EXAMPLE_REQUEST` |
| `server.js` | Vercel entry point: connects the database and default-exports the Express app. | default Express app |
| `server/inputGuard.js` | Validates the request body, enforces limits, applies the in-memory rate limiter, freezes the original text, creates a hash and analysis ID. | `guardAndFreezeInput`, `checkRateLimit`, `resetRateLimits` |
| `server/pipeline.js` | Orchestrates extraction, verification, classification, gap detection, prioritisation, and compilation. | `runAnalysisPipeline` |
| `server/recheckEngine.js` | Verifies only a new client follow-up reply and merges verified items into an existing analysis. | `runFollowUpRecheck` |
| `server/aiProvider.js` | Provider registry, Gemini/Groq/OpenAI adapters, model listing, schema repair loop, retries, model fallback, degraded detection. | `hasAnyProviderConfigured`, `listProviderModels`, `testProviderConnection`, `runCall1Extraction`, `runCall2AdversarialVerdict`, `runCall3GapContextualisation` |
| `server/rulesFallbackExtractor.js` | Sentence-based extractor used when no provider is available or all calls fail. | `extractCandidatesRulesOnly`, `detectProjectContextRules` |
| `server/verification/egrv.js` | L0 span resolution, L1 polarity/condition checks, L3 grounding, ambiguity detection, and the final rule table. | `resolveSpanL0`, `checkPolarityL1`, `checkGroundingL3`, `detectAmbiguity`, `classifyCandidate` |
| `server/conflictDetector.js` | Finds typed quantity conflicts within a category and demotes both items. | `detectConflicts` |
| `server/camrd.js` | Selects domain checklists, detects absent/excluded/delegated fields, and triages gaps. | `detectMissingRequirements` |
| `server/icqp.js` | Scores, suppresses, deduplicates, orders, and caps client questions. | `prioritiseQuestions` |
| `server/briefCompiler.js` | Builds the structured brief, deliverables checklist, and Markdown export. | `compileBrief`, `renderBriefMarkdown` |
| `server/auth.js` | Registration/login validation, bcrypt hashing, JWT signing, and the `requireAuth` middleware. | `requireAuth`, `handleRegister`, `handleLogin`, `handleMe` |
| `server/db.js` | MongoDB connection and user/project CRUD with filtered library queries, metadata updates, named revisions, share tokens, and an in-memory fallback for development and tests. | `connectDatabase`, `getStorageMode`, `listBriefRecords`, `updateBriefMeta`, `addBriefVersion`, `restoreBriefVersion`, `setBriefShare`, `findBriefByShareToken` |
| `server/models.js` | Mongoose schemas for users and saved project records. | `UserModel`, `BriefRecordModel` |
| `shared/schemas.js` | Ajv schemas for API input and all three AI calls, plus re-check, brief update, project metadata, version actions, share toggle, and voice payloads. | `AnalysisInputSchema`, `Call1ExtractionSchema`, `Call2VerdictSchema`, `Call3GapContextSchema`, `BriefMetaUpdateSchema`, `VersionCreateSchema`, validators |
| `shared/briefState.js` | Live four-state recomputation, saved snapshots, labelled/pinned version records, and sanitized share payloads. | `recomputeBriefState`, `buildBriefSnapshot`, `buildVersionRecord`, `buildSharePayload` |
| `shared/projectMeta.js` | Canonical project types, statuses, labels, tag normalization, version tags, and summary derivation. | `PROJECT_TYPES`, `PROJECT_STATUSES`, `deriveProjectType`, `formatVersionTag`, `deriveProjectSummary` |
| `shared/briefDiff.js` | Deterministic structured and word-level diffing between saved revisions. | `diffBriefVersions`, `attachVersionDiffs` |
| `shared/voiceIntentParser.js` | Offline voice command classification and spoken status summaries. | `parseVoiceIntent`, `buildSpokenStatus`, `VOICE_INTENTS` |
| `shared/domainTemplates.js` | Versioned domain checklists, ICQP weights, factor labels. | `DOMAIN_TEMPLATES`, `TAXONOMY_VERSION`, `ICQP_FACTOR_WEIGHTS`, `ICQP_FACTOR_LABELS` |
| `shared/reasonCodes.js` | Statuses, categories, priorities, domains, shapes, delivery models, reason codes. | `REQUIREMENT_STATUS`, `REASON_CODES`, … |
| `shared/lexicons.js` | Negation, condition, optionality, quantifier, vague-term, synonym, and actor lexicons. | `NEGATION_CUES`, `VAGUE_QUALIFIERS`, `GROUNDING_SYNONYMS`, … |
| `client/src/App.jsx` | Router shell, public pages, and protected workspace/briefs routes. | default app component |
| `client/src/context/AuthContext.jsx` | JWT session state, sign-in/register, and token persistence. | `AuthProvider`, `useAuth` |
| `client/src/pages/WorkspacePage.jsx` | Input view, live workspace tabs, status filters, evidence highlighting, inline editing, voice bar, versions, sharing, exports, ledger, copy, reset, loading stages. | default page component |
| `client/src/pages/` | Home, Documentation, How It Works, Projects, Shared Status, Client Requests, Sign In, and Register pages. | page components |
| `client/src/components/` | Navbar, Footer, project header/settings, history drawer, question wizard, voice walkthrough bar, inline voice controls, share/version/follow-up modals, shared brief view, and the 3D hero scene. | UI components |
| `client/src/hooks/useVoiceBrief.js` | Speech recognition with a single-delivery silence/no-speech session, read-aloud, and MediaRecorder transcription fallback. | `useVoiceBrief` |
| `client/src/utils/voiceSession.js` | Framework-free 5–10 s no-speech and post-speech silence timers with manual-stop guarding. | `createVoiceSession` |
| `client/src/utils/briefHelpers.js` | Client-ready brief Markdown (shared report builder), title derivation, questions copy text. | `buildClientBriefMarkdown`, `buildQuestionsCopyText`, `deriveProjectTitle` |
| `client/src/utils/reportContent.js` | Shared descriptive report model and prose for PDF, DOCX, Markdown, and the compiled brief. | `buildReportData`, `reportToMarkdown`, `safeReportFilename` |
| `client/src/utils/exportBrief.js` | Browser-only PDF and DOCX rendering over the shared report model. | `buildExportDocumentData`, `buildPdf`, `buildDocx`, `exportBriefAsPdf`, `exportBriefAsDocx`, `exportBriefAsMarkdown` |

---

## 3. Request lifecycle

### 3.1 Input guard

1. Reject non-object bodies.
2. Validate against `AnalysisInputSchema` (`requestText` required, 1–25,000 chars; optional `forceDegraded`, `idempotencyKey`).
3. Reject whitespace-only text with a friendly message.
4. Reject text over `MAX_REQUEST_CHARS` with `413`.
5. Reject control characters (allowing `\n`, `\r`, `\t`).
6. Freeze the string and compute:
   - `requestHash` — first 16 hex characters of SHA-256.
   - `analysisId` — `an_` plus a truncated UUID.

The raw text is passed in memory only. Nothing is logged or persisted.

### 3.2 Pipeline

`runAnalysisPipeline` receives the frozen request and executes:

1. **Extraction** — Call 1, or the rules extractor if degraded.
2. **Pre-verification** — L0, L1, L3, and ambiguity checks for every candidate. These are cheap and deterministic, so they run before any second model call.
3. **Adversarial verification** — Call 2 runs only for candidates that passed L0 and L1. Each candidate is sent as `{ id, quote, claim }`; the original request is deliberately excluded.
4. **Classification** — the rule table combines gate results and applies the degraded-mode rule.
5. **Conflict detection** — mutates conflicting items to `Unclear` and produces conflict cards.
6. **Gap detection** — CAMRD selects templates and returns essential/recommended gaps.
7. **Gap contextualisation** — Call 3 rephrases essential gap questions, optionally adding up to three non-mandatory suggestions.
8. **Question prioritisation** — ICQP scores and caps at 8.
9. **Compilation** — the deterministic brief, checklist, and Markdown are produced.
10. **Banners** — `isLowSignal` and `coversEssentials` flags are computed for the UI.

Stage timings (`extractMs`, `verifyMs`, `gapMs`, `totalMs`) are returned for observability.

### 3.3 Classified item shape

```json
{
  "id": "REQ-001",
  "category": "deliverable",
  "description": "Home, Menu, and Contact pages",
  "priority": "must",
  "status": "confirmed",
  "reasonCode": "VERIFIED_STATEMENT",
  "reasonText": "Quotation located in original request …",
  "ambiguousTerms": [],
  "isExclusion": false,
  "hideQuote": false,
  "origin": "client_request",
  "evidence": {
    "quote": "We definitely need a Home page, Menu page, and Contact page",
    "start": 72,
    "end": 135
  },
  "verification": {
    "matchType": "exact_document",
    "verified": true,
    "l1Passed": true,
    "l2Verdict": "entails",
    "l3Passed": true
  }
}
```

`hideQuote` is set when the span could not be located; the UI then never renders a fabricated quotation.

---

## 4. Verification engine (EGRV)

### 4.1 L0 — span resolution

`resolveSpanL0(originalRequest, quote, claimedStart, claimedEnd)` tries, in order:

1. **Exact at claimed offset** — `originalRequest.slice(start, end) === quote`.
2. **Document-wide exact** — `indexOf(quote)`.
3. **Normalised search** — curly quotes, curly apostrophes, en-dashes/em-dashes, whitespace runs, and case are normalised while an index map preserves original UTF-16 offsets.
4. **Token-anchored fuzzy alignment** — quote must have ≥ 6 tokens; each sentence with ≥ 6 tokens is compared using Jaccard similarity; the best sentence at ≥ 0.90 wins.
5. Otherwise `unlocated`.

Only a located quote can proceed. This is what makes fabricated citations impossible to confirm.

### 4.2 L1 — polarity, condition, optionality, quantifier

`checkPolarityL1(quote, claim, category)` compares cue sets extracted from both strings:

| Condition | Outcome |
| :--- | :--- |
| Negation mismatch | Fail with `NEGATED_OR_QUALIFIED`. |
| Both negated and category is `exclusion` (or claim is negated) | Pass as a confirmed exclusion. |
| Quote has a conditional cue and the claim drops it | Fail with `NEGATED_OR_QUALIFIED`. |
| Quote or claim is optional | Fail with `OPTIONAL_FEATURE`. |
| Quantifier present in quote but missing from claim | Fail with `NEGATED_OR_QUALIFIED`. |

Cue lists live in `shared/lexicons.js`, so they can be tuned without touching logic.

### 4.3 L2 — adversarial semantic verdict

Call 2 is intentionally blind: it sees only the located quotation and the proposed claim. It returns:

| Verdict | Meaning | Rule-table result |
| :--- | :--- | :--- |
| `entails` with `addedContent: []` | The quote fully supports the claim. | Continue to L3. |
| `entails` with added content | The claim added scope. | `PARTIAL_SUPPORT` → `Unclear`. |
| `partial` | Partially supported. | `PARTIAL_SUPPORT` → `Unclear`. |
| `contradicts` | The quote opposes the claim. | `CONTRADICTED_BY_QUOTE` → `Unclear`. |
| `unsupported` | No entailment. | `UNSUPPORTED_BY_QUOTE` → `Unclear`. |

If Call 2 fails, the pipeline switches to degraded mode; unverified items become `Unclear` with `DEGRADED_RULE_BASED`.

### 4.4 L3 — grounding

`checkGroundingL3(quote, claim)` verifies that:

- Every number in the claim appears in the quote.
- Every month or weekday name in the claim appears in the quote.
- Every actor token (client, developer, designer, admin, …) appears directly in the quote or through `GROUNDING_SYNONYMS`.

This catches the classic "few pages" → "5 pages" upgrade that a language model might make.

### 4.5 Ambiguity and the rule table

`detectAmbiguity` flags subjective qualifiers such as *modern*, *simple*, *quickly*, *scalable*, *ASAP*, and *etc.*. Each has an actionable prompt, e.g. *"What visual style, references, or layout standards define 'modern'?"*

`classifyCandidate` is the only place that assigns `Confirmed`. It evaluates gates in order and returns on the first failure:

```
L0 fail            → Unclear · UNLOCATED (quote hidden)
L1 fail            → Unclear · NEGATED_OR_QUALIFIED / OPTIONAL_FEATURE
degraded / no L2   → Unclear · DEGRADED_RULE_BASED
L2 contradicts     → Unclear · CONTRADICTED_BY_QUOTE
L2 partial/added   → Unclear · PARTIAL_SUPPORT
L2 unsupported     → Unclear · UNSUPPORTED_BY_QUOTE
L3 fail            → Unclear · MISSING_GROUNDING
ambiguity present  → Unclear · AMBIGUOUS_QUALIFIER
otherwise          → Confirmed · VERIFIED_STATEMENT or EXCLUSION_CONFIRMED
```

Because no branch can produce `Confirmed` from a failure, the "demote-only" invariant holds structurally.

---

## 5. Provider layer

### 5.1 Configuration and order

`getConfiguredProviders()` reads `PRIMARY_PROVIDER` (default `gemini`) and returns all providers with non-empty keys, primary first. A per-request `providerConfig` from the browser can name a selected provider, which is placed first when its key is present. The secondary provider is therefore an automatic fallback.

```
PRIMARY_PROVIDER=gemini + Gemini and Groq keys → ['gemini', 'groq']
PRIMARY_PROVIDER=groq + both keys              → ['groq', 'gemini']
request selects groq + both keys               → ['groq', 'gemini', ...]
only one key                                   → [that provider]
no keys                                        → []  → degraded mode
```

The browser stores the selected provider, key, and model locally (`AuthContext`) and forwards them on each request as `X-AI-Provider`, `X-AI-Model`, and `X-Gemini-API-Key` or `X-Groq-API-Key`. `GET`-equivalent settings routes `/api/settings/models` and `/api/settings/test-provider` let the settings dialog list and verify the provider's real model catalogue before saving.

Gemini and Groq use their native structured-output paths (`responseJsonSchema` and `response_format: json_object` respectively); both responses are still validated by the same Ajv schemas.

### 5.2 Calls and constraints

| Call | Purpose | Input | Schema |
| :--- | :--- | :--- | :--- |
| 1 | Context + candidate extraction | Client request delimited in `<CLIENT_REQUEST>` | `Call1ExtractionSchema` |
| 2 | Adversarial entailment verdicts | Only located quote + claim | `Call2VerdictSchema` |
| 3 | Gap question rephrasing | Domains, project shape, template questions | `Call3GapContextSchema` |

All calls use `temperature: 0`, JSON-schema structured output, no tools, no browsing, and `AbortSignal.timeout(PROVIDER_TIMEOUT_MS)` (default 25 s).

### 5.3 Repair, retry, and fallback

`invokeStructuredWithRepair` attempts a provider **twice**:

1. First attempt with the normal prompt.
2. If Ajv validation failed, a second attempt appends the formatted validation errors and asks for a corrected JSON object.

If the call throws and Gemini returns `429` or `503`, the code waits briefly and, when configured with a non-default model, retries once with `gemini-3.5-flash-lite`.

If both attempts fail, `callWithFallback` moves to the next provider. If all providers fail, the pipeline degrades.

### 5.4 Gemini schema quirk

Gemini's schema compiler rejects tight bounds (`minLength`, `maxLength`, `minimum`, `maximum`, `minItems`, `maxItems`, `additionalProperties`). `toGeminiSchema` strips those keywords for the **request only**; full strict Ajv validation still runs on the response. This keeps one schema source of truth without breaking Gemini's structured output.

### 5.5 Degraded rules-only mode

`extractCandidatesRulesOnly` splits the request into sentences (up to 25), classifies each by keyword heuristics (budget, date, responsibility, constraint, deliverable, quality, exclusion, feature), and assigns verbatim quotes and offsets. Context detection uses domain keyword regexes and non-project signals.

In degraded mode:

- L0 and L1 still run.
- L2 is skipped.
- Items that pass L0/L1 become `Unclear` with `DEGRADED_RULE_BASED`; items that fail an earlier gate keep their specific reason code.
- Gap detection, prioritisation, and compilation still run.
- `degradedReason` is a short, user-facing explanation produced by `friendlyDegradedReason()` from the provider failure category (missing key, rejected key, rate limit, timeout, outage, network, unusable response). Raw provider HTTP bodies and API-key fragments are logged server-side and never included in the API response.
- The UI shows an amber banner with that abstracted reason.

This is a real, useful analysis — just a conservative one.

---

## 6. CAMRD — missing requirement detection

`detectMissingRequirements` implements IMP-2:

1. **Select domains.** Use up to three detected domains plus `general`.
2. **Union and deduplicate.** Build a `Map` keyed by `fieldId`; the first template wins.
3. **Check every field** against `originalRequest` plus all confirmed descriptions/quotes:
   - `exclusionPatterns` → addressed (e.g. "no blog" addresses core features).
   - `presencePatterns` → addressed.
   - `delegationPatterns` → still a gap, but use the narrower delegation question.
4. **Triage by tier.**
   - `essential` → `missingEssentials` (shown as Missing, asked as a question).
   - `recommended` → `recommendedConsiderations` (collapsed "Other considerations").
   - `optional` → omitted entirely.

### Template shape

```js
{
  fieldId: 'web_pages_list',
  label: 'Exact list of pages or views',
  tier: 'essential',
  dependsOn: null,
  questionTemplate: 'Which specific pages or views does the website need …?',
  delegationQuestionTemplate: 'Since you left the page structure open …?',
  whyItMatters: 'Page count and structure directly drive design …',
  presencePatterns: [/* RegExp[] */],
  exclusionPatterns: [/* RegExp[] */],
  delegationPatterns: [/* RegExp[] */],
  factorScores: { scope: 3, deliveryDependency: 2, acceptance: 2, reworkRisk: 3, budget: 2, deadline: 2, implementationUncertainty: 1 }
}
```

### Bundled domains and fields

| Domain | Essential fields | Recommended | Optional |
| :--- | :--- | :--- | :--- |
| `general` | deadline, budget, definition of done | approver | — |
| `web` | pages list, content ownership, core features | hosting/domain | SEO & analytics |
| `mobile` | platforms, auth/offline | store submission | — |
| `software_api` | integrations, auth & roles | deployment environment | — |
| `design` | deliverable format, brand guidelines | revision rounds | — |
| `ai_ml` | data/privacy, accuracy & human fallback | cost & latency | — |

Dependencies exist where an answer changes the question: content ownership depends on the pages list, offline auth depends on platform choice, and AI accuracy depends on data/privacy constraints.

---

## 7. ICQP — question prioritisation

### 7.1 Scoring

Each question carries seven factor scores from 0–3. The total is a weighted sum:

| Factor | Weight | Label |
| :--- | ---: | :--- |
| Scope boundary | 1.4 | `scope` |
| Delivery dependency | 1.3 | `deliveryDependency` |
| Rework risk | 1.3 | `reworkRisk` |
| Acceptance criteria | 1.2 | `acceptance` |
| Timeline & deadline | 1.2 | `deadline` |
| Budget alignment | 1.1 | `budget` |
| Technical uncertainty | 1.0 | `implementationUncertainty` |

The dominant factor is the one with the largest `score × weight` contribution; it is displayed on each question. Conflict questions receive a flat set of factors plus a **+2 bonus** and are forced to `P0 Critical`.

Priority bands:

- `P0 Critical` — essential and score ≥ 15.
- `P1 High` — score ≥ 12, or any essential.
- `P2 Medium` — everything else.

### 7.2 Pipeline of filters

```
Candidates from missing essentials
        + conflict questions
        + unclear-item questions
                │
                ▼
   Suppression  (Jaccard ≥ 0.75 vs any confirmed statement)
                │
                ▼
   Dedupe       (same fieldId, or Jaccard ≥ 0.75; keep higher score, union links)
                │
                ▼
   Sort         (score desc → essential first → id)
                │
                ▼
   Cap          (essentials guaranteed, total ≤ 8)
                │
                ▼
   Dependency order (prerequisite before dependent; dependent marked conditional)
                │
                ▼
   Numbering    (rank 1..n, displayId Q-01..Q-nn)
```

The cap algorithm takes up to eight essentials, then appends non-essentials, then slices to eight. If there are more than eight essentials, the highest-scoring eight survive.

---

## 8. Conflict detection

`detectConflicts` groups non-exclusion items by category and compares all pairs. `extractTypedNumbers` recognises values with units: pages, weeks, days, months, hours, users, screens, revisions, currency symbols and codes.

If two items in the same category share a unit but differ in value (e.g. "2 weeks" vs "6 weeks", or "3 pages" vs "10 pages"), both are demoted to `Unclear` with `CONFLICTING_REQUIREMENTS`, and a conflict card with a disambiguating question is produced. ICQP then ranks that conflict question highest.

This is deliberately narrow: it catches quantitative contradictions, not arbitrary logical ones.

---

## 9. Authentication and persistence

- **Auth (`server/auth.js`).** Passwords are hashed with `bcryptjs` (10 rounds). Registration requires a real name and a standard email address, accepts an optional `developer` or `client` role (`developer` by default), and keeps `user`/`admin` for compatibility. Login/registration return a 7-day HS256 JWT; `requireAuth` reads `Authorization: Bearer <token>` and sets `req.user`, while `optionalAuth` attaches a user when a token is present without rejecting anonymous requests. When login receives a role, a mismatch with a `client`/`developer` account returns `403`. `requireAccountRole('developer')` guards analysis, provider settings, and brief-scope edits; `requireAccountRole('client')` guards posting a project request. Project ownership is checked separately from role, so a client can own a project and manage its sharing. `JWT_SECRET` is mandatory in production, random per process in development, and fixed for tests. Outside production, `connectDatabase` also seeds demo developer and demo client accounts (`demo@briefready.app`, `client@briefready.app`) so `/signin` offers one-click tester access to both roles.
- **Storage (`server/db.js`).** With a reachable `MONGODB_URI`, Mongoose is used; without one outside production, an in-memory store keeps the app runnable. Production startup fails if MongoDB is not configured. `getStorageMode()` reports `mongodb` or `memory_fallback` to `/api/health`.
- **Models (`server/models.js`).** `UserModel` stores name, unique lowercase email, password hash, and role (developer by default). `BriefRecordModel` stores a project with an owning `userId` and `ownerRole` (client or developer): title, raw prompt, project type/status/tags/archive flag, version label, the full analysis snapshot, user overrides, deadline/budget/definition-of-done parameters, workspace settings, ledger, version records, counts, share state (token + enabled + updated time), a `sharedWith` access list (`userId`, `name`, `email`, `role`, `grantedAt`, `grantedVia`), developer feedback entries, and `clientResponses` (`questionId`, `questionText`, `answerText`, `respondentName`, private `respondentUserId`, `status`, timestamps). `ClientRequestModel` stores a client's lightweight project request (`userId`, `clientName`, `clientEmail`, title, summary, type, budget, timeline, status) separately from analysed briefs.
- **Versioning (`shared/briefState.js`, `shared/briefDiff.js`).** Every save appends a version record with a dated snapshot of the analysis, overrides, ledger, counts, and a deterministic structured diff (resolved, updated, added, still-open) against the previous revision. Revisions carry an optional `label` and `pinned` flag; the current revision can be saved, renamed, pinned, or restored as a new revision but never deleted, and unpinned unnamed history is trimmed past 40 revisions. `currentVersion` tracks the newest record; a sparse unique index on `shareToken` keeps public links unambiguous.
- **Sharing.** `POST /api/briefs/:id/share` toggles a random share token and syncs `projectStatus` to `shared` or back to `draft`. `buildSharePayload` constructs the public projection, stripping owner identity, access lists, feedback, client respondent user IDs, tokens, and API keys. `GET /api/share/:token` is public and rate-limited; when the caller supplies a valid token it also records that signed-in viewer in `sharedWith` (`grantedVia: "share_link"`), and revocation clears the token so the link returns `404`. `POST /api/share/:token/responses` stores client answers as `pending` and never promotes them; `PATCH /api/briefs/:id/responses/:responseId` is owner-only.
- **Access control.** Reads are scoped to the owner plus accounts in `sharedWith`; ownership writes (meta, share, delete, access grant/revoke, feedback status) work for an owner of either role, while brief-scope edits remain developer-only. `getOwnedBriefRecord` enforces owner writes and `getBriefRecord` returns `ownerRole`, `isOwner`/`accessRole` for shared readers with `shareToken` omitted. Owners manage direct access by registered email through `/api/briefs/:id/access`; a client owner can invite developers, and a developer owner can invite clients or other developers.
- **Developer feedback.** Owner and shared readers can append text or voice-transcribed notes and questions scoped to a section and optional requirement ID. Each entry stores author identity/role, `source`, `kind` (`note`, `question`, `change_request`), nested `replies`, and `status` (`open`, `acknowledged`, `resolved`). Either role can reply in a thread; only the project owner changes status.
- **Client question answering.** Clients answer open questions on `/share/:token`; answers are stored in `clientResponses` as `pending`. The workspace lists them under *Client replies*, where the owner can **Verify & apply** (recording a `client_reply` entry in the Assumption Ledger and a `user_confirmed` item) or **Dismiss**. The public payload shows submitted answers with `Submitted · Awaiting developer review` or `Applied to brief`; dismissed replies are hidden. Nothing bypasses EGRV or inherits client authority.
- **Client project requests.** Clients can own projects directly, and `/requests` also gives them a small form that stores a `ClientRequestModel` row: title, summary, optional type/budget/timeline, and `open` status. The board (`GET /api/client-requests`) is public and sanitized, exposing the client's display name and an aggregate `activeDeveloperCount` but never their email, user id, or developer identities. Only the owning client can delete a request.
- **Starting work from a request.** A signed-in developer selects **Work on this** on a public card. `POST /api/client-requests/:id/start` adds the caller to a private `developers` list, flips the request to `in_progress`, and is idempotent, so starting twice still counts once. The workspace then opens prefilled with the client's title and summary as that developer's own intake, and the resulting analysed brief is saved under their account. Multiple developers can therefore hold independent briefs for the same public request; the board only ever exposes the count, never who they are.
- **Client review is read-only by construction.** Shared clients can answer only the dedicated open questions, approve a named version, and post a *Request a change* note to the existing developer-feedback route. Developer questions appear in the client dashboard and client workspace with inline reply forms. The workspace hides inline edit controls for scope items, missing decisions, title, deadline, budget, and definition of done, and every brief-scope mutation remains developer-only. A client change request is feedback: it never edits the brief, changes a requirement state, or promotes an item to `Confirmed`. Only the project owner can acknowledge or resolve it.
- **Scoping.** Every `/api/briefs` operation filters by `req.user.id` or `sharedWith` membership; library queries accept `q`, `type`, `status`, `shared`, `sort`, and `limit`, cap at 50 lightweight summaries with type/status/tag/version metadata plus shared/feedback counts and workspace settings, and return full snapshots only on open. Signed-in workspaces are autosaved to the owner's history by default; signed-out analyses are never persisted.

---

## 10. Brief compiler

`compileBrief` builds the structured brief from classified items:

| Section | Source | Rule |
| :--- | :--- | :--- |
| Overview | context + confirmed date/budget/responsibility | Missing values become `To be confirmed`. |
| Confirmed requirements | `status === confirmed`, non-exclusion | Includes the verbatim quote. |
| Confirmed exclusions | `status === confirmed` and exclusion | Rendered as out of scope. |
| Needs clarification | `status === unclear` | Includes the reason; hides unverified quotes. |
| Missing decisions | `missingEssentials` | Always `To be confirmed` + why it matters. |
| User decisions | `status === user_confirmed` | Attributed to the user, not the client. |
| Assumption Ledger | passed in by the caller | Server-side pipeline starts empty. |

Deliverables are split into `confirmed` (checked) and `provisional` (unchecked, suffixed with *To be confirmed*).

`renderBriefMarkdown` produces a portable Markdown document. The UI additionally compiles an extended, client-ready report in `client/src/utils/briefHelpers.js` through the shared `reportContent.js` builder, so user edits and ledger entries are included without a server round-trip. The report heading follows `<title> - Project Report`, and generated titles stay short enough to read as a project name.

---

## 11. Frontend architecture

### 11.1 Routing and state

`App.jsx` is the router shell: public routes for `/`, `/sample`, `/requests`, `/docs`, `/how-it-works`, `/signin`, `/register`, and `/share/:token` (with `/features` redirecting to `/docs`); protected routes for `/workspace`, `/briefs`, `/review/:id`, and `/project/:id/developer`. `AuthContext` holds the JWT session and redirects unauthenticated visitors to `/signin`; signing out clears the resume hint, workspace session, history autosave flag, and opt-in draft keys. The workspace logic lives in `client/src/pages/WorkspacePage.jsx` with local state:

| State | Purpose |
| :--- | :--- |
| `requestText`, `saveDraftOptIn` | Input and opt-in persistence. |
| `loading`, `loadingStageIdx` | Named-stage loading labels. |
| `errorMsg` | Preserved-input error banner. |
| `result` | Full `AnalysisResult`. |
| `activeTab` | `requirements` · `brief` · `questions` · `ledger` · `developer` · `feedback` (owner) · `client`. |
| `statusFilter` | Click-to-filter the four-state summary strip. |
| `mobilePane` | `request` · `gaps` · `brief` segmented mobile view. |
| `highlightedSpan` | `{ start, end, id }` for quote highlighting and scroll-into-view. |
| `assumptionLedger` | User decisions with reason, resolved ID, source, timestamp. |
| `userOverrides` | Edited overview fields (deadline, budget, definition of done). |
| `activeBriefId`, `currentVersion`, `versions` | Saved project identity and revision history. |
| `projectTitle`, `projectMeta`, `projectMetaBusy` | Project name, type, status, tags, version tag, archive flag, and settings save state. |
| `isOwner`, `accessRole`, `workspaceSettings`, `accessList` | Shared-reader mode, the owner's access list, and project workspace preferences. |
| `clientResponses`, `clientResponseBusy`, `clientResponseError` | Pending and applied client answers from the share link, plus owner-side apply/dismiss progress. |
| `shareState` | `{ shareEnabled, shareToken, shareUpdatedAt }` for the share modal. |
| `historyItems`, `historyStatus`, `autoHistory`, `resumeHint` | Chat-style workspace history: owner-scoped summaries, autosave state, and the last opened brief for "continue where you left off". |
| `editingTarget`, `editValue`, `editReason` | Inline edit dialog. |
| `copiedKey`, `clipboardFallback` | Clipboard feedback or selectable fallback textarea. |
| `liveAnnouncement` | `aria-live` status message. |

Derived state: `recomputeBriefState` (in `shared/briefState.js`) produces the live four-state partition, suppressed/answered question list, checklist, and counts on every render from `result`, `userOverrides`, and `assumptionLedger`. It never promotes an item to `confirmed`; only `classifyCandidate()` can do that.

### 11.2 Workspace layout

- The primary views are **Review scope**, **Resolve decisions**, and **Finalize brief**. Secondary views sit under **Other views**, including decision history, developer view, feedback, and client preview.
- Review scope defaults to open work. The source pane opens independently on desktop and mobile. Evidence jumps use offsets into the original message or the matching follow-up message.
- Analysis uses the NDJSON response from `/api/analyze`. The workspace announces the extraction, verification, and gap-analysis stages as the pipeline enters them.
- The header shows draft autosave status separately from version management and sharing.

### 11.2a Voice guidance

`client/src/hooks/useVoiceBrief.js` wraps browser speech recognition, cross-browser read-aloud (`easy-speech`), and a `MediaRecorder` → `/api/voice/transcribe` fallback. `client/src/utils/voiceSession.js` owns a 7-second default window (configurable 5–10 s): with no speech it stops once and says “I did not catch the update.”, and after speech it stops on the same silence window, aggregates the final segments, and delivers the transcript exactly once. `shared/voiceIntentParser.js` deterministically classifies utterances (`ASK_OPEN`, `UPDATE_FIELD`, `ANSWER_QUESTION`, `NEXT_QUESTION`, `SKIP_QUESTION`, `STOP_SPEAKING`) without a provider. `VoiceWalkthroughBar`, `QuestionWizardModal`, and `InlineEditVoice` route spoken updates through the same ledger path as typed edits, identify the target field, prefill the matching control, always store `user_confirmed`, and never grant client authority.

### 11.2b Version history, sharing, and exports

- **Versions.** `VersionHistoryDrawer` creates, renames, annotates, pins, restores, and guarded-deletes revisions, with counts and deterministic diffs for each.
- **Sharing.** `ShareModal` manages public links and access grants. It loads the owner-only preview from the same saved-brief projection used by the public route, which omits the full intake message.
- **Private client review.** `server/clientReview.js` builds the view for the owner and directly invited clients. A reply records the question, saved version, and author. Approval records include a signature for the named revision’s content and the approving client’s identity and timestamp. Submissions are stored separately from the draft snapshot and excluded from public sharing. The workspace and `/review/:id` hide every inline brief-edit control for clients; a client’s only write surface is dedicated answers, version approval, and a separate *Request a change* note on the feedback route.
- **Follow-up.** Recheck builds a candidate from new reply text and preserves the original source message. The workspace compares the candidate to the draft, shows scope changes and newly detected conflicts, and applies it only after the owner acts. Saved follow-ups carry source IDs for evidence and link applied answers back to their submissions.
- **Exports.** `reportContent.js` builds brief data for all formats. PDF and DOCX share a structured outline with numbered sections, evidence, and page numbers. Markdown uses the existing narrative renderer.

### 11.2c Workspace history

The workspace behaves like a project switcher. A signed-in analysis is autosaved after a 1.4 s debounce as one live draft revision (`autosave: true`), so rapid edits refresh the same history row instead of creating rows. Every project carries a name, type, status, tags, and a readable version tag; `ProjectHeader` keeps that metadata and the primary actions in one stable bar regardless of how many fields the brief contains, and `ProjectSettingsModal` edits the same schema from the workspace or the library.

`HistoryDrawer` lists owner-scoped summaries grouped by recency with search and type/status filters above the rows. The `/briefs` Projects page puts search above the resume card, adds type, status, and sort filters, and renders compact project cards. A resume hint is cached in `localStorage`; `sessionStorage` still restores an in-progress tab instantly. Opening any row fetches the full brief and restores its snapshot, overrides, ledger, versions, and share state. `/workspace?brief=<id>` is the canonical project URL, so refreshes, bookmarks, and back/forward navigation reopen that exact workspace screen; clearing the query (`New Request`) starts a fresh analysis.

### 11.3 Human edits

`startEditing` / `submitEdit` require both a value and a reason. On submit:

- An item edit updates the description and sets `status: 'user_confirmed'` with `reasonText: "Edited by you: …"`.
- A gap edit appends a new `user_confirmed` deliverable with `reasonText: "You added: …"`.
- An overview field edit stores a `userOverrides` value used by the client-side brief compiler.

A ledger entry is prepended with `field`, `value`, `reason`, `resolvedId`, and a timestamp. Ledger entries suppress the corresponding missing-decision card and checklist line.

### 11.4 Privacy controls

- Drafts are stored at `briefready_optin_draft_v1` **only** when the opt-in toggle is on.
- Turning the toggle off removes the key immediately.
- The "clear saved draft" action also clears the textarea.
- Before analysis, the workspace explains when text may go to an external AI provider and exposes the autosave choice. Custom provider keys stay in memory unless the user chooses to remember them in the browser.
- The JWT session is stored at `briefready_auth_token_v1`; saved briefs are fetched only for the signed-in user.

### 11.5 Clipboard

The app uses `navigator.clipboard.writeText` when available. On permission denial or absence, it opens a read-only textarea with the text selected, so copy always has a fallback.

### 11.6 Accessibility

- Icon + text + colour for every status.
- Native modal dialogs support keyboard focus, Escape, and focus restoration. Project settings tabs support arrow keys, Home, and End.
- `aria-live="polite"` announcements for analysis results and evidence jumps.
- Keyboard-operable buttons and forms.
- Responsive reflow down to a 360 px viewport.

### 11.7 Colour system

Warm paper (`#f7f5ef`) and white provide the base surfaces, navy (`#0b1b3a`) supplies text and borders, and lime (`#e8ff47`) highlights evidence. Semantic action colours keep one meaning per action: yellow (`--action-ask`) marks primary/ask actions, green (`--action-save`) saves, blue (`--action-share`) shares, coral (`--action-feedback`) submits feedback or change requests, and red (`--action-danger`) is reserved for destructive actions. Status badges distinguish confirmed, unclear, missing, and team decisions with labels and separate colour tokens; team decisions use blue.

---

## 12. Failure handling

| Failure | Handling |
| :--- | :--- |
| Missing/invalid JWT | `401` on every protected endpoint; the UI redirects to `/signin`. |
| Duplicate registration email | `409` with a safe message. |
| Production missing `JWT_SECRET` / `MONGODB_URI` | Startup fails with an explicit configuration error. |
| Empty or whitespace input | `400` with a friendly message; zero model calls. |
| Invalid JSON | `400 "Malformed JSON request body."` |
| Oversized request | `413` with the character limit. |
| Control characters | `400` with a clear reason. |
| Rate limit exceeded | `429` with seconds to wait. |
| No provider configured | Automatic degraded rules-only mode; nothing confirmed. |
| Provider failure (auth, rate limit, timeout, outage) | Attempt-level failure, then retry/fallback, then degraded. The response carries a short abstracted `degradedReason`; raw HTTP bodies and API-key fragments stay in server logs. |
| Unknown `/api/*` path | JSON `404` with a restart hint; the SPA HTML shell is never returned for API paths. |
| Invalid model JSON | Ajv failure, one repair attempt with error paths, then fallback. |
| All providers failed | Degraded mode, amber banner, analysis still returned. |
| Unsupported quotation | `Unclear` with `UNLOCATED`, quote hidden. |
| Contradictory numbers | Both items `Unclear`, conflict card, one high-priority question. |
| Non-project input | `isProjectRequest: false` with a reason; the UI can continue using the general domain. |
| Prompt injection | Treated as data, no tools, schema + gates still enforce evidence. |
| Unexpected server error | Generic `500` message; request text and stack traces are never echoed. |

---

## 13. Testing strategy

| Suite | Focus |
| :--- | :--- |
| `tests/pipeline.test.js` | Span resolution tiers, polarity/condition/optionality handling, grounding, the demote-only invariant, gaps and question ranking, brief compilation, degraded end-to-end analysis, streaming, re-checks, injection resistance, provider failures, and report/PDF/DOCX/Markdown parity. |
| `tests/auth_projects.test.js` | Registration, login, JWT validation, roles and demo accounts, owner-scoped brief CRUD, autosaved revisions, filters and metadata, named/pinned/restored versions, sanitized public shares, direct grants, and revocation. |
| `tests/client_collaboration.test.js` | Client request posting and developer starts, frozen source requests, pending client answers with owner-only apply/dismiss, private client review and version-tied approval, two-way feedback, client-owned projects, and developer-only settings. |
| `tests/ui.test.js` | Protected-route redirects, session retry, request-board error behavior and public cards, voice-intent classification, deterministic revision diffs, and INR budget formatting. |

Tests are deterministic and offline: no provider credentials or reachable database are needed. The API tests force degraded mode through the request body, and the in-memory store is used under `NODE_ENV=test`.

---

## 14. Extension guide

### Add a domain checklist

1. Add an entry to `DOMAIN_TEMPLATES` in `shared/domainTemplates.js`.
2. Use a unique prefix for `fieldId` values (e.g. `crm_`).
3. Provide `presencePatterns`, `exclusionPatterns`, `delegationPatterns`, `factorScores`, and a `tier`.
4. If it is a new domain value, add it to `PROJECT_DOMAINS` in `shared/reasonCodes.js` and to the Call 1 schema enum automatically (it imports the constant).
5. Add a test in `tests/pipeline.test.js`.

### Add a provider

1. Add a `callX` adapter in `server/aiProvider.js` following `callGemini` / `callGroq` / `callOpenAI`.
2. Register it in `getConfiguredProviders` and `invokeStructuredWithRepair`.
3. Keep the schema in `shared/schemas.js`; do not create a parallel schema.
4. Validate the response with Ajv before returning it.

### Tune verification

- Cue words and vague terms: `shared/lexicons.js`.
- Fuzzy threshold and token minimum: `resolveSpanL0` in `server/verification/egrv.js`.
- Grounding synonyms: `GROUNDING_SYNONYMS`.
- Reason-code copy: `shared/reasonCodes.js`.

Never make a gate promote an item; gates should only demote. Confirmation must remain exclusive to the final branch of `classifyCandidate`.

### Change question ranking

Edit `ICQP_FACTOR_WEIGHTS` and the per-field `factorScores`. Keep the 8-question cap and the essential guarantee in `prioritiseQuestions` unless you deliberately change the product contract.

---

## 15. Deployment notes

- **Single service.** `npm run build` then `npm start`; Express serves `client/dist` when it exists.
- **Vercel.** `vercel.json` uses the Express preset, runs `npm run build`, and Vercel serves the generated static build. `server.js` is the function entry point, `/api/*` is handled by Express, and all other paths are rewritten to the SPA. Set `NODE_ENV=production`, `JWT_SECRET`, `MONGODB_URI`, and provider keys in the Vercel project.
- **Port.** Read from `PORT`. Render/Railway inject it automatically.
- **Health check.** Point the platform probe at `/api/health`.
- **Secrets.** Set `GEMINI_API_KEY` / `OPENAI_API_KEY`, `JWT_SECRET`, and `MONGODB_URI` as environment variables; never commit `.env`. The service refuses to start in production without `JWT_SECRET` or `MONGODB_URI`.
- **Scaling.** The rate limiter is in-memory and per instance. Horizontal scaling requires a shared store.
- **Proxy awareness.** `req.ip` reflects the socket address; behind a proxy, configure Express `trust proxy` if you need real client IPs for rate limiting.
