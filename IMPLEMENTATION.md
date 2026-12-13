# BriefReady - Implementation Plan: Project Management, History, UI, Voice, and Report Structure

> Status: proposed. Implementation starts only after this plan is confirmed.

## 1. Objective

Make BriefReady feel like a real project workspace, not a one-off analyzer:

- every analysis becomes a manageable **project** with a clear name, type, status, and version tag;
- projects can be searched, filtered, versioned, renamed, archived, and reopened;
- the history experience is compact, searchable, and always opens the exact project screen;
- the workspace stays visually consistent whether a project has 5 fields or 50;
- the home screen explains the product at a high level instead of exposing engine internals;
- voice dictation stops cleanly after silence, never repeats "did not catch that", and routes spoken lines into the correct brief fields;
- the generated brief document has a defined structure for a later implementation pass;
- documentation and a changelog are updated at the end.

All existing invariants remain mandatory: only `classifyCandidate()` may produce `confirmed`, voice/wizard/inline edits remain `user_confirmed`, the Assumption Ledger stays auditable, public shares stay sanitized, and no `dangerouslySetInnerHTML` is introduced.

---

## 2. Scope at a glance

| Area | Change |
| :--- | :--- |
| Project schema | Add project type, status, tags, version tag/label, archive state, and a normalized summary payload. |
| Project management | Rename, change type/status, archive/unarchive, delete, export, share, and reopen from one consistent action menu. |
| Version control | Create named versions, rename labels/notes, pin, restore, delete guarded revisions, and show diffs. |
| History | Move search and filters above the resume card, pair down copy, filter by name/type/status/version, and keep grouped recency. |
| Workspace UI | Add a stable project header and uniform list/card components so layouts do not change with field count. |
| Home | Replace engine-detail sections with a high-level product story and a clear 3-step workflow. |
| Voice | Add 7-second no-speech and post-speech silence handling, single-delivery transcripts, and structured field routing. |
| Report | Define the final brief document outline now; do not implement the document layout yet. |
| Docs | Update `README.md`, `LICENSE.md`, `docs/API.md`, `docs/ARCHITECTURE.md`, `docs/Context.md`, and add `CHANGELOG.md`. |

---

## 3. Non-negotiable invariants

1. `confirmed` is still produced only by `classifyCandidate()`.
2. Spoken, wizard, and inline edits become `user_confirmed` and append to the Assumption Ledger.
3. Voice text never inherits client authority and never bypasses verification.
4. Public share payloads exclude owner IDs, emails, tokens, password hashes, API keys, and provider responses.
5. New endpoints use strict Ajv schemas and owner-scoped JWT checks.
6. No `dangerouslySetInnerHTML`; keep CSP compatibility.
7. Existing reliability behavior remains: refresh resilience, double-click protection, empty/error/loading states, and degraded mode.
8. No internal program/round labels in README, docs, comments, or UI copy.

---

## 4. Project schema and filtering

### 4.1 Shared metadata model

Create `shared/projectMeta.js` as the single source of truth:

- `PROJECT_TYPES`
  - `website` - Website
  - `mobile_app` - Mobile App
  - `ui_ux_design` - UI/UX Design
  - `api_backend` - API / Backend
  - `ai_ml` - AI / ML
  - `general` - General Project
- `PROJECT_STATUSES`
  - `draft`
  - `in_review`
  - `shared`
  - `archived`
- `deriveProjectType({ domains, projectShape, rawPrompt })`
  - `web` -> `website`
  - `mobile` -> `mobile_app`
  - `design` -> `ui_ux_design`
  - `software_api` -> `api_backend`
  - `ai_ml` -> `ai_ml`
  - otherwise `general`
  - detect design-only work from words such as wireframe, Figma, UI kit, design system.
- `deriveProjectStatus({ archived, shareEnabled, explicitStatus })`
  - archived wins; otherwise shared; otherwise explicit status; default `draft`.
- `formatVersionTag(currentVersion, label)`
  - `v3` or `v3 - Client Review`.
