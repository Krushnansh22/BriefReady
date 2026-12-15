# BriefReady

**Turn messy client messages into clear project scope.**

[Open the live BriefReady app](https://briefready-two-gold.vercel.app/)

BriefReady is an evidence-grounded AI requirement intelligence system. Paste one client project request and get back an editable **draft brief**, a **deliverables checklist**, and a short list of **prioritised client questions** — where every line marked *confirmed* is backed by a verbatim quotation from the client's own words.

Open the read-only sample at `/sample` to see a brief and its evidence without signing in.

<p>
  <img alt="Node.js" src="https://img.shields.io/badge/node-%3E%3D18-339933?logo=node.js&logoColor=white" />
  <img alt="React" src="https://img.shields.io/badge/react-19-61DAFB?logo=react&logoColor=black" />
  <img alt="Express" src="https://img.shields.io/badge/express-4-000000?logo=express&logoColor=white" />
  <img alt="Tests" src="https://img.shields.io/badge/tests-vitest-6E9F18?logo=vitest&logoColor=white" />
  <img alt="License" src="https://img.shields.io/badge/license-MIT-blue.svg" />
</p>

---

## Table of contents

- [The problem](#the-problem)
- [What BriefReady does](#what-briefready-does)
- [Reviewing a brief with a client](#reviewing-a-brief-with-a-client)
  - [For clients](#for-clients)
- [The four states](#the-four-states)
- [Core guarantees](#core-guarantees)
- [Feature highlights](#feature-highlights)
- [How it works](#how-it-works)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Getting started](#getting-started)
- [Environment variables](#environment-variables)
- [Available scripts](#available-scripts)
- [API at a glance](#api-at-a-glance)
- [Privacy, security, and trust boundaries](#privacy-security-and-trust-boundaries)
- [Testing](#testing)
- [Known limitations](#known-limitations)
- [Roadmap](#roadmap)
- [Deploy on Vercel](#deploy-on-vercel)
- [Documentation](#documentation)
- [Team](#team)
- [License](#license)

---

## The problem

Client requirements arrive as a paragraph in an email or a rushed chat message:

> "We need a modern website built quickly for our bakery. We definitely need Home, Menu, and Contact pages with a contact form. We do not need a blog or online payments right now. Our designer will send the logo by Friday, and we want to launch by 15 March if all copy is ready on time."

Hidden inside that message are confirmed deliverables, explicit exclusions, a conditional deadline, a client-side dependency, two missing budget decisions, and the vague words *modern* and *quickly*. Most tools summarise this text and quietly fill the gaps with assumptions. The freelancer then quotes the wrong scope and discovers the gap weeks later.

BriefReady's job is to **separate what the client confirmed, what they said vaguely, and what they never decided** — and to keep that separation visible all the way into the final brief.

## What BriefReady does

| Stage | Output |
| :--- | :--- |
| **Understand** | Detects the project domain(s), project shape, and delivery model, then extracts candidate requirements with exact character offsets. |
| **Verify** | Runs every candidate through a layered set of deterministic and semantic evidence gates. Anything unverified is demoted, never promoted. |
| **Classify** | Sorts every item into `Confirmed`, `Unclear`, `Missing`, or `User-confirmed`, each with a machine-readable reason code. |
| **Decide** | Finds essential decisions the client never made and ranks the questions worth asking, capped at 8. |
| **Deliver** | Compiles a deterministic brief, a deliverables checklist, and copy-ready client questions. |

## Reviewing a brief with a client

1. In **Workspace**, paste a client message and select **Analyze Request**. **Review scope** opens on items needing review. Use **Show in request** to inspect the original wording or a follow-up quote.
2. In **Resolve decisions**, copy the ranked questions, record a team decision, or check a client reply.
3. To collect answers in BriefReady, open **Share brief**, grant direct access by registered client email, and copy the **Private client review** link. Public status links remain read-only and can be previewed before sharing.
4. Open an answer from **Client review and approvals**, check the evidence, and review the proposed scope changes before applying them to the draft.
5. When open decisions are resolved, save a named version from **Named versions and history**. The invited client can approve that version. The record includes their name, the version, and the time.
6. In **Finalize brief**, download a PDF or editable Word report with an executive summary, evidence, deliverables, open questions, and decision history.

### For clients

Clients never edit a developer's brief. A client account can:

1. Post a plain-language project request from **Client Requests** (`/requests`), including an optional type, budget, and timeline. Developers browse the public, sanitized board, see how many developers are active on each request, and can start their own brief with **Work on this**.
2. Open a private review link (`/review/:id`) or a public share link (`/share/:token`) to answer only the dedicated open questions.
3. Approve a named version once its open decisions are resolved.
4. Submit a separate **Request a change** note. It goes to the developer for review as feedback and never edits scope, confirmed requirements, deadline, budget, or definition of done.

Client answers stay `pending` until the developer verifies them, and nothing a client submits can promote an item to `Confirmed` on its own.

## The four states

| State | Meaning | How it is produced |
| :--- | :--- | :--- |
| **Confirmed** | The client explicitly stated this, and the statement passed all verification gates. | Only by the deterministic rule table. |
| **Unclear** | It was mentioned, but it is vague, conditional, optional, contradicted, ungrounded, or unverified. | Any failed gate demotes the item here. |
| **Missing** | An essential decision that appears nowhere in the request. | Domain checklist absence detection (CAMRD). Always labelled *Not stated by client*. |
| **User-confirmed** | You edited or accepted something yourself. | Human edits are recorded in the Assumption Ledger and never inherit client authority. |

Every status is shown with an **icon + text label + colour**, so meaning never depends on colour alone.

## Core guarantees

These invariants are enforced by deterministic code, not by prompt wording:

1. **No `Confirmed` item without verified evidence.** The quotation must resolve to a real span of the original request and pass all gates.
2. **No `Confirmed` item contradicted by a negation or condition.** Exclusions become confirmed exclusions; conditions keep their condition.
3. **No system text inside a client quotation.** A `Client wrote:` block only ever renders a verbatim substring of `originalRequest`.
4. **No `Missing` item attributed to the client.** Missing items are labelled `Not stated by client`.
5. **A user edit never inherits client authority.** Edits become `User-confirmed` with `Edited by you` / `You added`.
6. **Insufficient evidence always resolves to `Unclear`.** Every gate can only demote an item, never promote it.
7. **Public links never leak private state.** A shared status page exposes only sanitized client-facing fields — no owner ID, email, token, API key, or raw provider response — and revocation makes the link return `404`.
8. **Voice never bypasses verification.** Dictated or read-aloud updates follow the same ledger path as typed edits and remain `User-confirmed`.

## Feature highlights

- **Evidence-first extraction** — each requirement carries a verbatim quote and UTF-16 start/end offsets.
- **Four-layer verification (EGRV)** — span resolution, polarity/condition analysis, an isolated adversarial semantic check, and numeric/actor grounding.
- **Deterministic rule table** — the model can propose, but only code can confirm.
- **Context-aware gap detection (CAMRD)** — versioned checklists for web, mobile, API/software, design, AI/ML, and general projects.
- **Question prioritisation (ICQP)** — seven weighted factors, deduplication, suppression of already-answered questions, dependency ordering, and a hard cap of 8.
- **Conflict detection** — catches contradictory quantities (for example "2 weeks" vs "6 weeks") within the same requirement category.
- **Deterministic brief compiler** — confirmed items only; unresolved fields render as `To be confirmed`.
- **Assumption Ledger** — every human decision requires a reason and is timestamped and traceable.
- **One-click evidence highlighting** — jump from a claim to the exact sentence in the original request.
- **Copy-ready output** — clean Markdown/plain text for the brief, checklist, and client questions, with a selectable fallback if clipboard access is denied.
- **Privacy controls** — analyses stay in the active browser tab until a signed-in user keeps them: autosave (on by default, toggleable) stores the workspace in that user's own history, and saved briefs are user-scoped in MongoDB.
- **Graceful degradation** — if AI providers fail, the app falls back to a deterministic rules-only mode and says so in plain language. Provider HTTP errors and API-key details stay in server logs and are never rendered in the workspace.
- **Developer-first accounts** — JWT sign-in, user-scoped saved briefs, optional per-request Gemini or Groq keys, and Client or Developer account roles chosen at registration and sign-in. Developer is the default role; only developers create analysed briefs. Clients are external reviewers who answer questions and post a short project request for developers to browse.
- **Real identity and standard email checks** — registration requires a real name and a standard email address; sign-in can optionally enforce the account's role.
- **Frictionless demo sign-in** — `/signin` shows seeded developer and client credentials in separate cards, each with one-click sign-in and a fill-credentials helper for judges and testers.
- **Strict session isolation** — signing out clears resume hints, tab drafts, workspace autosave flags, and opt-in drafts so one account never inherits another's workspace.
- **Chat-style workspace history** — every analysis is autosaved as one live draft revision; a searchable history drawer and the Projects page group work by recency, show open/confirmed counts, and resume any past project exactly where it left off.
- **Project management** — each brief becomes a project with a name, type (Website, Mobile App, UI/UX Design, API/Backend, AI/ML, General), status, tags, and a readable version tag; rename, re-type, tag, archive, or delete from one consistent menu.
- **Per-project version control** — save the current state as a named version, rename or annotate it, pin it, restore it as a new revision, and delete guarded non-current revisions while deterministic diffs keep the audit trail intact.
- **Search and filters** — find projects by name, request text, tag, project type, status, or version; search sits above the resume card so the library stays fast to scan.
- **Voice-enabled guidance** — hands-free read-back of open work, dictated field updates, and spoken question walkthroughs; a 7-second no-speech or post-speech silence window stops listening once, delivers the transcript once, logs every change to the Assumption Ledger, and never grants client authority.
- **Transparent client sharing** — a revocable `/share/:token` status page with QR handoff, verified client quotes, team decisions, remaining questions, and a version diff. Links expose only sanitized client-facing fields.
- **Client question answering** — clients type answers to open questions directly on the share page. Answers arrive in the workspace as pending *Client replies*; the developer verifies and applies them to the Assumption Ledger or dismisses them. Nothing is promoted to `Confirmed` automatically.
- **Client request board** — clients post a short project request from `/requests`; developers browse a public, sanitized board and then create the verified scope in their own workspace. Client accounts cannot create analysed briefs.
- **Start work from a request** — a developer selects **Work on this** on a public request. The request becomes `in_progress`, its card shows an aggregate active-developer count, and the workspace opens prefilled with the client's title and summary for that developer's own saved brief. Starting twice does not double-count; developer identities stay private.
- **Read-only client review** — shared clients can answer dedicated questions, approve a named version, and send a separate *Request a change* note. Inline editing of scope, title, deadline, budget, and definition of done is hidden and server writes remain developer-only, so a client review can never silently rewrite confirmed scope.
- **Shared access list** — signed-in people who open a share link are recorded with name, email, and role; owners can also grant or revoke access directly by registered email.
- **Developer view and feedback** — a dedicated `/project/:id/developer` view for owners and shared reviewers, with text or voice-transcribed change suggestions and owner-side acknowledge/resolve controls.
- **Workspace preferences** — project parameters (deadline, budget, definition of done) and workspace settings (allow suggestions, allow voice feedback, default view) are editable from a tabbed settings dialog.
- **Formal project reports** — PDF and DOCX use a shared outline with numbered sections, page numbers, client evidence, and team decisions. Markdown uses the same brief data.
- **Live guided questioning** — answering a question suppresses and re-ranks the remaining list immediately; budget questions offer Indian-rupee ranges with a custom amount, and pasted client follow-ups are re-checked only against the new text.
- **Version history and exports** — each save creates a new revision with a deterministic diff; the brief, checklist, question sheet, and ledger export as formal PDF, DOCX, or Markdown entirely in the browser.
- **Refresh resilience** — the active tab restores its draft from `sessionStorage`. Saved projects can be reopened from Projects.
- **Responsive workspace** — three focused review stages and a collapsible source pane on desktop and mobile.

## How it works

```
Browser (React 19 + Vite)
   │  POST /api/analyze  { requestText } + Bearer JWT
   ▼
Express API (server/index.js)
   │
   ├─ inputGuard ......... rate limit · length · control characters · SHA-256 hash
   │
   ├─ pipeline.js
   │    ├─ Call 1 ....... context + candidate extraction        (Gemini / Groq / OpenAI)
   │    ├─ EGRV ......... L0 span → L1 polarity → L2 semantic → L3 grounding
   │    │                  (L2 is a second, isolated model call)
   │    ├─ rule table ... four-state classification + reason codes
   │    ├─ CAMRD ........ missing-requirement detection
   │    ├─ Call 3 ....... optional rephrasing of gap questions   (Gemini / Groq / OpenAI)
   │    ├─ ICQP ......... scoring, dedupe, suppression, ranking
   │    └─ compiler ..... brief + deliverables checklist + Markdown
   │
   └─ serves client/dist in production
```

A normal analysis performs **3 logical model calls**: extraction, adversarial verification, and gap contextualisation. Each call can be retried once for schema repair and failed over to a second provider if both keys are configured, so the worst case uses more network attempts. If no provider is available or all calls fail, the pipeline switches to **degraded rules-only mode** and confirms nothing.

### Verification gates

| Gate | Layer | What it checks | Result on failure |
| :--- | :--- | :--- | :--- |
| **A** | Schema and range | Strict Ajv validation, closed enums, `0 ≤ start < end ≤ length`, quote length ≥ 4. | Repair once, then fall back; never coerce. |
| **B** | L0 — span resolution | Exact offset match → document-wide exact match → whitespace/Unicode-normalised match → token-anchored fuzzy match (Jaccard ≥ 0.90, ≥ 6 tokens, sentence-aligned). | `UNLOCATED` → `Unclear`; the quote is hidden. |
| **C** | L1 — polarity and modality | Deterministic lexicons for negation, conditions, optionality, and quantifiers. | `NEGATED_OR_QUALIFIED` / `OPTIONAL_FEATURE` → `Unclear`. |
| **D** | L2 — semantic entailment | An isolated model call sees only the quote and the claim. It must answer `entails` with **zero** added content. | `PARTIAL_SUPPORT` / `CONTRADICTED_BY_QUOTE` / `UNSUPPORTED_BY_QUOTE` → `Unclear`. |
| **E** | L3 — grounding | Numbers, dates, actors, and deliverable nouns in the claim must appear in the quote or a small reviewed synonym table. | `MISSING_GROUNDING` → `Unclear`. |
| **F** | Ambiguity | Vague qualifiers such as *modern*, *simple*, *ASAP*, *scalable*, or *etc.* | `AMBIGUOUS_QUALIFIER` → `Unclear`, with an actionable prompt. |

L2 is never shown the original request, only the verified quotation — so it cannot be talked into confirming invented scope.

### The three technical improvements

| ID | Name | Purpose |
| :--- | :--- | :--- |
| **IMP-1** | Evidence-Grounded Requirement Verification (EGRV) | Guarantees every confirmation is traceable to real client text through independent deterministic and semantic layers. |
| **IMP-2** | Context-Aware Missing Requirement Detection (CAMRD) | Selects the right domain checklists, respects explicit exclusions and delegation, and triages gaps into essential/recommended/optional. |
| **IMP-3** | Intelligent Client Question Prioritisation (ICQP) | Ranks only the questions that change scope, cost, or delivery, removes duplicates and already-answered questions, and caps the list at 8. |

## Tech stack

| Layer | Technology | Why |
| :--- | :--- | :--- |
| Frontend | React 19, Vite, react-router-dom, lucide-react, react-speech-recognition, easy-speech, compromise, qrcode.react | Routed marketing and workspace UI, offline voice command parsing, read-aloud, and CSP-safe QR handoff. |
| Styling | Plain CSS (neo-brutalist design system) | Zero build complexity; status always encoded by icon + label + colour. |
| Backend | Node.js, Express 4 | Single deployable service that keeps API keys server-side. |
| Auth & persistence | JWT (`jsonwebtoken`), `bcryptjs`, MongoDB via Mongoose | User-scoped sessions and opt-in saved briefs, with an in-memory fallback for development. |
| Validation | Ajv + JSON Schema | Strict validation at both the AI boundary and the HTTP boundary. |
| AI providers | Google Gemini, Groq, and/or OpenAI | JSON-schema structured output at `temperature: 0`, no tools, no browsing. |
| Exports | `jspdf`, `docx`, `diff` | Deterministic client-side PDF and Word reports plus word-level revision diffs. |
| Testing | Vitest, Supertest, Testing Library, jsdom | Unit, invariant, pipeline, API, auth, voice-intent, diff, share, and UI tests. |

## Project structure

```
.
├── client/                     React single-page application
│   ├── index.html
│   ├── vite.config.js          Dev server on :3000, proxies /api → :3001
│   └── src/
│       ├── main.jsx
│       ├── App.jsx             Router shell and protected routes
│       ├── components/         Navbar, Footer, modals, 3D hero scene,
│       │                       project header/settings, developer feedback,
│       │                       voice walkthrough bar, share/version/follow-up/history drawers
│       ├── context/            AuthContext (JWT session state and roles)
│       ├── hooks/              useVoiceBrief (STT, TTS, MediaRecorder fallback)
│       ├── pages/              Home, Documentation, How It Works, Workspace,
│       │                       Projects, Client Requests, Sample, Client Review,
│       │                       Developer View, Shared Status, Sign In, Register
│       ├── utils/
│       │   ├── briefHelpers.js Client-side brief compiler and copy formatters
│       │   ├── budget.js       INR budget ranges and custom-amount formatting
│       │   ├── historyGroups.js Deterministic recency buckets and timestamps
│       │   ├── voiceSession.js Framework-free silence/no-speech session tracker
│       │   ├── reportContent.js Shared descriptive report model and prose
│       │   └── exportBrief.js  Browser-based PDF and DOCX rendering
│       └── styles/
│           └── neoBrutalism.css
│
├── server/                     Express API and deterministic core
│   ├── index.js                App factory, routes, security headers, static serving
│   ├── inputGuard.js           Validation, rate limiting, hashing, input freeze
│   ├── pipeline.js             15-step orchestration
│   ├── recheckEngine.js        Incremental follow-up re-check over new reply text
│   ├── aiProvider.js           Gemini/Groq/OpenAI adapters, repair, retry, fallback
│   ├── rulesFallbackExtractor.js Degraded-mode sentence extractor
│   ├── verification/
│   │   └── egrv.js             L0/L1/L3 checks, ambiguity detection, rule table
│   ├── camrd.js                Context-aware missing-requirement detection
│   ├── icqp.js                 Question scoring and prioritisation
│   ├── conflictDetector.js     Quantity conflict detection
│   ├── briefCompiler.js        Deterministic brief and checklist compiler
│   ├── auth.js                 Register/login handlers and JWT middleware
│   ├── db.js                   MongoDB connection with in-memory fallback,
│   │                           filtered library queries, revisions, share tokens
│   └── models.js               Mongoose User, BriefRecord, and ClientRequest schemas
│
├── shared/                     Code shared by client, server, and tests
│   ├── schemas.js              Ajv schemas for every AI call and API input
│   ├── briefState.js           Four-state recomputation, snapshots, share payloads
│   ├── briefDiff.js            Deterministic structured + word-level version diffing
│   ├── projectMeta.js          Project type/status/tag, title, and version-tag helpers
│   ├── authRules.js            Role, real-name, and email validation rules
│   ├── voiceIntentParser.js    Offline command parsing and spoken status summaries
│   ├── domainTemplates.js      Versioned domain checklists and ICQP weights
│   ├── reasonCodes.js          Status, category, domain, and reason enums
│   └── lexicons.js             Negation, condition, optionality, vagueness lexicons
│
├── tests/                      Vitest + Supertest suites
│   ├── api.test.js
│   ├── auth_briefs.test.js
│   ├── auth_ui.test.js
│   ├── budget.test.js
│   ├── egrv.test.js
│   ├── history.test.js
│   ├── camrd_icqp.test.js
│   ├── projects_versions.test.js
│   ├── access_feedback_roles.test.js
│   ├── client_responses.test.js
│   ├── client_review.test.js
│   ├── client_requests.test.js
│   ├── client_requests_ui.test.js
│   ├── degraded_reason.test.js
│   ├── groq_provider.test.js
│   ├── report_export.test.js
│   └── voice_version_share.test.js
│
├── docs/                       Extended documentation
│   ├── ARCHITECTURE.md
│   ├── API.md
│   └── Context.md
│
├── .env.example
├── CHANGELOG.md                One-line summary of every shipped feature and fix
├── IMPLEMENTATION_PLAN.md       Feature update implementation blueprint
├── package.json
├── server.js                   Vercel entry point (exports the Express app)
├── vercel.json                 Vercel build, function, and SPA rewrite config
├── vitest.config.js
├── LICENSE.md
└── README.md
```

## Getting started

### Prerequisites

- **Node.js 18 or newer** (Node 20+ recommended; developed on Node 22)
- **npm 9 or newer**
- Optional: a **Gemini**, **Groq**, and/or **OpenAI** API key for AI-verified mode

> No API key? Continue anyway. BriefReady runs in **degraded rules-only mode**: the full UI, gap detection, prioritisation, brief, and checklist all work, but nothing is marked `Confirmed`. That behaviour is intentional and is exercised by the test suite.

### 1. Clone and install

```bash
git clone https://github.com/atharvrahate296/BriefReady.git
cd BriefReady
npm install
```

### 2. Create your `.env`

```bash
# macOS / Linux
cp .env.example .env

# Windows (PowerShell)
Copy-Item .env.example .env
```

A minimal development configuration:

```env
PORT=3001
VITE_PORT=3000
NODE_ENV=development
JWT_SECRET=replace-with-a-long-random-secret

PRIMARY_PROVIDER=gemini
GEMINI_API_KEY=your-gemini-key-here
GEMINI_MODEL=gemini-3.5-flash-lite
# Optional second provider
GROQ_API_KEY=
GROQ_MODEL=llama-3.3-70b-versatile

# MongoDB Atlas — Connect -> Drivers -> Node.js
MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/briefready?retryWrites=true&w=majority
MONGODB_DB_NAME=briefready
```

> **MongoDB is required for production.** In development, an empty `MONGODB_URI` enables the in-memory store; if a configured MongoDB connection fails, the API stops instead of pretending data was persisted. `GET /api/health` reports the active storage mode.

> **Ports:** Vite proxies `/api` to `API_PORT`, or `PORT` when `API_PORT` is unset. The UI defaults to port **3000**, except it uses **3001** when the API is configured on **3000**. Set `VITE_PORT` to choose another UI port; the two ports must differ.

### 3. Run in development

```bash
npm run dev
```

| Service | URL |
| :--- | :--- |
| Web UI (Vite) | http://localhost:3000 (or `VITE_PORT`) |
| API (Express) | http://localhost:3001 (or `API_PORT` / `PORT`) |
| Health check | `http://localhost:<API_PORT>/api/health` |

`npm run dev` starts both processes with colour-coded logs (`API` in cyan, `UI` in yellow). Edit files and both sides reload automatically.

### 4. Build and run for production

```bash
npm run build     # builds client/dist
npm start         # serves the API and the built UI from one Node process
```

Open `http://localhost:<PORT>` (default `3001` if `PORT` is unset). The Express server exposes the SPA for every non-`/api` route, so client-side navigation works on refresh.

### 5. Verify the installation

```bash
curl http://localhost:3001/api/health
```

```json
{ "status": "ok", "providerConfigured": true, "storageMode": "mongodb", "persistence": "mongodb_opt_in" }
```

If `providerConfigured` is `false`, the app will still run, but only in degraded mode.

## Environment variables

Set the required production variables (`JWT_SECRET` and `MONGODB_URI`); other values use the defaults below.

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `3001` | HTTP port for Express; `API_PORT` overrides it. |
| `API_PORT` | `PORT` or `3001` | Explicit API port when you want to keep `PORT` for a deployment platform. |
| `VITE_PORT` | `3000` (or `3001` when API uses `3000`) | Vite UI port; must differ from the API port. |
| `NODE_ENV` | — | Informational environment label. |
| `JWT_SECRET` | random per process in development | Secret used to sign sessions; set a stable long random value to preserve sessions across restarts and always set it in production. |
| `PRIMARY_PROVIDER` | `gemini` | `gemini` or `groq`. Determines provider order; the other configured provider becomes the fallback. |
| `GEMINI_API_KEY` | — | Enables the Gemini adapter. |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Gemini model ID. Must support JSON-schema structured output. |
| `GROQ_API_KEY` | — | Enables the Groq adapter. |
| `GROQ_MODEL` | `llama-3.3-70b-versatile` | Groq model ID. Must support JSON object output. |
| `OPENAI_API_KEY` | — | Enables the OpenAI adapter. |
| `OPENAI_MODEL` | `gpt-4o-mini` | OpenAI model ID. Must support JSON-schema structured output. |
| `MAX_REQUEST_CHARS` | `25000` | Maximum accepted request length. |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Rate-limit window in milliseconds. |
| `RATE_LIMIT_MAX_REQUESTS` | `30` | Maximum analyses per IP per window. |
| `PROVIDER_TIMEOUT_MS` | `25000` | Hard timeout for a single provider call. |
| `MONGODB_URI` | — | MongoDB Atlas connection string (`mongodb+srv://...`). Empty uses memory in development; a configured but unreachable database prevents startup. Required in production. |
| `MONGODB_DB_NAME` | `briefready` | Database name used only when `MONGODB_URI` does not already include one in its path. |

> **Note:** the API input schema in `shared/schemas.js` also declares a 25,000-character maximum. If you raise `MAX_REQUEST_CHARS`, update that schema too.

At least one provider key enables **AI-verified mode**. With multiple provider keys set, the other configured providers are used automatically if the selected one fails.

## Available scripts

| Script | What it does |
| :--- | :--- |
| `npm run dev` | Runs the API and Vite dev server together. |
| `npm run dev:server` | Runs only the API with `node --watch`. |
| `npm run dev:client` | Runs only the Vite dev server. |
| `npm run build` | Builds the production client into `client/dist`. |
| `npm start` | Starts the Express server (serves the built client if present). |
| `npm test` | Runs the full Vitest suite once. |
| `npm run test:watch` | Runs tests in watch mode. |

## API at a glance

| Method | Endpoint | Purpose |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Public service status and active storage mode. |
| `POST` | `/api/auth/register`, `/api/auth/login` | Create an account or sign in; returns a JWT and safe user profile. |
| `GET` | `/api/auth/me` | Returns the signed-in user. Requires a Bearer JWT. |
| `GET` | `/api/example` | Returns the sample request. Requires a Bearer JWT. |
| `POST` | `/api/analyze` | Runs analysis. Requires a Bearer JWT. |
| `POST` | `/api/settings/models` | Lists every model a supplied Gemini or Groq key can access. Requires a Bearer JWT. |
| `POST` | `/api/settings/test-provider` | Tests a user-supplied Gemini or Groq API key/model. Requires a Bearer JWT. |
| `POST` | `/api/settings/test-gemini` | Legacy Gemini-only key test. Requires a Bearer JWT. |
| `GET`, `POST` | `/api/briefs` | List up to 50 owner-scoped project summaries (newest first) or create a versioned project. Supports `q`, `type`, `status`, `shared`, `sort`, and `limit`. Requires a Bearer JWT. |
| `GET`, `PUT` | `/api/briefs/:id` | Restore or update a saved project revision (owner-scoped); `autosave: true` refreshes the live draft. Requires a Bearer JWT. |
| `PATCH` | `/api/briefs/:id/meta` | Rename a project or change its type, status, tags, or archive state. Requires a Bearer JWT. |
| `POST` | `/api/briefs/:id/versions` | Save the current project state as a named revision. Requires a Bearer JWT. |
| `PATCH` | `/api/briefs/:id/versions/:version` | Rename, annotate, pin, or unpin a revision. Requires a Bearer JWT. |
| `DELETE` | `/api/briefs/:id/versions/:version` | Delete a guarded non-current revision. Requires a Bearer JWT. |
| `POST` | `/api/briefs/:id/versions/:version/restore` | Restore a revision as a new current revision. Requires a Bearer JWT. |
| `POST` | `/api/briefs/:id/share` | Create/regenerate or revoke a public share link (owner-scoped). Requires a Bearer JWT. |
| `GET` | `/api/briefs/:id/share-preview` | Owner-only preview of the saved public view. |
| `GET`, `POST` | `/api/briefs/:id/feedback` | List feedback or add a suggestion. Shared clients use the same route for *Request a change* notes. Requires a Bearer JWT. |
| `PATCH` | `/api/briefs/:id/feedback/:feedbackId` | Owner acknowledges, resolves, or reopens a feedback entry. Requires a Bearer JWT. |
| `GET`, `POST` | `/api/briefs/:id/client-review` | Owner and directly invited clients can read the review. Invited clients submit replies and version approvals. |
| `GET` | `/api/share/:token` | Public, rate-limited, sanitized client status view; returns `404` when revoked. |
| `POST` | `/api/share/:token/responses` | Clients submit answers to open questions; stored as pending and returned in the sanitized share payload. No auth required. |
| `GET` | `/api/client-requests` | Public, sanitized board of open client project requests. No auth required. |
| `GET`, `POST` | `/api/client-requests` (`/mine` for the caller's list) | Clients post a short project request; the public board never exposes emails or user IDs. Posting requires a client Bearer JWT. |
| `POST` | `/api/client-requests/:id/start` | A developer starts their own brief from a public request; idempotently increments the public active-developer count. Requires a developer Bearer JWT. |
| `DELETE` | `/api/client-requests/:id` | The owning client removes their project request. |
| `PATCH` | `/api/briefs/:id/responses/:responseId` | Owner verifies and applies or dismisses a pending client answer. Requires a Bearer JWT. |
| `POST` | `/api/analyze/recheck` | Re-checks only a pasted client reply and merges verified new items. Requires a Bearer JWT. |
| `POST` | `/api/voice/transcribe` | Optional server speech-to-text fallback when Web Speech is unavailable. Requires a Bearer JWT. |
| `DELETE` | `/api/briefs/:id` | Delete one of the signed-in user's saved briefs. Requires a Bearer JWT. |

```bash
curl -X POST http://localhost:3001/api/analyze \
  -H "Authorization: Bearer <JWT_FROM_SIGN_IN>" \
  -H "Content-Type: application/json" \
  -d '{
    "requestText": "We need a website with Home and Contact pages. No blog. Launch by 15 March."
  }'
```

The response contains the four-state items, conflicts, missing essentials, ranked questions, the compiled brief, the deliverables checklist, Markdown export, and stage timings. See **[docs/API.md](docs/API.md)** for the full request/response reference and error codes.

`POST /api/analyze` and `/api/analyze/recheck` also accept `X-AI-Provider`, `X-AI-Model`, and the matching `X-Gemini-API-Key` or `X-Groq-API-Key` headers to use a user-supplied provider key for that request.

## Privacy, security, and trust boundaries

BriefReady is built around three zones with different trust levels.

| Zone | Trust | Controls |
| :--- | :--- | :--- |
| **Browser** | Untrusted | Holds the current session and any custom AI key in use. Remembering an AI key across reloads is opt-in. Renders escaped text only (no `dangerouslySetInnerHTML`). Shows a pre-analysis disclosure that the request is sent to an external AI provider. |
| **Express server** | Trusted | The only zone with provider credentials. Enforces size limits, content type, control-character rejection, rate limiting, and request freezing. Never logs request text and never echoes input or stack traces in errors. |
| **AI provider** | Untrusted output | The client request is delimited as untrusted data inside `<CLIENT_REQUEST>` tags. The model has no tools and no browsing. Every response is schema-validated and gated by deterministic code. |

Additional measures:

- **Protected workspace.** Workspace and project routes require a verified JWT; analysis and example APIs enforce the same requirement server-side.
- **Role boundaries.** Only developer accounts can run analysis or create, edit, share, or delete briefs. Client accounts read shared briefs, answer only the dedicated open questions, approve a named version, and submit a separate *Request a change* note through feedback. Inline editing is hidden for clients, and every write route remains developer-only. Public request boards strip emails and user IDs.
- **Scoped persistence.** Account passwords are stored as bcrypt hashes; briefs are associated with their owner. Signed-in workspaces are autosaved to that user's own history by default (toggleable); signed-out analyses are never persisted.
- **Opt-in local draft.** The browser can save the current request to `localStorage` only when you enable the toggle. A one-click clear removes it.
- **Rate limiting.** In-memory sliding windows per IP prevent abuse (`429` with `Retry-After` seconds in the message).
- **Security headers.** `Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options: DENY`, and `Referrer-Policy: no-referrer`.
- **Prompt-injection resistance.** Instructions inside the client request are treated as data, there are no tools to hijack, and the verification gates still require evidence before any confirmation.
- **Safe errors.** Malformed JSON, oversized bodies, empty input, and provider failures all return controlled messages while preserving the user's input in the UI. Degraded-mode reasons are abstracted to short user-facing text; provider HTTP bodies and API-key details stay in server logs. Unknown `/api/*` paths return a JSON `404` instead of the SPA HTML shell.

## Testing

```bash
npm test
```

The suite runs with Vitest (17 files, 83 tests) and covers:

- **API integration** (`tests/api.test.js`) — health, example, empty input, degraded end-to-end analysis, non-project detection, and prompt-injection resistance.
- **Authentication and persistence** (`tests/auth_briefs.test.js`) — registration, sign-in, session validation, protected content, and user-scoped brief ownership.
- **Protected routes** (`tests/auth_ui.test.js`) — unauthenticated workspace visits redirect to sign-in.
- **Verification invariants** (`tests/egrv.test.js`) — exact/normalised/fuzzy span resolution, fabricated quotes, negation mismatch, dropped conditions, optional features, ungrounded numbers and actors, and the rule that no item becomes `Confirmed` without passing every gate.
- **Gaps and questions** (`tests/camrd_icqp.test.js`) — exclusion handling, delegation questions, the 8-question cap, ranking, dependency ordering, and `To be confirmed` placeholders in the compiled brief.
- **Voice, versions, and sharing** (`tests/voice_version_share.test.js`) — offline voice-intent classification, deterministic revision diffs, versioned save/restore, owner scoping, sanitized public share links, revocation, and incremental follow-up re-checks.
- **Projects and version management** (`tests/projects_versions.test.js`) — project type mapping, version-tag formatting, tag normalization, owner-scoped text/type/status filters, metadata updates, named/pinned/restored revisions, guarded deletes, and voice silence/no-speech timers.
- **Client question answering** (`tests/client_responses.test.js`) — anonymous and signed-in submissions, sanitized share payloads, revoked links, empty/oversized/malformed payloads, owner-only apply/dismiss, and the rule that private respondent IDs never leak.
- **Private client review** (`tests/client_review.test.js`) — scoped review payloads, reply and approval records, stale approval rejection, and owner-only access.
- **Providers and exports** (`tests/groq_provider.test.js`, `tests/report_export.test.js`) — Groq routing/fallback and PDF/DOCX/Markdown parity from the same report model.
- **Client requests and role boundaries** (`tests/client_requests.test.js`) — client-only posting, a sanitized public board, active-developer counting, idempotent starts, owner-only deletion, developer/anonymous denial, and developer-only analysed brief creation.
- **Client request board UI** (`tests/client_requests_ui.test.js`) — a failed first load stays quiet; load errors appear only after an explicit refresh; public cards show the active developer count and a developer sign-in action.
- **Degraded-mode messaging** (`tests/degraded_reason.test.js`) — raw provider payloads, HTTP codes, and API-key fragments never reach the user-facing reason; rate limits, timeouts, outages, and unknown errors map to short friendly messages.

Tests do not call external AI providers; pipeline tests use `forceDegraded: true`.

## Known limitations

- **Verification is deliberately conservative.** When in doubt, BriefReady says `Unclear` rather than guessing. Expect to resolve some items manually.
- **L2 depends on a provider.** Without an API key, semantic entailment cannot run, so nothing is confirmed in degraded mode.
- **Conflict detection is narrow.** It compares typed quantities within the same requirement category; it does not reason about arbitrary logical contradictions.
- **Rate limits are per process.** They live in memory and reset on restart; multi-instance deployments would need a shared store.
- **JWT secret management.** Set a stable, long random `JWT_SECRET` to preserve sessions across restarts; production startup requires it.
- **Development fallback.** When no MongoDB URI is configured outside production, the in-memory store is temporary and loses data on restart.
- **Evaluation harness not included.** The roadmap targets a 70-item synthetic benchmark and metrics (UCRR, EQVR, SESR, FCR); those are design targets, not scripts shipped in this repository.
- **Voice recognition depends on the browser.** Live dictation uses the Web Speech API; browsers without it fall back to an optional server transcription endpoint or manual typing, and read-aloud depends on installed system voices.
- **English-oriented lexicons.** Deterministic cue detection is tuned for English client requests.

## Roadmap

- A reproducibility harness for the synthetic benchmark and public metric results.
- Optional multi-language cue lexicons.
- Shared (Redis) rate limiting for multi-instance deployment.
- Pluggable provider adapters beyond Gemini, Groq, and OpenAI.
- Accessibility audit to WCAG 2.2 AA with automated checks in CI.

## Deploy on Vercel

This repository is configured for a single Vercel project. `server.js` is the Express entry point, and `vercel.json` builds the Vite client into `client/dist`, bundles that folder inside the Express Vercel Function (`functions["server.js"].includeFiles`), and lets Express serve the SPA for every non-`/api` route. Serving the UI from the function keeps the build output in one place and works regardless of the project's dashboard Output Directory setting.

1. Import the repo at [vercel.com/new](https://vercel.com/new).
2. Keep **Root Directory** at the repository root.
3. Use **Framework Preset: Express** (already set in `vercel.json`).
4. Set these environment variables in **Project → Settings → Environment Variables**:

```env
NODE_ENV=production
JWT_SECRET=your-long-random-secret
MONGODB_URI=mongodb+srv://...
MONGODB_DB_NAME=briefready
PRIMARY_PROVIDER=gemini
GEMINI_API_KEY=your-gemini-key
GEMINI_MODEL=gemini-3.5-flash-lite
```

5. Deploy, then verify `https://<project>.vercel.app/api/health` **and** that `https://<project>.vercel.app/` renders the app.

Notes:

- Keep **Output Directory** unset (or set it to `client/dist`) in the dashboard. `vercel.json` is the source of truth.
- If `/` returns `Cannot GET /`, the function is missing `client/dist`: check that `buildCommand` ran and that the `includeFiles` entry in `vercel.json` still matches the entry file (`server.js`).
- MongoDB Atlas is required; the in-memory fallback is not durable on serverless.
- Rate limits are per function instance, not global.
- Vercel Functions have a 300-second default duration; the provider timeout remains 45 seconds per call.
- Do not add secrets with a `VITE_` prefix — those are exposed to the browser.

## Documentation

| Document | Contents |
| :--- | :--- |
| **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** | Module map, pipeline internals, verification gates, CAMRD taxonomy, ICQP scoring, project metadata, frontend state, auth/persistence, failure handling, and extension guides. |
| **[docs/API.md](docs/API.md)** | Endpoint reference, request/response schemas, auth, field tables, example payloads, and error handling. |
| **[docs/Context.md](docs/Context.md)** | Self-contained product and technical specification, including invariants, implementation status, and next steps. |
| **[CHANGELOG.md](CHANGELOG.md)** | One-line summary of every shipped feature and fix. |
| **[LICENSE.md](LICENSE.md)** | MIT license. |

## Team

**Team Wandenreich** — Rohan Kokatare (Team Lead, Product & Requirements), Krushnansh Meher (Frontend & UX Engineering), Atharv Rahate (Backend & AI Pipeline Engineering).

## License

Released under the [MIT License](LICENSE.md). You are free to use, modify, and distribute this software with attribution.

---

<p align="center"><em>BriefReady — because a brief without evidence is just a guess.</em></p>
