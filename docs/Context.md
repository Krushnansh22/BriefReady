# BriefReady — Project Context & Technical Specification

> **Purpose of this document:** This file provides a complete, self-contained technical and product specification of **BriefReady** so any developer or AI assistant can immediately understand the problem it solves, its scope and objectives, its exact current implementation, and what needs to be done next.

---

## 1. Project Identity

- **Name:** BriefReady (*"The brief that shows its receipts."*)
- **Tagline:** Evidence-Grounded AI Requirement Intelligence System
- **Team:** Team Wandenreich
  - **Rohan Kokatare** — Team Lead (Product & Requirements)
  - **Krushnansh Meher** — Frontend & UX Engineering
  - **Atharv Rahate** — Backend & AI Pipeline Engineering
- **License:** MIT (`LICENSE.md`)
- **Repository Root:** the project checkout containing `client/`, `server/`, `shared/`, and `tests/`

---

## 2. The Problem It Solves

Freelancers, agencies, and product engineers frequently receive project requests as unstructured, rushed emails or chat messages. A single paragraph often mixes:
- **Confirmed deliverables** (e.g., *"Home, Menu, and Contact pages with a contact form"*)
- **Explicit exclusions** (e.g., *"We do not need a blog or online payments right now"*)
- **Conditional or dependent commitments** (e.g., *"launch by 15 March if all copy is ready on time"*, *"designer will send the logo by Friday"*)
- **Vague, unmeasured qualifiers** (e.g., *"modern"*, *"quickly"*, *"simple"*, *"scalable"*)
- **Omitted essential decisions** (e.g., no budget ceiling, no content ownership, no acceptance criteria)

Standard LLM summarizers silently fill these gaps with plausible-sounding assumptions, drop conditions or negations, and present guesses alongside real client statements. Teams then quote the wrong scope and discover missing decisions weeks into delivery.

**BriefReady's core job** is to strictly separate **what the client confirmed**, **what they said vaguely/conditionally**, and **what they never decided**—and keep that separation auditable all the way into the final brief, deliverables checklist, and client follow-up questions.

---

## 3. Scope, Objectives & Core Invariants

### 3.1 Product Mandate
Given **one pasted client project request**, BriefReady produces:
1. **An editable draft brief** where unresolved fields explicitly render as `To be confirmed`.
2. **A deliverables checklist** split into `Confirmed` vs. `Provisional (To be confirmed)`.
3. **Prioritised client questions** (hard-capped at **8**), ranked by scope/cost/delivery impact.
4. **An Assumption Ledger** recording every human edit or acceptance with a mandatory reason and timestamp.

### 3.2 The Four Requirement States
Every requirement or decision is classified into exactly one of four states (always encoded with **icon + text label + colour**):
1. **`confirmed` (`Confirmed`)** — Explicitly stated by the client and passed **all** deterministic and semantic verification gates.
2. **`unclear` (`Unclear`)** — Mentioned in the request, but vague, conditional, optional, contradicted, ungrounded, unlocated, or unverified (e.g., in degraded rules-only mode).
3. **`missing` (`Missing`)** — An essential domain decision absent from the request (detected by CAMRD). Always labelled *Not stated by client*.
4. **`user_confirmed` (`User-confirmed`)** — A human edited or accepted an item/gap in the UI and recorded it in the Assumption Ledger. Never inherits client authority.

### 3.3 Six Non-Negotiable System Invariants
Enforced structurally by deterministic code (not prompt instructions):
1. **No `Confirmed` item without verified evidence:** Every `Confirmed` item must resolve to a verbatim span in `originalRequest` and pass all verification gates (L0–L3 + ambiguity).
2. **No `Confirmed` item contradicted by a negation or condition:** Negations become confirmed exclusions (`EXCLUSION_CONFIRMED`); conditionals that drop their condition are demoted to `Unclear`.
3. **No system text inside a client quotation:** `Client wrote:` blocks only render verified verbatim substrings of `originalRequest` (`hideQuote: true` if unlocated).
4. **No `Missing` item attributed to the client:** Missing items are always `Not stated by client` (`origin: 'system_gap_check'`).
5. **A user edit never inherits client authority:** Edits/acceptances become `user_confirmed` (`Edited by you` / `You added`) and live in the Assumption Ledger.
6. **Insufficient evidence always resolves to `Unclear`:** Every verification gate can only demote, never promote.