- `deriveProjectSummary({ projectTitle, rawPrompt, projectType, projectStatus, versionTag, versionLabel, counts, updatedAt })`
  - one compact line for cards/drawers.
- `normalizeProjectType(value)`, `normalizeProjectStatus(value)`.

### 4.2 Persisted fields

Extend `BriefRecordSchema` and the memory record shape:

| Field | Type | Notes |
| :--- | :--- | :--- |
| `projectType` | enum | Derived on save/PUT; user-editable via metadata endpoint. |
| `projectStatus` | enum | `draft`, `in_review`, `shared`, `archived`. |
| `tags` | `[String]` | Optional freeform labels, max 8, each max 32 chars. |
| `archived` | Boolean | Explicit archive flag; status resolves to `archived`. |
| `versionLabel` | String | Optional label for the current/latest revision, max 80 chars. |

`versionTag` remains derived from `currentVersion` plus `versionLabel`; do not store duplicate version text.

### 4.3 History list filtering

Extend `GET /api/briefs` with owner-scoped query parameters:

- `q` - search project name, raw prompt, domains, type label, tags, version label.
- `type` - one of `PROJECT_TYPES` or `all`.
- `status` - one of `PROJECT_STATUSES` or `all`.
- `shared` - `true` / `false`.
- `sort` - `recent` (default), `name`, `version`.
- `limit` - max 50.

Behavior:

1. Mongo path builds a scoped filter and selects summary fields only.
2. Memory path applies the same filters and sorting.
3. Summary payload includes `projectType`, `projectTypeLabel`, `projectStatus`, `versionTag`, `versionLabel`, `tags`, `counts`, `shareEnabled`, `createdAt`, `updatedAt`.
4. Legacy records missing new fields fall back to derived values.
5. Client still filters instantly from the loaded summaries for a responsive search while the server filter handles refresh/deep links.

### 4.4 Project metadata management

Add `PATCH /api/briefs/:id/meta` with `BriefMetaUpdateSchema`:

```json
{
  "projectTitle": "string (optional)",
  "projectType": "website | mobile_app | ui_ux_design | api_backend | ai_ml | general",
  "projectStatus": "draft | in_review | shared | archived",
  "tags": ["string"],
  "archived": true
}
```

Rules: owner-scoped, at least one field required, strict enums, trim/cap strings, recompute the summary response.

UI surfaces:

- Project header action menu: Rename, Change type, Change status, Edit tags, Archive, Delete.
- History card/drawer menu: Open, Rename, Archive, Delete.
- A small `ProjectSettingsModal` reuses one form for both screens.

---

## 5. Version control management

### 5.1 Version record shape

Extend each version record produced by `buildVersionRecord()`:

- `version` - number
- `label` - optional user label, max 80 chars
- `note` - existing note, max 300 chars
- `auto` - autosaved draft flag
- `pinned` - boolean
- `createdAt`
- `snapshot`
- `assumptionLedger`
- `userOverrides`
- `counts`
- `diffFromPrevious`

Backfill missing `label`/`pinned` when reading older records.

### 5.2 Endpoints

All owner-scoped, strict Ajv, max 40 retained versions:

| Method | Route | Purpose |
| :--- | :--- | :--- |
| `POST` | `/api/briefs/:id/versions` | Save current project state as a named version. |
| `PATCH` | `/api/briefs/:id/versions/:version` | Rename label/note or pin/unpin. |
| `DELETE` | `/api/briefs/:id/versions/:version` | Delete a non-current revision; block deleting the last remaining version. |
| `POST` | `/api/briefs/:id/versions/:version/restore` | Restore a revision as a **new** current revision (history is never rewritten). |

Schemas:

- `VersionCreateSchema`: optional `label`, `note`.
- `VersionUpdateSchema`: optional `label`, `note`, `pinned`; at least one.
- `VersionRestoreSchema`: optional `note`, `label`.

DB helpers in `server/db.js`: `addBriefVersion`, `updateBriefVersionMeta`, `deleteBriefVersion`, `restoreBriefVersion`, preserving Mongo and memory parity.

### 5.3 Retention and safety

