# BriefReady

**Turn messy client messages into clear project scope.**

BriefReady is an evidence-grounded AI requirement intelligence system. Paste one client project request and get an editable **draft brief**, a **deliverables checklist**, and **prioritised client questions** — where every item marked *Confirmed* is backed by a verbatim quotation from the client's own words.

<p>
  <img alt="Node.js" src="https://img.shields.io/badge/node-%3E%3D18-339933?logo=node.js&logoColor=white" />
  <img alt="React" src="https://img.shields.io/badge/react-19-61DAFB?logo=react&logoColor=black" />
  <img alt="Express" src="https://img.shields.io/badge/express-4-000000?logo=express&logoColor=white" />
  <img alt="Tests" src="https://img.shields.io/badge/tests-vitest-6E9F18?logo=vitest&logoColor=white" />
  <img alt="License" src="https://img.shields.io/badge/license-MIT-blue.svg" />
</p>

---

## Overview

Client requests arrive in emails or chat messages with confirmed deliverables, exclusions, conditional timelines, and unstated decisions mixed together. BriefReady separates what the client confirmed from what is vague or missing, and keeps that attribution intact through reviews, revisions, and exported reports.

- **Confirmed** — Stated directly by the client and verified against a verbatim quote in the request.
- **Unclear** — Vague, conditional, optional, or conflicting; demoted for clarification.
- **Missing** — Essential project decisions (such as budget, deadline, auth, or hosting) not yet decided.
- **User-confirmed** — Team decisions recorded separately with a reason in the assumption ledger.

## Key Features

- **Evidence-Grounded Pipeline:** Deterministic verification gates (`EGRV`, `CAMRD`, `ICQP`, and conflict detection) ensure AI models only propose candidates and never invent confirmed facts.
- **Role-Aware Collaboration:** Developer and client accounts with separate authorities, a public client request board (`/requests`), read-only cross-role views, two-way feedback threads, and client question answering.
- **Guided Onboarding & Safer Deletes:** New accounts get a skippable, role-specific spotlight tour, which can be restarted from the floating help button; deleting an owned project requires typing its exact name.
- **Versioned Briefs & Sharing:** Named/pinned revisions with deterministic diffs, revocable share links with QR handoff, and client approval tracking.
- **Executive Summary & Exports:** Every project generates an executive summary covering scope and unresolved gaps, viewable in the UI and included in browser-side PDF, DOCX, and Markdown exports.
- **Voice Guidance & Rules-Only Fallback:** Optional Web Speech API walkthroughs and a deterministic rules-only mode when no AI provider key is configured.

## Tech Stack

| Layer | Technology |
| :--- | :--- |
| **Frontend** | React 19, Vite, React Router, Lucide Icons, Three.js |
| **Backend** | Node.js 18+, Express 4, Ajv, JWT (`jsonwebtoken`), `bcryptjs` |
| **Database** | MongoDB Atlas (`mongoose`) with in-memory fallback for dev/tests |
| **AI Providers** | Gemini, Groq, OpenAI (structured JSON at temperature 0) |
| **Exports & Testing** | `jspdf`, `docx`, Vitest, Supertest, Testing Library |

## Project Structure

```text
.
├── client/                     React 19 single-page application
│   ├── index.html
│   ├── vite.config.js          Dev server on :3000, proxies /api -> :3001
│   └── src/
│       ├── App.jsx             Router shell and role-protected routes
│       ├── components/         Modals, drawers, SharedBriefView, ProjectHeader, voice UI
│       ├── context/            AuthContext (JWT session and role state)
│       ├── hooks/              useVoiceBrief (STT, TTS, MediaRecorder fallback)
│       ├── pages/              Workspace, Client Dashboard, Client Requests, Reviews, Auth
│       ├── utils/              reportContent.js, exportBrief.js, briefHelpers.js, budget.js
│       └── styles/             neoBrutalism.css
│
├── server/                     Express API and deterministic pipeline
│   ├── index.js                App factory, security headers, routes, SPA fallback
│   ├── inputGuard.js           Ajv validation, rate limiting, hashing, input freeze
│   ├── pipeline.js             Analysis orchestration (extract -> verify -> gaps -> compile)
│   ├── recheckEngine.js        Incremental follow-up verification over new client replies
│   ├── aiProvider.js           Gemini/Groq/OpenAI adapters, schema repair, retries
│   ├── rulesFallbackExtractor.js Deterministic rules-only fallback extractor
│   ├── verification/egrv.js    Span resolution, polarity/condition checks, grounding
│   ├── camrd.js                Context-aware missing requirement detection
│   ├── icqp.js                 Client question scoring, deduplication, and capping
│   ├── conflictDetector.js     Typed quantity conflict detection
│   ├── clientReview.js         Client answers, approvals, and feedback threads
│   ├── briefCompiler.js        Structured brief and Markdown compiler
│   ├── auth.js                 JWT authentication and role enforcement
│   └── db.js / models.js       MongoDB persistence and in-memory fallback
│
├── shared/                     Shared schemas, state, diffs, lexicons, and domain templates
├── docs/                       ARCHITECTURE.md, API.md, Context.md
├── tests/                      Consolidated Vitest suites (pipeline, auth, collab, UI)
├── server.js                   Vercel serverless entry point
├── vercel.json                 Vercel build and function routing config
└── package.json                Scripts and dependencies
```

## Run as a Developer

**Requirements:** Node.js 18+ and npm 9+.

```bash
git clone https://github.com/atharvrahate296/BriefReady.git
cd BriefReady
npm install
cp .env.example .env
npm run dev
```

*(On Windows PowerShell, use `Copy-Item .env.example .env`.)*

Open **<http://localhost:3000>** for the web app. The Express API runs on **<http://localhost:3001>**.

### Essential Environment Variables

| Variable | Purpose |
| :--- | :--- |
| `JWT_SECRET` | Session signing secret (required in production). |
| `GEMINI_API_KEY` / `GROQ_API_KEY` / `OPENAI_API_KEY` | Optional AI provider keys for verified analysis; without one, BriefReady runs in rules-only mode. |
| `MONGODB_URI` | Optional MongoDB connection string to persist projects; otherwise uses an in-memory store in dev. |

See [docs/Context.md](docs/Context.md) for the full environment variable reference and Vercel deployment guide.

### Available Scripts

- `npm run dev` — Run API and Vite client concurrently.
- `npm run dev:server` / `npm run dev:client` — Run backend or frontend individually.
- `npm run build` — Build the production React bundle into `client/dist`.
- `npm start` — Start Express serving both the API and `client/dist`.
- `npm test` — Run the Vitest test suite once.
- `npm run test:watch` — Run Vitest in watch mode.

## Documentation

| Document | Contents |
| :--- | :--- |
| **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)** | System architecture, API call & transition diagrams, module map, and pipeline internals. |
| **[docs/API.md](docs/API.md)** | Endpoint reference, schemas, authentication, and error handling. |
| **[docs/Context.md](docs/Context.md)** | Product specification, invariants, environment variables, and deployment notes. |
| **[CHANGELOG.md](CHANGELOG.md)** | Summary of shipped features, changes, and fixes. |
| **[LICENSE.md](LICENSE.md)** | MIT license. |

## Team & License

Built by **Team Wandenreich** — Rohan Kokatare, Krushnansh Meher, and Atharv Rahate.  
Released under the [MIT License](LICENSE.md).
