# Changelog

All notable changes to BriefReady are recorded here. Each bullet states one shipped feature or fix.

## 2026-12-16

### Client request board and role boundaries

- Restricted analysed briefs to developer accounts: `/api/analyze`, `/api/briefs` writes, versions, sharing, access, and response review now return `403` for clients.
- Added a client project-request flow: clients post a short brief from `/requests`, and developers browse a public, sanitized board without client emails or user IDs.
- Added `ClientRequestModel` and `/api/client-requests` routes (public list and detail, owner-only delete, client-only post) with an in-memory fallback.
- Added the `/requests` page, sidebar link, client workspace landing card, and role-aware project CTAs.
- Developers can start their own brief from any public client request with **Work on this**. The action marks the request `in_progress`, increments a public active-developer count, and opens a prefilled workspace owned by that developer.
- Public request cards now show how many developers are active on each project (`N developers active`); only the aggregate count is exposed, never developer names, IDs, or emails.
- Added `POST /api/client-requests/:id/start` with developer-role enforcement and idempotent counting.
- Fixed the developer project-creation crash caused by an undeclared `loadingStageIdx` state in the workspace, which threw a `ReferenceError` as soon as analysis started.
- Kept the client request board quiet when its first load fails; load errors are surfaced only after an explicit refresh.
- Made client review strictly read-only beyond dedicated answers: inline scope, deadline, budget, and definition-of-done editing is hidden for shared clients in the workspace.
- Added a separate *Request a change* form (developer feedback surface) to the shared workspace and `/review/:id` page so clients can flag changes without editing confirmed scope.
- Replaced raw AI-provider failures in the workspace banner with short, user-facing degraded-mode reasons; provider HTTP bodies and API-key details stay in server logs only.
- Restored the previous semantic action colours (yellow primary, green save, blue share, coral feedback) across buttons, navigation, and status badges.
- Unknown `/api/*` routes now return a JSON `404` with an actionable restart hint instead of the SPA HTML shell.
- Added `tests/client_requests.test.js`, `tests/client_requests_ui.test.js`, `tests/client_responses.test.js`, and `tests/degraded_reason.test.js` and updated role tests (17 suites, 83 tests).

## 2026-12-15

### Developer-first roles and client answering

- Made `developer` the default account role across shared rules, registration, JWTs, and new user records; `client` remains the external reviewer role.
- Added seeded demo developer and demo client accounts with separate one-click sign-in cards and fill-credentials helpers on `/signin`.
- Added `clientResponses` to saved briefs, with pending/applied/dismissed states and owner-only status changes.
- Added `POST /api/share/:token/responses` so clients can answer open questions from the share page.
- Added a *Client replies* inbox in the Questions tab with Verify & Apply and Dismiss actions.
- Extended the sanitized share payload with client answers while excluding respondent user IDs, emails, and owner fields.
- Added `tests/client_responses.test.js` and updated role tests for the developer default (14 suites, 71 tests).

## 2026-12-14

### Workspace, reports, and client review

- Added a public sample brief with an interactive evidence quote.
- Organized the workspace around Review scope, Resolve decisions, and Finalize brief. Added a collapsible source pane and clearer autosave status.
- Redesigned PDF and Word reports with an executive summary, numbered sections, page numbers, evidence, deliverables, and decision history.
- Streamed real analysis stages to the workspace and preserved sessions through temporary verification failures.
- Added keyboard navigation and focus restoration to dialogs, plus opt-in persistence for custom AI keys.
- Added a saved public share preview and excluded the full intake message from public responses.
- Added private client answers, owner review of proposed scope changes, and version-specific approval records.

### Added