- Keep at most 40 versions.
- Prune oldest **auto, unpinned, non-current** versions first.
- Never delete the current version or the final remaining version.
- Restoring creates a new version with `note: "Restored from vX"` so the audit trail is intact.
- Explicit save promotes an autosaved draft as it does today; creating a named version from the drawer is an explicit action.

### 5.4 Version drawer UI

Rework `VersionHistoryDrawer.jsx`:

- Header: current `versionTag`, version count, `Save current as version`.
- Toggle: show/hide autosaves.
- Each row: version tag, label, note, current/auto/pinned badges, date, counts, expandable diff.
- Actions: Restore, Rename, Pin/Unpin, Delete (with confirmation).
- Diff is collapsed by default; show a one-line summary until expanded.
- Empty state explains that the first explicit save creates `v1`.
- All actions update workspace state and history summary without a full reload.

---

## 6. Workspace and project-screen consistency

### 6.1 Stable project header

Create `client/src/components/ProjectHeader.jsx`:

- Project name with inline rename.
- Type badge, version tag, status badge, last-updated time.
- Compact counts: confirmed / unclear / missing / decided.
- Primary actions: `Answer questions`, `Share`, `Save version`.
- Overflow menu: `Follow-up re-check`, `Export PDF`, `Export DOCX`, `Export Markdown`, `Versions`, `History`, `Project settings`, `New request`.

The header remains visually identical whether the project has one field or many. The old long toolbar is removed.

### 6.2 Consistent content layout

- Fixed two-column shell: original request pane + tabbed review pane.
- The review pane has a stable min-height and internal scroll, so a project with 40 requirement cards does not stretch the page differently from one with 4.
- Keep the summary strip compact and move the main counts into the header.
- Introduce uniform primitives in `client/src/components/ui/`:
  - `PageHeader`
  - `SectionHeader`
  - `StatTile`
  - `FilterBar`
  - `StatusBadge`
  - `ProjectBadge`
  - `EmptyState`
  - `ActionMenu`
- Replace ad-hoc feature cards with `RequirementRow` and `QuestionRow` components:
  - consistent padding, typography, badge placement, quote toggle, and edit action;
  - long lists scroll, not expand the page;
  - same anatomy for confirmed, unclear, missing, and user-confirmed items.
- Tabs keep consistent widths, icons, counts, and keyboard behavior.
- Mobile: segmented control remains, but header actions collapse into one menu and panes keep the same card rhythm.

### 6.3 Visual direction

Use standard product-site references for hierarchy, not copied layouts:

- Linear: compact metadata, clear labels, quiet density.
- Notion: calm section rhythm and readable typography.
- Stripe / Vercel: one accent colour, strong CTA hierarchy, generous whitespace.
- Framer: a product-preview visual instead of abstract feature blocks.

Keep the Neo-Brutalist borders and accent, but reduce competing shadows, badges, and all-caps labels. One primary action per area.

---

## 7. History and home simplification

### 7.1 History page (`/briefs`)

Order from top to bottom:

1. Page header: `Projects` / `History`, short lead, `New project` action.
2. **Search and filter toolbar** (search first).
3. Compact resume card (`Continue where you left off`) only when no filters are active.
4. Recency groups and compact project cards.

Search/filter toolbar:

- Search input.
- Project type filter chips or select.
- Status filter.
- Sort: recent / name / version.
- Clear filters.
- Result count.

Pair down:

- Remove long explanatory copy.
- Remove long raw-request excerpts; keep one line, truncated.
- Compact resume card: name, type, version, last updated, `Resume`.
- Cards: name, type badge, status badge, version tag, open/confirmed counts, updated time, `Open` + action menu.
- Keep recency buckets: Today, Yesterday, Previous 7 days, Previous 30 days, Older.
- Empty state has one sentence and one CTA.

### 7.2 History drawer

- Search at the top, immediately under the header.
- Compact type/status filter row.
- Remove the long autosave explanation; keep a single status line and the toggle.
- Rows: name, type - version tag - open count - time; one-line summary only.
- Keep New project, refresh, delete, and active-project indicator.

### 7.3 Home page

Replace the current dense sections with:

