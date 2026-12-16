# Changelog

All notable changes to BriefReady. Entries are kept short and grouped by date.

## 2026-12-16

### Added

- Public client request board with sanitized request cards.
- "Work on this" flow that starts a developer-owned brief from a client request.
- Client-owned projects with owner-level sharing and separate brief-edit authority.
- Read-only developer and client windows for cross-role review.
- Two-way feedback threads for notes, questions and change requests.
- Client dashboard for shared reviews, open questions and owned requests.
- Answerable developer questions directly on the client dashboard.

### Changed

- Clients are read-only in the developer view; developers keep edit and reply controls.
- Improved card geometry and overflow handling in both cross-role views.
- Consolidated the test suite into four files with 20 tests.
- Rebuilt the report cover and section flow for PDF, DOCX and Markdown.
- Improved voice states, role-separated navigation and action colours.

### Fixed

- Frozen client requests so title, type, timeline and budget cannot be overwritten.
- Workspace crash when analysis started.
- Clients reaching brief-scope edits; scope writes stay developer-only.
- Raw provider errors, rupee glyphs in PDFs, and the request-board error flash.

## 2026-12-15

### Added

- Developer-first accounts, with clients as external reviewers.
- Demo developer and client sign-in cards.
- Client answers on shared links, with owner review before applying.
- Client reply inbox with apply and dismiss actions.
- Role-aware access, feedback and sharing controls.

### Changed

- Default role set to developer for new accounts.
- Share payloads exclude respondent identities and owner fields.
- README and technical docs updated for roles and client answering.

## 2026-12-14

### Added

- Public sample brief with interactive evidence.
- Three-stage workspace: Review scope, Resolve decisions, Finalize brief.
- Named versions with annotations, pinning, restore and diffs.
- Revocable public share links with QR handoff and share preview.
- Private client review with version-specific approval.
- Developer view with section-targeted feedback.
- Client and developer account roles with server-side checks.
- Owner-managed access grants by registered email.
- Groq provider support, model discovery and connection tests.
- Documentation page and refreshed product pages.

### Changed

- Reports rebuilt with an executive summary, evidence, decisions and page numbers.
- Workspace saved as autosaved drafts and grouped project history.
- Semantic action colours unified across the interface.

### Fixed

- Groq connection tests and provider error messages.
- PDF glyph, page-break and title issues.
- Shared-reader autosave and stale resume hints.
- Voice decisions misattributed as client confirmations.
- Budget currency handling and workspace restart behaviour.

## 2026-12-13

### Added

- Project schema with name, type, status, tags, archive flag and version label.
- Project settings and a reusable project header.
- Per-project versions with rename, annotate, pin, restore and guarded delete.
- Deterministic revision diffs.
- Search and filters across projects and history.
- Public share link with preview and QR handoff.
- Follow-up re-checks that verify only new client text.
- Browser-side PDF, DOCX and Markdown exports.
- Autosaved drafts and deep-link project resume.
- Voice session timeout, field updates and INR budget presets.

### Changed

- Home page simplified; technical detail moved to product docs.
- Workspace reorganised into stable tabs and a single project header.
- Version history capped at 40 revisions while keeping pinned and current ones.
- Voice transcripts delivered once per session.

### Fixed

- Repeated voice segments and sessions that never stopped.
- Spoken budget and title updates.
- Workspace layout shifts and inconsistent project actions.
- History search placement and oversized history rows.