- Added Groq as a second user-selectable AI provider alongside Gemini, with per-request routing by provider and model.
- Added live provider model discovery so API settings lists every model the supplied Gemini or Groq key can access.
- Added a stable, human-readable project ID shown in the workspace header and project cards.
- Added a Documentation page with a sticky left navigation covering workspace, requirements, briefs, sharing, projects, API settings, and verification.
- Added `client` and `developer` account roles selectable at registration and sign-in, with `client` as the default.
- Added server-side role validation, role-mismatch sign-in rejection, real-name checks, and standard email checks.
- Added a shared `sharedWith` access list with name, email, role, grant timestamp, and grant source.
- Added owner-only direct access grants and revocations by registered email.
- Added automatic access recording when a signed-in user opens a public share link.
- Added a dedicated `/project/:id/developer` developer view for owners and shared reviewers.
- Added a Developer View action to the project header and the Projects page.
- Added workspace tabs for an in-app developer summary, owner feedback dashboard, and shared access list.
- Added developer feedback with section targeting and text or voice-transcribed notes.
- Added owner controls to acknowledge, resolve, and reopen developer feedback.
- Added feedback and shared-access counts to project cards.
- Added deadline, budget, definition of done, and workspace preference fields to project settings.
- Added a tabbed settings dialog for project details, project parameters, and workspace preferences.
- Added dynamic project title derivation from explicit names, naming patterns, or a concise goal phrase, with repeated words removed and titles kept short.
- Added a shared descriptive report model that turns the brief into readable prose for PDF, DOCX, Markdown, and the compiled brief.
- Added a first-page document header showing BriefReady, the project name, version, client, preparation date, project type, domains, delivery model, and verification method.
- Added access management with role badges and revocation to the share dialog.
- Added regression tests for roles, access scoping, share recording, and developer feedback.
- Added report regression tests covering short titles, the seven narrative sections, and successful PDF/DOCX rendering.

### Changed

- Rewrote How It Works as a four-step explanation with three outcome states and a safe-fallback note.
- Removed visible requirement, question, and component IDs from the workspace, shared brief, developer view, and report exports.
- Smoothed requirement and project card hover motion with longer eased transitions.
- Replaced the Guarantees navigation entry and page with Documentation, and redirected `/features` to `/docs`.
- Routed each analysis to the provider and model selected in API settings.
- Merged the light direction into one warm-paper and navy-ink palette with semantic action colours: yellow asks, green saves, blue shares, coral opens feedback, and red deletes.
- Rebuilt PDF, DOCX, and Markdown exports as a black-and-white, table-free report with Times New Roman body text and seven descriptive sections.
- Named every exported report after its project using `<title> - Project Report` in the heading, running header, footer, and filename.
- Rewrote scope, deliverables, decisions, and open questions as explanatory paragraphs with client quotes instead of short table cells.
- Reworked saving and reopening so shared readers get read-only briefs while only owners can mutate a project.
- Reworked project cards to show ownership, access role, deadline, budget, feedback, and shared-access metadata.
- Scoped the resume hint to the signed-in account so another user's workspace is never offered.
- Cleared resume, workspace-session, autosave, and opt-in draft keys on logout.
- Updated the public share page to send the viewer's token only for access recording while keeping the payload unchanged.
- Updated workspace settings and project parameters to persist through the existing metadata endpoint.
- Updated project summaries to include definition of done alongside deadline and budget.

### Fixed

- Fixed Groq reasoning models failing the connection test with an empty response by budgeting reasoning tokens and accepting a valid 200 response with a choice as success.
- Fixed Groq failures showing a generic message instead of the provider's actual error.
- Added regression tests for Groq model filtering, reasoning-model verification, and error surfacing.
- Fixed PDF exports rendering corrupted or spaced-out glyphs for characters such as the rupee sign by sanitising text for the built-in Times font.
- Fixed uneven PDF page breaks and excess vertical spacing by replacing autotable rows with flowing paragraphs and guarded section headings.
- Fixed the report heading repeating a truncated project sentence by shortening generated titles and capping stored titles during export.
- Fixed project summaries dropping the stored definition of done.
- Fixed shared-access filters for MongoDB ObjectId account IDs.
- Fixed shared readers being able to trigger workspace autosave or manual saves.
- Fixed stale resume hints surviving project deletion or revoked access.
- Fixed production analyses hanging for 90 seconds and degrading by moving the default Gemini model to `gemini-3.5-flash-lite`, failing fast on a single 25-second provider timeout instead of retrying, and returning the provider's actual error as `degradedReason`.
- Fixed the degraded-mode banner hiding the failure cause; it now shows the reason and offers a retry.
- Fixed the question wizard recording team decisions as "Confirmed by client", which misattributed the decision in the shared client view.
- Fixed the shared client view showing internal item IDs (for example `cand_5`) instead of the linked requirement or gap text.
- Fixed "Start a brief" and "New project" reopening the last workspace; both now open a blank request through `/workspace?new=1`.
- Fixed the workspace sending a neutral budget number as rupees unless the input explicitly used INR.
- Fixed the budget question assuming rupees for every client; it now asks for the currency.
- Fixed the sign-in page claiming the workspace works without an account.

### Documentation