1. **Hero** - one sentence, `Start a brief` + `See a sample`, and a product preview showing client message -> verified brief -> questions.
2. **Three-step workflow** - Paste, Review, Share/Export.
3. **What you get** - evidence-backed scope, missing-decision detection, client-ready outputs.
4. **Trust strip** - no invented scope, versioned history, sanitized sharing, INR budgets.
5. **Single closing CTA**.

Remove from the home screen:

- engine acronyms (`EGRV`, `CAMRD`, `ICQP`);
- gate labels (`L0-L3`);
- hard-invariant counts;
- before/after raw example block that duplicates the workspace.
Move technical depth to `/how-it-works` and `/features`.

History stays one click away in the navbar and workspace menu.

---

## 8. Voice recognition fix and spoken-line routing

### 8.1 Root cause

The current hook starts continuous recognition and delivers every final transcript segment immediately. When a segment does not parse, `VoiceWalkthroughBar` speaks `"I did not catch an update"` repeatedly. Continuous recognition can also keep the session alive indefinitely after silence, which produces repeated error/status messages.

### 8.2 New voice session behavior

Extend `useVoiceBrief` options:

```js
useVoiceBrief({
  onFinalTranscript,
  onNoSpeech,
  authToken,
  language,
  silenceTimeoutMs: 7000,
  noSpeechTimeoutMs: 7000
})
```

Rules:

1. On start, clear transcript and start a 7-second no-speech timer.
2. Any interim or final speech clears the no-speech timer and marks speech detected.
3. After speech, every new transcript segment restarts a 7-second silence timer.
4. If no speech occurs within 7 seconds: stop listening once, call `onNoSpeech`, and do not speak a fallback repeatedly.
5. If speech occurred and then 7 seconds of silence pass: stop listening, deliver the accumulated transcript exactly once, and reset session refs.
6. Manual stop delivers whatever has been captured.
7. Browser errors (`not-allowed`, `audio-capture`, `network`, `no-speech`) set one readable `micError`, stop the session, and never auto-restart a loop.
8. Only one transcript is delivered per session; duplicate `onFinalTranscript` calls are blocked with a session token and delivered-text ref.
9. TTS `speak()` cancels any current utterance before speaking; the same fallback text is never spoken twice in a row.
10. Expose `voiceState`: `idle`, `listening`, `processing`, `no-speech`, `error`.

Add `client/src/utils/voiceSession.js` with pure helpers (`createSilenceTracker`, `shouldDeliverTranscript`) so timeout and dedupe behavior is unit-testable.

### 8.3 Structured routing of spoken lines

`shared/voiceIntentParser.js` remains the deterministic parser. Extend only where needed:

- `set budget to 75,000 rupees` -> `{ intent: UPDATE_FIELD, field: 'budget', value: '₹75,000' }`
- `deadline is 15 April` -> `{ field: 'targetDeadline' }`
- `rename project to ...` -> `{ field: 'projectTitle' }`
- `definition of done is ...` -> `{ field: 'definitionOfDone' }`
- `what is still open` -> spoken summary
- `skip` / `next` -> wizard navigation
- free-form answer -> `{ intent: ANSWER_QUESTION, answer }`

Flow in `VoiceWalkthroughBar`:

1. Silence ends the session.
2. Transcript is parsed.
3. Known field: apply through `handleVoiceFieldUpdate`, log the ledger entry, show `Budget set to ₹75,000`, speak confirmation once.
4. Open question: answer through `handleVoiceAnswerTopQuestion`.
5. Unknown text: show a single inline hint (`Try "set budget to 75,000 rupees"`) and do not speak it more than once.

Flow in `QuestionWizardModal`:

1. Silence ends the session.
2. Parse with `mode: 'answer'` and the current question.
3. If the text maps to the current question's field, fill the matching control (budget -> INR amount, deadline -> date option, chips -> selected chips) and show `Detected: Budget -> ₹75,000`.
4. If it is a known field update, apply it to the brief and ledger immediately.
5. If it is free-form, put it in the answer field.
6. The user can still press `Next` / `Finish` to confirm, or `Skip`.
7. `onNoSpeech` shows `I did not catch that. Try again or type your answer.` once.

