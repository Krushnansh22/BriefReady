# Changelog

All notable changes to BriefReady are recorded here. Each bullet states one shipped feature or fix.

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