- Updated `docs/API.md` with provider model discovery, provider testing, per-request provider headers, Groq configuration, and project IDs.
- Updated `docs/ARCHITECTURE.md` with the Gemini/Groq provider order, model listing, request headers, and the Documentation page.
- Updated `README.md` with roles, shared access, developer feedback, workspace preferences, and the current test suite.
- Updated `docs/API.md` with role-aware auth, access, feedback, share-viewer recording, and workspace parameter fields.
- Updated `docs/ARCHITECTURE.md` with access control, feedback storage, new routes, tabs, and the access test suite.
- Updated `docs/Context.md` with the expanded models, endpoint table, frontend tabs, and test counts.
- Replaced the superseded implementation note with `IMPLEMENTATION_PLAN.md`.
- Added this release's changelog entries.
- Documented the current Gemini default model, the 25-second provider timeout, and the `degradedReason` response field.

## 2026-12-13

### Added

- Added a canonical project schema with name, type, status, tags, archive flag, and readable version labels.
- Added a reusable project header that keeps the workspace title, metadata, and primary actions stable at any field count.
- Added a project settings modal to rename, re-type, re-status, tag, or archive a project from the workspace or library.
- Added per-project version creation with optional labels and notes.
- Added revision rename, annotation, and pin controls in the version drawer.
- Added restore-as-new-version so a past snapshot returns without rewriting history.
- Added guarded deletion for non-current revisions.
- Added deterministic structured and word-level diffs between project revisions.
- Added owner-scoped project filters for free text, project type, status, shared state, sort order, and result limit.
- Added a project library search bar positioned above the "Continue where you left off" card.
- Added compact project cards showing type, status, version tag, open count, and last-updated time.
- Added search and type/status filters to the workspace history drawer.
- Added a three-step workflow, outcome cards, trust strip, and single call-to-action on the home page.
- Added a framework-free voice session tracker for no-speech and post-speech silence windows.
- Added voice field detection that prefills the matching wizard control before confirmation.
- Added INR budget presets and a custom amount option across the wizard and quick builder.
- Added a revocable, sanitized public share link with QR handoff and client-view preview.
- Added incremental follow-up re-checks that verify only newly pasted client text.
- Added browser-side PDF, DOCX, and Markdown export for the brief, checklist, questions, and ledger.
- Added autosaved workspace drafts, grouped project history, and deep-link resume at `/workspace?brief=<id>`.
- Added tests for project metadata, filters, version actions, and voice timeout behavior.

### Changed

- Simplified the home page by removing engine acronyms, gate labels, invariant counts, and duplicate technical blocks.
- Moved technical depth to the How It Works and Features pages.
- Reworked the workspace into a consistent reusable header plus stable tabbed panels.
- Limited the version history to 40 revisions while preserving pinned and current revisions.
- Kept project status in sync with share links so sharing marks a project `shared` and revocation returns it to `draft`.
- Tightened the library payload to lightweight summaries that load full snapshots only on open.
- Updated the side navigation and history labels to speak in terms of projects rather than raw briefs.
- Replaced dollar budget presets with Indian-rupee ranges and custom amounts.
- Unified spoken, wizard, and inline edits on the `user_confirmed` ledger path with no client authority.
- Replaced continuous speech recognition delivery with one aggregated transcript per voice session.
- Reworked the version drawer to expose create, rename, pin, restore, delete, and diff in one place.
- Left the report layout unchanged and documented the proposed report structure for a later pass.

### Fixed

- Fixed repeated final speech segments caused by continuous recognition.
- Fixed voice sessions that never stopped when the user said nothing.
- Fixed voice sessions that kept listening after the user finished speaking.
- Fixed silent sessions to stop once and respond with "I did not catch the update."
- Fixed duplicate announcements when a voice transcript arrived more than once.
- Fixed spoken budget amounts to normalize into readable INR values.
- Fixed spoken project-title updates so the workspace title and ledger stay aligned.
- Fixed layout shifts in the workspace when a project had many requirement fields.
- Fixed inconsistent project actions by moving them into one header and overflow menu.
- Fixed history search placement so it appears above the resume hero.
- Fixed oversized history descriptions with compact rows and single-line metadata.

### Documentation

- Added `IMPLEMENTATION.md` with the project schema, endpoint, UI, voice, and testing plan.
- Updated `README.md` with project management, version control, filters, voice timeouts, and the new test suite.
- Updated `docs/API.md` with filter parameters and the metadata, version, restore, and delete endpoints.
- Updated `docs/ARCHITECTURE.md` with project metadata, version retention, workspace history, and voice session internals.
- Updated `docs/Context.md` with the current model fields, endpoint table, UI structure, and test counts.
- Added this changelog with one-line summaries of every shipped feature and fix.
- Confirmed `LICENSE.md` remains the MIT license for the project.