Flow in `InlineEditVoice`:

- Silence ends the session.
- Transcript fills the edit value once.
- No repeated error speech; show one inline hint.

### 8.4 Voice UI copy

- Listening: `Listening... speak now`
- No speech: `I did not catch that. Try again or type.`
- Processing: `Got it - updating the brief...`
- Error: plain, actionable text.
- Manual stop: `Stopped. Spoken lines were recorded.`

No infinite status churn and no repeated TTS fallback.

---

## 9. Final brief document structure (definition only, not implemented yet)

This is the proposed structure for the final client-facing brief document. It is recorded here for a later implementation pass; no export layout changes are part of this work.

1. **Cover and Document Control**
   - Project name, client name, prepared by, date, version tag, status, confidentiality.
2. **Executive Summary**
   - Purpose, expected outcomes, scope at a glance, decisions still required.
3. **Project Context and Objectives**
   - Background, business goals, success metrics, target users, constraints.
4. **Scope Definition**
   - In scope, out of scope/exclusions, assumptions, dependencies, phasing/MVP.
5. **Project Type and Delivery Approach**
   - Website / mobile app / UI-UX / API / AI-ML, delivery model, team roles, RACI.
6. **Functional Requirements**
   - Modules and features, user stories/use cases, acceptance criteria, priority, traceability IDs, client quotes.
7. **Non-Functional Requirements**
   - Performance, security, privacy/compliance, accessibility, SEO, scalability, reliability, browser/device support, localization.
8. **Information Architecture and UX**
   - Sitemap/screens, user flows, wireframes/design deliverables, design system/brand, content ownership.
9. **Technical Architecture**
   - Stack, integrations, APIs, data model, hosting, environments, DevOps/CI-CD, third-party services.
10. **Content and Assets**
    - Copy, images, logo/brand kit, content responsibilities, asset deadlines.
11. **Timeline and Milestones**
    - Phases, dates, dependencies, review/approval cycles, launch criteria.
12. **Budget and Commercials**
    - Pricing model, INR range/ceiling, payment schedule, change-request process, taxes, quote validity.
13. **Quality Assurance and Acceptance**
    - Test strategy, UAT, definition of done, sign-off, defect severity/SLA.
14. **Risks, Assumptions, and Open Decisions**
    - Risk register, mitigations, Assumption Ledger, unresolved questions, decision owners/dates.
15. **Governance and Communication**
    - Stakeholders, meeting cadence, approval workflow, escalation, change control.
16. **Handover and Support**
    - Documentation, source/IP ownership, training, warranty/support, maintenance.
17. **Appendices**
    - Verbatim client request, evidence quotes, glossary, revision history, approval sign-off.

---

## 10. API changes summary

| Method | Route | Change |
| :--- | :--- | :--- |
| `GET` | `/api/briefs` | Add `q`, `type`, `status`, `shared`, `sort`, `limit`; richer summaries. |
| `PATCH` | `/api/briefs/:id/meta` | New metadata update endpoint. |
| `POST` | `/api/briefs/:id/versions` | New named-version endpoint. |
| `PATCH` | `/api/briefs/:id/versions/:version` | New label/note/pin endpoint. |
| `DELETE` | `/api/briefs/:id/versions/:version` | New guarded revision delete. |
| `POST` | `/api/briefs/:id/versions/:version/restore` | New restore-as-new-version endpoint. |

All remain owner-scoped, Ajv-validated, and capped. Existing routes keep their behavior.

---

## 11. Files likely to change

### Shared
- `shared/projectMeta.js` (new)
- `shared/schemas.js`
- `shared/briefState.js`
- `shared/voiceIntentParser.js`

### Server
- `server/models.js`
- `server/db.js`
- `server/index.js`
- `server/briefCompiler.js` (only if shared metadata needs to appear in compiled output; no report layout change)