---

## 4. Technical Specification

### 4.1 Architecture Overview
BriefReady is a **single deployable Node.js service** (`server/index.js`) using Express 4:
- In **development**, Vite runs on `:3000` and proxies `/api/*` to Express on `:3001`.
- In **production**, `npm run build` compiles the React 19 SPA into `client/dist/`, and Express serves both `/api/*` routes and the static SPA fallback (`GET *`).
- On **Vercel**, `server.js` exports the Express app as a single function, `vercel.json` builds the SPA into Vercel's static output and rewrites non-API routes to `index.html`, and MongoDB Atlas stores users and saved briefs.
- Shared JSON Schemas, enums, lexicons, and versioned domain templates live in `shared/` so the API boundary, AI provider boundary, frontend, and test suite share a single source of truth.

### 4.2 Tech Stack & Dependencies (`package.json`)
- **Runtime:** Node.js (`>=18`, ESM `"type": "module"`)
- **Backend:** `express` (`^4.21.2`), `dotenv` (`^16.4.7`), `ajv` (`^8.17.1`)
- **Auth & Persistence (Optional):** `mongoose` (`^9.13.3`), `bcryptjs` (`^3.0.3`), `jsonwebtoken` (`^9.0.3`)
- **Frontend:** `react` (`^19.0.0`), `react-dom` (`^19.0.0`), `react-router-dom` (`^7.18.7`), `lucide-react` (`^0.475.0`), `three` (`^0.187.0`), Vite (`@vitejs/plugin-react`), plain CSS neo-brutalist design system (`client/src/styles/neoBrutalism.css`)
- **Testing:** `vitest` (`^3.0.5`), `supertest` (`^7.0.0`), `@testing-library/react` (`^16.2.0`), `jsdom` (`^26.0.0`)

### 4.3 End-to-End 15-Step Analysis Pipeline (`server/pipeline.js`)

#### Stage 1: Input Guard & Freeze (`server/inputGuard.js`)
- Validates request body against `AnalysisInputSchema` (`requestText` 1–25,000 chars, optional `forceDegraded` boolean, optional `idempotencyKey` ≤ 128 chars, `additionalProperties: false`).
- Rejects whitespace-only input (`400`), oversized input > `MAX_REQUEST_CHARS` (`413`), and control characters other than `\n`, `\r`, `\t` (`400`).
- Enforces sliding-window per-IP rate limiting (`RATE_LIMIT_WINDOW_MS` = 60,000 ms, `RATE_LIMIT_MAX_REQUESTS` = 30).
- Freezes `originalRequest` (UTF-16 offset base) and computes `requestHash` (first 16 hex chars of SHA-256) and `analysisId` (`an_` + 12 hex chars).

#### Stage 2: Context & Candidate Extraction (`server/aiProvider.js` / `server/rulesFallbackExtractor.js`)
- **AI Call 1 (`Call1ExtractionSchema`):** Detects `isProjectRequest`, `context` (`domains` [1–3 from `web`, `mobile`, `software_api`, `design`, `ai_ml`, `general`], `projectShape`, `deliveryModel`, `confidence`), and up to 40 `candidates` with `id`, `category` (`deliverable`, `feature`, `constraint`, `date`, `responsibility`, `exclusion`, `budget`, `quality`), `description`, `priority` (`must`, `should`, `could`), and `evidence` (`quote`, `start`, `end`).
- **Degraded Rules-Only Fallback:** If `forceDegraded: true`, no API key is configured, or all providers fail, `extractCandidatesRulesOnly` splits text into up to 25 sentences and extracts candidates using keyword heuristics and domain regexes.

#### Stage 3: IMP-1 — Evidence-Grounded Requirement Verification (`server/verification/egrv.js`)
Every candidate passes through sequential demote-only gates:
- **Gate A (Schema & Range):** Strict Ajv validation, `0 <= start < end <= length`, `quote.length >= 4`.
- **L0 — Span Resolution (`resolveSpanL0`):**
  1. Exact match at claimed `[start, end]` (`exact_offset`)
  2. Document-wide exact `indexOf` (`exact_document`)
  3. Normalized search (curly quotes/apostrophes, dashes, whitespace, case) with UTF-16 index map (`normalized`)
  4. Token-anchored fuzzy sentence alignment (≥ 6 tokens, Jaccard similarity ≥ 0.90) (`fuzzy_sentence`)
  5. Failure → `unlocated` → demoted to `unclear` (`UNLOCATED`), `hideQuote: true`.