### Client
- `client/src/pages/HomePage.jsx`
- `client/src/pages/SavedBriefsPage.jsx`
- `client/src/pages/WorkspacePage.jsx`
- `client/src/components/HistoryDrawer.jsx`
- `client/src/components/VersionHistoryDrawer.jsx`
- `client/src/components/VoiceWalkthroughBar.jsx`
- `client/src/components/QuestionWizardModal.jsx`
- `client/src/components/InlineEditVoice.jsx`
- `client/src/components/ProjectHeader.jsx` (new)
- `client/src/components/ProjectSettingsModal.jsx` (new)
- `client/src/components/ui/*` (new primitives)
- `client/src/hooks/useVoiceBrief.js`
- `client/src/utils/voiceSession.js` (new)
- `client/src/utils/budget.js`
- `client/src/utils/historyGroups.js`
- `client/src/styles/neoBrutalism.css`

### Tests
- `tests/projectMeta.test.js` (new)
- `tests/projectFilters.test.js` (new)
- `tests/versions.test.js` (new)
- `tests/voiceTimeout.test.js` (new)
- Update `tests/history.test.js` for richer summaries and filters.

### Docs
- `IMPLEMENTATION.md` (this file)
- `CHANGELOG.md` (new, after implementation)
- `README.md`
- `LICENSE.md`
- `docs/API.md`
- `docs/ARCHITECTURE.md`
- `docs/Context.md`

---

## 12. Verification plan

### Automated

- `npm test` - all existing suites plus the new project, filter, version, and voice-timeout tests.
- `npm run build` - production build must succeed.
- `node --check` on new server/shared files.
- New coverage:
  - project type mapping and version tag formatting;
  - owner-scoped filters by name, type, status, shared and sort;
  - version create/rename/pin/delete guard/restore;
  - silence tracker no-speech, speech-then-silence, single delivery, dedupe;
  - history summary includes new metadata and excludes private fields.

### Manual smoke test

1. Analyze a request, confirm autosave creates one project.
2. Rename it, change type to `Mobile App`, add tags, archive/unarchive.
3. Open History: search above resume card; filter by type/status; sort; clear filters.
4. Open a project from `/briefs`, refresh the URL, confirm the exact project screen restores.
5. Create a named version, rename it, pin it, restore another version, delete a non-current version.
6. Confirm restore creates a new current revision and history remains intact.
7. Confirm project screen layout looks the same with a short and a long requirements list.
8. Voice test: start dictation and stay silent -> stops once with no repeated message.
9. Voice test: speak, pause 7 seconds -> stops, transcript is delivered once.
10. Voice test: say `set budget to 75,000 rupees` -> budget and ledger update.
11. Voice test in wizard: dictate an answer -> correct control fills; Next confirms.
12. Confirm mobile segmented layout and action menu.
13. Confirm share, PDF/DOCX/Markdown export still work.

---

## 13. Delivery order

1. Schema and shared metadata utilities.
2. Server filters, summaries, metadata endpoint.
3. Version management backend and tests.
4. Project header, settings modal, uniform workspace components.
5. Version drawer rework.
6. History page and drawer redesign with filters.
7. Home page abstraction.
8. Voice timeout and routing fix.
9. Documentation, changelog, full test/build, manual smoke test.

---

## 14. Risks and mitigations

| Risk | Mitigation |
| :--- | :--- |
| Mongo and memory version behavior diverge. | Shared helper functions; tests run memory path; Mongo paths mirror the same array logic. |
| Autosave and explicit versions collide. | Keep draft promotion; explicit version creation is a separate endpoint and note. |
| Existing saved records lack new metadata. | Derive fallbacks on read; never require a migration. |
| Voice browser differences. | Explicit stop/silence timers, one delivery, readable errors, MediaRecorder fallback. |
| Dense history filters overwhelm mobile. | Collapsible secondary filters, search first, compact chips. |
| UI redesign breaks Neo-Brutalist identity. | Keep borders, accent, mono tags; reduce density and decoration instead of restyling everything. |
| Report scope creep. | Report outline is documentation only in this pass. |

---

## 15. Confirmation

Implementation will begin only after this plan is approved. On approval, the work proceeds in the order above and finishes with `CHANGELOG.md` plus updated project documentation.