- **L1 — Polarity, Condition, Optionality & Quantifier (`checkPolarityL1`):**
  - Uses `shared/lexicons.js` (`NEGATION_CUES`, `CONDITION_CUES`, `OPTIONALITY_CUES`, `QUANTIFIER_CUES`).
  - Catches negation mismatches, dropped conditions (e.g., dropping *"if copy is ready"*), optionality framing (*"nice to have"* → `OPTIONAL_FEATURE`), and dropped quantifiers. Allows confirmed exclusions when both quote and claim are negated / `category === 'exclusion'`.
- **Call 2 — Isolated L2 Adversarial Semantic Verdict (`Call2VerdictSchema`):**
  - Runs only for items passing L0 and L1 (skipped in degraded mode).
  - Sees **only** `{ id, quote, claim }`—never `originalRequest`.
  - Must return `verdict: 'entails'` with `addedContent: []`. Anything else (`partial`, non-empty `addedContent`, `contradicts`, `unsupported`) demotes to `unclear`.
- **L3 — Grounding (`checkGroundingL3`):**
  - Verifies that numbers, months/weekdays, and actor tokens (`client`, `developer`, `designer`, `admin`, etc. via `GROUNDING_SYNONYMS`) in the claim appear in the quote.
- **Ambiguity Detection (`detectAmbiguity`):**
  - Flags `VAGUE_QUALIFIERS` (*modern*, *simple*, *quickly*, *scalable*, *ASAP*, *etc.*) with actionable clarification prompts (`AMBIGUOUS_QUALIFIER`).
- **Deterministic Rule Table (`classifyCandidate`):**
  - The **only** code path that can assign `confirmed` (`VERIFIED_STATEMENT` or `EXCLUSION_CONFIRMED`). In degraded mode, items passing L0/L1 become `unclear` with `DEGRADED_RULE_BASED`.

#### Stage 4: Conflict Detection (`server/conflictDetector.js`)
- Groups non-exclusion items by `category` and extracts typed quantities (`pages`, `weeks`, `days`, `months`, `hours`, `users`, `screens`, `revisions`, currency symbols/codes).
- When two items in the same category share a unit with different values (e.g., `"2 weeks"` vs `"6 weeks"`), both are demoted to `unclear` (`CONFLICTING_REQUIREMENTS`) and a conflict card (`CONF-n`) with a disambiguating question is created.

#### Stage 5: IMP-2 — Context-Aware Missing Requirement Detection (`server/camrd.js`)
- Uses `TAXONOMY_VERSION = '1.0.0'` in `shared/domainTemplates.js` across 6 domains (`general`, `web`, `mobile`, `software_api`, `design`, `ai_ml`).
- Unions templates for up to 3 detected domains + `general`, deduplicating by `fieldId`.
- Checks `originalRequest` + confirmed items against `exclusionPatterns` (treated as addressed), `presencePatterns` (treated as addressed), and `delegationPatterns` (still a gap, uses narrower delegation question).
- Triages gaps by tier: `essential` → `missingEssentials`; `recommended` → `recommendedConsiderations`; `optional` → omitted.
- **Call 3 (`Call3GapContextSchema`):** Optionally rephrases essential gap questions for the specific project and may add up to 3 non-mandatory `suggestions`.

#### Stage 6: IMP-3 — Intelligent Client Question Prioritisation (`server/icqp.js`)
- Combines questions from `missingEssentials`, `conflicts`, and `unclear` items.
- Scores each question `0–3` across **7 weighted factors**:
  - `scope` (1.4), `deliveryDependency` (1.3), `reworkRisk` (1.3), `acceptance` (1.2), `deadline` (1.2), `budget` (1.1), `implementationUncertainty` (1.0).
  - Conflict questions receive a +2 bonus and are forced to `P0 Critical`.
- **Suppression:** Drops questions whose content is already covered by a confirmed item (token Jaccard ≥ 0.75).
- **Deduplication:** Merges by `fieldId` or Jaccard ≥ 0.75, keeping the higher score and unioning `linkedItemIds`.
- **Cap & Ordering:** Guarantees up to 8 essentials, caps total at **≤ 8 questions**, orders prerequisites before dependents (`dependsOn` → `conditional: true`), and assigns `rank` and `displayId` (`Q-01`..`Q-08`).

#### Stage 7: Deterministic Brief & Checklist Compilation (`server/briefCompiler.js`, `client/src/utils/briefHelpers.js`)
- Compiles `brief` (`overview`, `confirmedRequirements`, `confirmedExclusions`, `needsClarification`, `missingDecisions`, `userDecisions`, `assumptionLedger`), `deliverablesChecklist` (`confirmed` vs `provisional`), and `markdown`.
- Unresolved fields always render as `To be confirmed`.
- `client/src/utils/briefHelpers.js` recomputes the client-ready Markdown brief and checklist live in the browser when the user makes edits or adds Assumption Ledger entries.

### 4.4 AI Provider Layer (`server/aiProvider.js`)
- Supports **Gemini** (`GEMINI_API_KEY`, default model `gemini-3.5-flash-lite`), **Groq** (`GROQ_API_KEY`, default `llama-3.3-70b-versatile`), and **OpenAI** (`OPENAI_API_KEY`, default `gpt-4o-mini`), ordered by `PRIMARY_PROVIDER` (default `gemini`) with a user-selected provider placed first.
- All calls run at `temperature: 0`, JSON-Schema structured output, no tools, no browsing, and `PROVIDER_TIMEOUT_MS` (default 45,000 ms).
- `toGeminiSchema` strips tight JSON Schema bounds (`minLength`, `maxLength`, `minimum`, `maximum`, `minItems`, `maxItems`, `additionalProperties`) for Gemini's FSM compiler while keeping strict Ajv validation on the server.
- Includes 1 schema-repair retry with Ajv error paths, 429/503 retry/model fallback (`gemini-3.5-flash-lite`), secondary provider failover, and automatic degraded rules-only fallback.

### 4.5 Authentication & Optional MongoDB Persistence (`server/auth.js`, `server/db.js`, `server/models.js`)
- **Zero-config fallback:** If `MONGODB_URI` is empty or `NODE_ENV === 'test'`, `server/db.js` falls back to an in-memory store (`memoryUsers`, `memoryBriefs`). A configured but unreachable database fails startup instead of silently losing data. `GET /api/health` reports `storageMode` (`mongodb` | `memory_fallback`) and `persistence` (`mongodb_opt_in` | `memory_opt_in`).
- **Auth (`server/auth.js`):** Password hashing with `bcryptjs`, 7-day JWTs signed with `JWT_SECRET`. Registration validates a real name and standard email and accepts an optional `developer` or `client` role (`developer` default); login can enforce that role and returns `403` on a mismatch. `optionalAuth` attaches a signed-in user to public share requests without blocking anonymous visitors. `requireAccountRole('developer')` protects analysis, provider settings, and brief-scope writes, while `requireAccountRole('client')` protects posting a project request. Ownership is checked separately, so a client can own a project and manage its sharing. Production startup fails without `JWT_SECRET`; development generates a random per-process secret, so sessions do not survive restarts unless you set one. Outside production, `connectDatabase` seeds the demo developer and demo client accounts (`demo@briefready.app` / `demo1234` and `client@briefready.app` / `client1234`) for one-click tester sign-in.
- **Mongoose Models (`server/models.js`):**
  - `UserModel`: `name`, `email` (unique, lowercase), `passwordHash`, `role` (`developer` by default, `client`, plus legacy `user` | `admin`).
  - `BriefRecordModel`: user-scoped (`userId` indexed) project record (`projectTitle`, `rawPrompt`, `projectType`, `projectStatus`, `tags`, `archived`, `versionLabel`, `domains`, `targetDeadline`, `budget`, `definitionOfDone`, `workspaceSettings`, `counts`, `confirmedSummary`, `questions`, `assumptionLedger`, `versions`, share state, `sharedWith` access list, `developerFeedback`).
  - `ClientRequestModel`: user-scoped lightweight project request (`clientName`, `clientEmail`, `projectTitle`, `summary`, `projectType`, `budget`, `timeline`, `status`) kept separate from analysed briefs.

### 4.6 API Endpoints (`server/index.js`)
| Method | Endpoint | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/health` | No | Service status, `providerConfigured`, `storageMode`, `persistence`. |
| `GET` | `/api/example` | JWT | Returns illustrative Hearth & Crumb bakery client request. |
| `POST` | `/api/analyze` | JWT (developer) | Runs the 15-step pipeline and returns `AnalysisResult`. Accepts optional `X-AI-Provider` / `X-AI-Model` and provider-key headers. |
| `POST` | `/api/auth/register` | No | Creates a user account with a `developer` (default) or `client` role and returns `{ token, user }`. |
| `POST` | `/api/auth/login` | No | Authenticates a user, optionally checking the requested role, and returns `{ token, user }`. |
| `GET` | `/api/auth/me` | JWT | Returns current authenticated user profile. |
| `POST` | `/api/settings/models` | JWT | Lists the models available to a Gemini or Groq key. |
| `POST` | `/api/settings/test-provider` | JWT | Validates a user-supplied Gemini or Groq key/model. |
| `POST` | `/api/settings/test-gemini` | JWT | Legacy Gemini-only key validation. |
| `GET` | `/api/briefs` | JWT | Lists up to 50 owned or shared project summaries; supports `q`, `type`, `status`, `shared`, `sort`, `limit`. |
| `POST` | `/api/briefs` | JWT | Saves a versioned project for `req.user.id` (v1). Developers may save analysed scope; clients create a client-owned project with a synthesized client snapshot. |
| `GET` | `/api/briefs/:id` | JWT | Restores a full snapshot and versions for the owner or a `sharedWith` account. |
| `PUT` | `/api/briefs/:id` | JWT (developer) | Appends a revision (developer owner only); `autosave: true` refreshes the live draft in place. |
| `PATCH` | `/api/briefs/:id/meta` | JWT | Updates project details, parameters, or workspace preferences (owner of either role). |
| `GET`, `POST` | `/api/briefs/:id/access` | JWT | Lists or grants shared access by registered email (owner only). |
| `DELETE` | `/api/briefs/:id/access/:targetUserId` | JWT | Revokes a user's shared access (owner only). |
| `GET`, `POST` | `/api/briefs/:id/feedback` | JWT | Lists feedback or adds a note, question, or change request (owner or shared, either role). A change request never edits the brief. |
| `PATCH` | `/api/briefs/:id/feedback/:feedbackId` | JWT | Acknowledges, resolves, or reopens feedback (project owner of either role). |
| `POST` | `/api/briefs/:id/feedback/:feedbackId/replies` | JWT | Either role answers a thread; developers answer clients and clients answer developers (owner or shared). |
| `POST` | `/api/briefs/:id/versions` | JWT | Snapshots the current state as a named current revision. |
| `PATCH` | `/api/briefs/:id/versions/:version` | JWT | Renames, annotates, pins, or unpins a revision. |
| `DELETE` | `/api/briefs/:id/versions/:version` | JWT | Deletes a guarded non-current revision (`400` for the current one). |
| `POST` | `/api/briefs/:id/versions/:version/restore` | JWT | Restores a revision as a new current revision. |
| `POST` | `/api/briefs/:id/share` | JWT | Creates or revokes a sanitized public share link (owner of either role). |
| `GET` | `/api/share/:token` | No | Public, rate-limited, sanitized client view; records signed-in viewers; `404` when revoked. |
| `POST` | `/api/share/:token/responses` | No | Clients submit answers to open questions; stored as pending; sanitized `clientResponses` returned. |
| `PATCH` | `/api/briefs/:id/responses/:responseId` | JWT (developer) | Owner applies or dismisses a pending client reply. |
| `GET` | `/api/client-requests` | No | Public, sanitized board of open client project requests, including aggregate `activeDeveloperCount`. |
| `GET` | `/api/client-requests/mine` | JWT | Requests posted by the signed-in client. |
| `GET` | `/api/client-requests/:id` | No | One public, sanitized client project request (`404` if missing). |
| `POST` | `/api/client-requests` | JWT (client) | Posts a lightweight project request; developers receive `403`. |
| `POST` | `/api/client-requests/:id/start` | JWT (developer) | Starts the caller's own brief from a request; idempotently increments the public active-developer count. |
| `DELETE` | `/api/client-requests/:id` | JWT (client) | Owning client removes their request. |
| `DELETE` | `/api/briefs/:id` | JWT | Deletes a brief owned by `req.user.id` (owner of either role; `404` if not found/not owner). |

### 4.7 Frontend (`client/src/App.jsx` and `client/src/pages/`)

- **Public pages:** Home, sample brief, Client Requests, Documentation, How It Works, account pages, and the read-only public share view.
- **Client requests:** `/requests` shows a public board of lightweight project requests. Clients post title, summary, optional type/budget/timeline and can delete their own; developers browse the board and then build the verified scope in the workspace. **Work on this** copies the client's fields into a locked intake view — title, type, timeline, budget and request text cannot be edited, and the developer can only analyze the request. The board never exposes client emails or user IDs.
- **Workspace:** Review scope, Resolve decisions, and Finalize brief organize the workflow. The source pane highlights quotes in the original message or a saved reply. Analysis streams stage updates from the server. Client accounts see a project-request landing card instead of the analysis form.
- **Private review:** Directly invited clients sign in at `/review/:id` to answer questions and approve the latest eligible named revision. Owners compare the proposed scope changes before applying a reply. Approval records identify the exact version, client, and time. Client review is read-only for scope: inline editing of scope, title, deadline, budget, and definition of done is hidden, and a separate *Request a change* form files feedback that the developer must review.
- **Role-separated dashboards and cross-role windows:** Clients land on `/dashboard` to view owned projects, shared reviews, developer questions they can answer inline, and their requests. Developers keep `/workspace` and `/briefs`. Cross-role views open in separate read-only windows: `/project/:id/developer` and `/project/:id/client`, so neither login inherits the other's identity.
- **Account onboarding and project deletion:** Registration opens a skippable, role-specific spotlight tour with arrows pointing at the relevant workspace and dashboard controls. The floating question-mark help button shows a hover hint and can restart the tour at its workspace introduction; progress remains open across reloads until completed or skipped. Deleting a project from workspace history, saved briefs, or the client dashboard requires entering its exact project name before the owner-only delete request is sent.
- **Public client answering:** `/share/:token` lets any client answer open questions inline with an optional name. Answers appear in the workspace as pending *Client replies*; the owner verifies and applies them (ledger-backed `user_confirmed`) or dismisses them. Answers never promote items to `Confirmed` on their own.
- **Reports:** PDF and editable DOCX share a formal outline covering the executive summary, parameters, scope, deliverables, open decisions, and decision history. Markdown is also available.
- **Accessibility and storage:** Native dialogs and keyboard settings tabs support review without a mouse. Temporary session failures offer a retry. Custom API keys are remembered across reloads only when the user opts in.

### 4.8 Security & Trust Boundaries
- **Browser (Untrusted):** No API keys; escapes all text (no `dangerouslySetInnerHTML`); pre-analysis disclosure.
- **Express Server (Trusted):** Sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and `Content-Security-Policy`; enforces an 8 MB JSON body limit, rate limiting, and never logs request text or echoes input/stack traces on error. Provider failures are reduced to short user-facing degraded-mode reasons; raw HTTP bodies and API-key details stay in server logs. Unknown `/api/*` paths return a JSON `404` instead of the SPA shell.
- **AI Provider (Untrusted Output):** Client text is delimited inside `<CLIENT_REQUEST>` tags; models have zero tools/browsing; outputs are Ajv-validated and gated by deterministic EGRV code.

---

## 5. Repository Structure

```text
.
├── client/
│   ├── index.html
│   ├── vite.config.js               # Dev server :3000, proxies /api -> API port
│   └── src/
│       ├── main.jsx
│       ├── App.jsx                  # Router shell, public and protected routes
│       ├── components/              # Navbar, Footer, project header/settings,
│       │                            # history/version/share/voice UI, 3D hero scene
│       ├── context/AuthContext.jsx  # JWT session state and auth actions
│       ├── hooks/useVoiceBrief.js   # STT with silence timers, TTS, MediaRecorder fallback
│       ├── pages/                   # Home, Documentation, How It Works, Workspace,
│       │                            # Projects, Client Requests, Client Review,
│       │                            # Developer View, Shared Status, Sign In, Register
│       ├── styles/neoBrutalism.css  # Neo-brutalist UI and responsive styles
│       └── utils/                   # Brief compiler, INR budget presets, voice session,
│                                    # history buckets, PDF/DOCX export
├── server/
│   ├── index.js                     # Express app factory, security headers, routes, SPA fallback
│   ├── inputGuard.js                # Ajv input validation, rate limiting, SHA-256 hash, freeze
│   ├── pipeline.js                  # 15-step pipeline orchestrator
│   ├── aiProvider.js                # Gemini, Groq & OpenAI adapters, repair, retry, fallback
│   ├── rulesFallbackExtractor.js    # Deterministic rules-only extractor (degraded mode)
│   ├── verification/egrv.js         # L0 span, L1 polarity, L3 grounding, ambiguity, rule table
│   ├── conflictDetector.js          # Typed quantity conflict detector
│   ├── camrd.js                     # Context-aware missing requirement detection
│   ├── icqp.js                      # 7-factor question scoring, dedupe, suppression, cap <= 8
│   ├── briefCompiler.js             # Deterministic brief, checklist, and Markdown compiler
│   ├── auth.js                      # JWT + bcryptjs auth handlers & requireAuth middleware
│   ├── db.js                        # MongoDB Mongoose connection + in-memory fallback store
│   └── models.js                    # UserModel, BriefRecordModel & ClientRequestModel
├── shared/
│   ├── schemas.js                   # Ajv schemas (API input + Call 1, 2, 3 + project/version)
│   ├── briefState.js                # Four-state recomputation, snapshots, share payloads
│   ├── briefDiff.js                 # Deterministic structured and word-level diffs
│   ├── projectMeta.js               # Project type/status/tag and version-tag helpers
│   ├── voiceIntentParser.js         # Offline command parsing and spoken summaries
│   ├── domainTemplates.js           # TAXONOMY_VERSION 1.0.0 checklists & ICQP weights
│   ├── reasonCodes.js               # Status, category, domain, shape, delivery, reason enums
│   └── lexicons.js                  # Negation, condition, optionality, quantifier, vague lexicons
├── tests/
│   ├── pipeline.test.js             # Verification, gaps/questions, API E2E, providers, exports
│   ├── auth_projects.test.js        # Accounts/roles, projects, revisions, sharing and access
│   ├── client_collaboration.test.js # Client requests, frozen sources, answers, review, feedback
│   └── ui.test.js                   # Protected routes, request board, voice intents, diffs, budgets
├── docs/
│   ├── API.md
│   ├── ARCHITECTURE.md
│   └── Context.md                   # This file
├── .env.example
├── CHANGELOG.md
├── IMPLEMENTATION_PLAN.md
├── package.json
├── server.js                        # Vercel Express entry point
├── vercel.json                      # Vercel build/function/SPA config
├── vitest.config.js
├── LICENSE.md
└── README.md
```

---

## 6. Environment Variables, Setup & Commands

### Prerequisites
- Node.js 18 or newer (Node 20+ recommended).
- npm 9 or newer.
- Optional: a Gemini, Groq or OpenAI API key.
- Optional: a MongoDB Atlas connection string.

### Local setup
```bash
git clone https://github.com/atharvrahate296/BriefReady.git
cd BriefReady
npm install
cp .env.example .env
```

On Windows PowerShell, use `Copy-Item .env.example .env`.

### Environment Variables (`.env.example`)
| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `PORT` | `3001` | Express port. `API_PORT` overrides it. |
| `API_PORT` | `PORT` or `3001` | Explicit API port. |
| `VITE_PORT` | `3000` | Vite UI port; must differ from the API port. |
| `NODE_ENV` | — | Environment label. |
| `JWT_SECRET` | Random in development | Session signing secret; must be stable in production. |
| `PRIMARY_PROVIDER` | `gemini` | `gemini` or `groq`; other configured providers become fallbacks. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | — / `gemini-3.5-flash-lite` | Enables the Gemini adapter. |
| `GROQ_API_KEY`, `GROQ_MODEL` | — / `llama-3.3-70b-versatile` | Enables the Groq adapter. |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | — / `gpt-4o-mini` | Enables the OpenAI adapter. |
| `MONGODB_URI`, `MONGODB_DB_NAME` | — / `briefready` | MongoDB Atlas connection; empty uses the in-memory store outside production. |
| `MAX_REQUEST_CHARS` | `25000` | Maximum accepted request length. |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Rate-limit window. |
| `RATE_LIMIT_MAX_REQUESTS` | `30` | Analyses allowed per IP per window. |
| `PROVIDER_TIMEOUT_MS` | `25000` | Timeout for one provider call. |

At least one provider key enables AI-verified mode. With no key, the app runs in deterministic rules-only mode and never marks an item as confirmed. `JWT_SECRET` is enforced in production, and a configured but unreachable MongoDB instance stops startup instead of silently losing data.

### Scripts (`package.json`)
- `npm run dev` — Runs the API and Vite development server together.
- `npm run dev:server` / `npm run dev:client` — Run the backend or frontend individually.
- `npm run build` — Builds the React SPA into `client/dist`.
- `npm start` — Starts Express and serves the API plus the built UI.
- `npm test` — Runs the Vitest suite once.
- `npm run test:watch` — Runs tests in watch mode.

### Local URLs
- Web UI: `http://localhost:3000` (or `VITE_PORT`).
- API: `http://localhost:3001` (or `API_PORT` / `PORT`).
- Health check: `http://localhost:<API_PORT>/api/health`.

### Production build
```bash
npm run build
npm start
```

Open `http://localhost:<PORT>`. Express serves the API and the single-page app from one process.

### Deployment on Vercel
1. Import the repository at `vercel.com/new`.
2. Keep the root directory at the repository root.
3. Set `NODE_ENV=production`, `JWT_SECRET`, `MONGODB_URI`, `MONGODB_DB_NAME` and a provider key.
4. Deploy, then check both `/api/health` and `/`.
5. Keep the Output Directory unset; `vercel.json` is the source of truth.

MongoDB is required in production. Do not add secrets with a `VITE_` prefix because those values are exposed to the browser.

### Current Test Status
The latest verification passed all 20 tests across four files, covering the analysis pipeline, accounts and projects, client collaboration and role boundaries, and the main client-side helpers.



---

## 7. What Is Next to Be Done

### Completed
- JWT authentication, MongoDB/in-memory persistence, saved briefs, and frontend auth routes are implemented and documented across `README.md`, `docs/API.md`, `docs/ARCHITECTURE.md`, and this file.
- Project management and per-project version control (metadata, filters, named/pinned/restored revisions) are implemented alongside voice guidance, sharing, versioning, and exports.
- Role boundaries are enforced server-side: clients answer questions and post lightweight project requests, and developers run analysis and edit brief scope. Ownership is separate from role, so a client can own, share, and delete a project without gaining scope-edit rights.
- The public `/requests` board and `ClientRequestModel` let clients describe what they want built without exposing emails or user IDs to developers. Developers start their own brief with **Work on this**, and each card shows an aggregate active-developer count.
- Client review is enforced read-only for scope: clients answer dedicated questions, approve a version, file separate change requests, and reply in developer threads; inline scope/parameter editing and brief-scope mutations remain developer-only.
- Provider failures are abstracted for users: raw HTTP bodies and API-key fragments never appear in the workspace, and unknown API paths return JSON `404`.
- The semantic action palette is restored (yellow primary, green save, blue share, coral feedback) while keeping the latest layout and components.
- `JWT_SECRET` is documented in `.env.example` and enforced in production.

### Current Priorities
1. **70-Item Synthetic Benchmark & Evaluation Harness:**
   - Author/label 70 synthetic requests across the 10 test categories (clear, vague, missing budget, missing deadline, conditional, exclusions, conflicts, prompt injection, multi-deliverable, non-project).
   - Add automated evaluation scripts comparing BriefReady against a single-prompt baseline on `UCRR` (target `0.00`), `EQVR` (target `>= 0.95`), `SESR` (target `>= 0.90`), `FCR` (target `<= 0.05`), CAMRD precision/recall, and ICQP relevance/duplication/suppression.
2. **Moderated UAT & Accessibility Audit:**
   - Run moderated UAT (`n = 8`) measuring task completion, handover read-through, and Assumption Ledger traceability (`1.00` target).
   - Audit UI to WCAG 2.2 AA (keyboard navigation, `aria-live` announcements, 200% zoom reflow, contrast).
3. **Deployment:**
   - Deploy the single Node service to Render or Railway with `MONGODB_URI`, `JWT_SECRET`, and `GEMINI_API_KEY` / `OPENAI_API_KEY` configured.

### Post-Launch Roadmap (`README.md`)
4. **Product & Platform Enhancements:**
   - Shared (Redis) rate limiting for multi-instance deployments.
   - Optional multi-language cue lexicons in `shared/lexicons.js`.
   - Pluggable AI provider adapters beyond Gemini, Groq, and OpenAI.
