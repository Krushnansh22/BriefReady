# API Reference

BriefReady exposes a small JSON API from the Express server in `server/index.js`. In production the same server also serves the built React app; API routes always take precedence over the SPA fallback.

- **Default base URL (development):** `http://localhost:3001` (or `API_PORT` / `PORT`)
- **Content type:** `application/json`
- **Authentication:** `POST /api/auth/register` and `POST /api/auth/login` return a JWT; protected endpoints require `Authorization: Bearer <token>`.
- **Persistence:** MongoDB stores account profiles and briefs kept by authenticated users. A signed-in workspace autosaves to the owner's history by default and can be switched off; signed-out analyses are never persisted.

For how the analysis is produced, see [ARCHITECTURE.md](ARCHITECTURE.md).

---

## Endpoint summary

| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Public liveness and storage status. |
| `POST` | `/api/auth/register` | Creates an account and returns a JWT. |
| `POST` | `/api/auth/login` | Signs in and returns a JWT. |
| `GET` | `/api/auth/me` | Returns the authenticated user's profile. |
| `GET` | `/api/example` | Returns the illustrative client request (JWT required). |
| `POST` | `/api/analyze` | Runs the full pipeline (JWT required). |
| `POST` | `/api/settings/test-gemini` | Tests a user-supplied Gemini key/model (JWT required). |
| `GET`, `POST` | `/api/briefs` | Lists and saves the authenticated user's projects. |
| `GET`, `PUT` | `/api/briefs/:id` | Restores or updates a versioned project (owner-scoped). |
| `PATCH` | `/api/briefs/:id/meta` | Updates project name, type, status, tags, or archive state. |
| `POST` | `/api/briefs/:id/versions` | Saves the current project state as a named revision. |
| `PATCH` | `/api/briefs/:id/versions/:version` | Renames, annotates, pins, or unpins a revision. |
| `DELETE` | `/api/briefs/:id/versions/:version` | Deletes a guarded non-current revision. |
| `POST` | `/api/briefs/:id/versions/:version/restore` | Restores a revision as a new current revision. |
| `POST` | `/api/briefs/:id/share` | Creates, regenerates, or revokes a public share link. |
| `GET` | `/api/share/:token` | Public sanitized client status view. |
| `POST` | `/api/analyze/recheck` | Re-checks only a pasted client follow-up (JWT required). |
| `POST` | `/api/voice/transcribe` | Optional server speech-to-text fallback (JWT required). |
| `DELETE` | `/api/briefs/:id` | Deletes one authenticated user's brief. |
| `GET` | `*` | Serves `client/dist/index.html` when a production build exists (non-API paths only). |

### Authentication

Registration accepts a name of at least two characters, a valid email address, and a password of at least six characters. Email addresses are normalized to lowercase and must be unique.

```bash
curl -X POST http://localhost:3001/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{"name":"John Doe","email":"john@example.com","password":"password123"}'
```

The successful response contains `{ "token": "...", "user": { ... } }`. Login has the same response shape. Send the token as `Authorization: Bearer <token>` to `/api/auth/me`, `/api/example`, `/api/analyze`, `/api/analyze/recheck`, `/api/voice/transcribe`, `/api/settings/test-gemini`, and the `/api/briefs` routes.

Protected API calls without a valid token return `401`. The browser also redirects unauthenticated visits to `/workspace` and `/briefs` to `/signin`, then returns users to their requested page after sign-in.

### Account and brief endpoints

| Endpoint | Request | Response |
| :--- | :--- | :--- |
| `POST /api/auth/register` | `{ name, email, password }` | `201 { token, user }` |
| `POST /api/auth/login` | `{ email, password }` | `200 { token, user }` |
| `GET /api/auth/me` | Bearer JWT | `200 { user }` |
| `GET /api/briefs` | Bearer JWT; optional `q`, `type`, `status`, `shared`, `sort`, `limit` | `200 { briefs }` — up to 50 lightweight summaries, newest first |
| `POST /api/briefs` | `{ projectTitle, rawPrompt, result, userOverrides, assumptionLedger, projectType?, projectStatus?, tags?, note?, autosave? }` | `201 { brief }` (creates v1) |
| `GET /api/briefs/:id` | Bearer JWT | `200 { brief }` with full `snapshot`, `versions`, and share state |
| `PUT /api/briefs/:id` | Same body as `POST` | `200 { brief }` (appends a version with a diff; `autosave` refreshes the current draft) |
| `PATCH /api/briefs/:id/meta` | `{ projectTitle?, projectType?, projectStatus?, tags?, archived? }` | `200 { brief }` |
| `POST /api/briefs/:id/versions` | `{ label?, note? }` | `201 { brief }` with the new current revision |
| `PATCH /api/briefs/:id/versions/:version` | `{ label?, note?, pinned? }` | `200 { brief }` |
| `DELETE /api/briefs/:id/versions/:version` | Bearer JWT | `200 { brief }`, or `400` when deleting the current revision |
| `POST /api/briefs/:id/versions/:version/restore` | `{ note? }` | `200 { brief }` with the revision restored as a new current version |
| `POST /api/briefs/:id/share` | `{ enabled }` | `200 { shareEnabled, shareToken, shareUpdatedAt }` |
| `GET /api/share/:token` | None (public) | `200 { share }`, or `404` when unknown or revoked |
| `POST /api/analyze/recheck` | `{ result, replyText, forceDegraded? }` | `200 { result }` with new items merged |
| `POST /api/voice/transcribe` | `{ audio, mimeType, language? }` (base64 audio, max 5 MB) | `200 { text }`, or `503` when no provider key is configured |
| `DELETE /api/briefs/:id` | Bearer JWT | `200 { ok: true }`, or `404` if not owned |

Passwords are stored as bcrypt hashes. Tokens are 7-day HS256 JWTs. Every brief operation is scoped to `req.user.id`, so one account cannot read, update, share, or delete another account's briefs.

---

## GET /api/health

Returns service status, whether an AI provider key is configured, and the selected storage mode. Safe for platform health probes.

### Response `200`

```json
{
  "status": "ok",
  "providerConfigured": true,
  "storageMode": "mongodb",
  "persistence": "mongodb_opt_in"
}
```

| Field | Type | Meaning |
| :--- | :--- | :--- |
| `status` | string | Always `"ok"` when the process is serving. |
| `providerConfigured` | boolean | `true` if at least one of `GEMINI_API_KEY` / `OPENAI_API_KEY` is set. |
| `storageMode` | string | `"mongodb"` or `"memory_fallback"`. |
| `persistence` | string | `"mongodb_opt_in"` or `"memory_opt_in"`. |

### Example

```bash
curl http://localhost:3001/api/health
```

---

## GET /api/example

Returns the example request used by the "Load example" button in the UI.

### Response `200`

```json
{
  "label": "Example client message (illustrative)",
  "requestText": "Hi! We need a modern website built quickly for our bakery, Hearth & Crumb.\nWe definitely need a Home page, Menu page, and Contact page with a contact form.\nWe do not need a blog or online payments right now.\nOur designer will send the logo by Friday, and we want to launch by 15 March if all copy is ready on time."
}
```

| Field | Type | Meaning |
| :--- | :--- | :--- |
| `label` | string | Human-readable label for the sample. |
| `requestText` | string | The sample client request. Always treated as illustrative, not as a real client commitment. |

### Example

```bash
curl http://localhost:3001/api/example \
  -H "Authorization: Bearer <token>"
```

---

## POST /api/settings/test-gemini

Validates a user-supplied Gemini API key and model before the browser saves them locally. Requires a Bearer JWT.

### Request body

```json
{
  "apiKey": "AIza...",
  "model": "gemini-2.5-flash"
}
```

| Field | Type | Required | Description |
| :--- | :--- | :---: | :--- |
| `apiKey` | string | Yes | Gemini API key, at least 10 characters. |
| `model` | string | No | Model ID; defaults to `GEMINI_MODEL` or `gemini-2.5-flash`. |

### Response `200`

```json
{
  "ok": true,
  "model": "gemini-2.5-flash",
  "message": "Connection verified! Gemini (gemini-2.5-flash) is ready."
}
```

Failures return `{ "ok": false, "error": "..." }` with `400` (invalid key/model) or `502` (upstream failure).

> **Per-request keys:** `POST /api/analyze` accepts optional `X-Gemini-API-Key` and `X-Gemini-Model` headers. When present, they override the server's Gemini configuration for that analysis only.

---

## POST /api/analyze

Runs the complete 15-step pipeline and returns an auditable analysis.

### Request body

```json
{
  "requestText": "We need a website with Home and Contact pages. No blog. Launch by 15 March.",
  "forceDegraded": false,
  "idempotencyKey": "optional-client-key"
}
```

| Field | Type | Required | Constraints | Description |
| :--- | :--- | :---: | :--- | :--- |
| `requestText` | string | Yes | 1–25,000 characters, not whitespace-only, no control characters except `\n` `\r` `\t` | The raw client request. |
| `forceDegraded` | boolean | No | — | Skips all AI calls and uses the deterministic rules-only extractor. Intended for tests, demos, and offline use. |
| `idempotencyKey` | string | No | ≤ 128 characters | Accepted and carried through the input guard for future de-duplication. It does not currently cache responses. |

`additionalProperties` is `false`, so unknown fields are rejected with `400`.

### Example request

```bash
curl -X POST http://localhost:3001/api/analyze \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{
    "requestText": "We need a website with Home and Contact pages. No blog. Launch by 15 March if copy is ready."
  }'
```

### Response `200` (abridged example)

```json
{
  "analysisId": "an_7f3c2a91d0b4",
  "requestHash": "9c1f0e7ab24d55a3",
  "originalRequest": "We need a website with Home and Contact pages. No blog. Launch by 15 March if copy is ready.",
  "mode": "ai_verified",
  "provider": "gemini",
  "isProjectRequest": true,
  "nonProjectReason": null,
  "context": {
    "domains": ["web"],
    "projectShape": "new_build",
    "deliveryModel": "unknown",
    "confidence": 0.91
  },
  "flags": {
    "degradedMode": false,
    "isLowSignal": false,
    "coversEssentials": false
  },
  "counts": {
    "confirmed": 2,
    "unclear": 1,
    "missing": 3,
    "userConfirmed": 0,
    "questions": 5
  },
  "items": [
    {
      "id": "REQ-001",
      "category": "deliverable",
      "description": "Home and Contact pages",
      "priority": "must",
      "status": "confirmed",
      "reasonCode": "VERIFIED_STATEMENT",
      "reasonText": "Quotation located in original request, polarity/conditions matched, and semantic entailment confirmed.",
      "ambiguousTerms": [],
      "isExclusion": false,
      "hideQuote": false,
      "origin": "client_request",
      "evidence": {
        "quote": "We need a website with Home and Contact pages",
        "start": 0,
        "end": 45
      },
      "verification": {
        "matchType": "exact_offset",
        "verified": true,
        "l1Passed": true,
        "l2Verdict": "entails",
        "l3Passed": true
      }
    },
    {
      "id": "REQ-003",
      "category": "date",
      "description": "Launch by 15 March",
      "priority": "must",
      "status": "unclear",
      "reasonCode": "NEGATED_OR_QUALIFIED",
      "reasonText": "Quote includes condition (if) omitted from the claim.",
      "ambiguousTerms": [],
      "isExclusion": false,
      "hideQuote": false,
      "origin": "client_request",
      "evidence": {
        "quote": "Launch by 15 March if copy is ready.",
        "start": 55,
        "end": 89
      },
      "verification": {
        "matchType": "exact_document",
        "verified": true,
        "l1Passed": false,
        "l2Verdict": "not_evaluated",
        "l3Passed": true
      }
    }
  ],
  "conflicts": [],
  "missingEssentials": [
    {
      "id": "GAP-GEN_BUDGET",
      "fieldId": "gen_budget",
      "domain": "general",
      "label": "Budget range or ceiling",
      "tier": "essential",
      "status": "missing",
      "isDelegated": false,
      "dependsOn": null,
      "questionText": "Do you have a target budget range or ceiling for this project, in ₹ (INR)?",
      "whyItMatters": "Budget determines whether to propose a lean MVP or full-featured build.",
      "factorScores": {
        "scope": 2,
        "deliveryDependency": 1,
        "acceptance": 1,
        "reworkRisk": 2,
        "budget": 3,
        "deadline": 1,
        "implementationUncertainty": 1
      },
      "reasonCode": "MISSING_ESSENTIAL_DECISION",
      "reasonText": "Essential project decision is absent from the request and blocks a reliable estimate or definition of done.",
      "origin": "system_gap_check"
    }
  ],
  "recommendedConsiderations": [],
  "suggestions": [],
  "questions": [
    {
      "id": "GAP-GEN_BUDGET",
      "fieldId": "gen_budget",
      "isEssential": true,
      "dependsOn": null,
      "conditional": false,
      "question": "Do you have a target budget range or ceiling for this project, in ₹ (INR)?",
      "whyItMatters": "Budget determines whether to propose a lean MVP or full-featured build.",
      "linkedItemIds": ["GAP-GEN_BUDGET"],
      "score": 15.1,
      "dominantFactor": "Budget alignment",
      "dominantFactorKey": "budget",
      "priorityBand": "P0 Critical",
      "source": "missing_gap",
      "rank": 1,
      "displayId": "Q-01"
    }
  ],
  "brief": {
    "overview": {
      "domains": ["web"],
      "projectShape": "new_build",
      "deliveryModel": "unknown",
      "targetDeadline": {
        "value": "To be confirmed",
        "quote": null,
        "status": "tbc"
      },
      "budget": {
        "value": "To be confirmed",
        "quote": null,
        "status": "tbc"
      },
      "responsibilities": [
        {
          "value": "To be confirmed",
          "quote": null,
          "status": "tbc"
        }
      ]
    },
    "confirmedRequirements": [],
    "confirmedExclusions": [],
    "needsClarification": [],
    "missingDecisions": [],
    "userDecisions": [],
    "assumptionLedger": []
  },
  "deliverablesChecklist": {
    "confirmed": [],
    "provisional": []
  },
  "markdown": "# Project Brief (Draft for Review)\n\n- **Domains:** web\n- **Target Deadline:** To be confirmed\n…",
  "stageTimings": {
    "extractMs": 2100,
    "verifyMs": 980,
    "gapMs": 420,
    "totalMs": 3500
  }
}
```

> Values in the example are illustrative. Real counts, IDs, and quotes depend on the input and provider output.

### Top-level fields

| Field | Type | Description |
| :--- | :--- | :--- |
| `analysisId` | string | `an_` + 12 random hex characters. |
| `requestHash` | string | First 16 hex characters of the SHA-256 of the request. |
| `originalRequest` | string | The immutable input, preserved for evidence highlighting. |
| `mode` | `"ai_verified"` \| `"degraded_rules_only"` | Whether AI verification ran. |
| `provider` | string | Active provider, `rules_only`, or a model-qualified name such as `gemini:gemini-2.5-flash`. |
| `isProjectRequest` | boolean | `false` for recipes, complaints, stories, and similar text. |
| `nonProjectReason` | string \| null | Explanation when `isProjectRequest` is `false`. |
| `context` | object | `domains` (1–3), `projectShape`, `deliveryModel`, `confidence` (0–1). |
| `flags` | object | `degradedMode`, `isLowSignal`, `coversEssentials`. |
| `counts` | object | Item counts by state plus question count. |
| `items` | array | Every extracted requirement with status, reason, evidence, and verification detail. |
| `conflicts` | array | Detected quantity conflicts. |
| `missingEssentials` | array | Essential decisions never stated. |
| `recommendedConsiderations` | array | Recommended decisions, collapsed in the UI. |
| `suggestions` | array | Up to three non-mandatory suggestions from Call 3. |
| `questions` | array | Ranked client questions, maximum 8. |
| `brief` | object | Structured draft brief. |
| `deliverablesChecklist` | object | `confirmed` and `provisional` deliverables. |
| `markdown` | string | Server-rendered Markdown brief. |
| `stageTimings` | object | Milliseconds for extraction, verification, gaps, and total. |

### Item fields

| Field | Type | Description |
| :--- | :--- | :--- |
| `id` | string | Stable requirement ID (`REQ-nnn` from the model or fallback). |
| `category` | enum | `deliverable`, `feature`, `constraint`, `date`, `responsibility`, `exclusion`, `budget`, `quality`. |
| `description` | string | The proposed requirement text. |
| `priority` | enum | `must`, `should`, `could`. |
| `status` | enum | `confirmed`, `unclear`, `missing`, `user_confirmed`. |
| `reasonCode` | string | Machine-readable reason (see below). |
| `reasonText` | string | Human explanation shown in the UI. |
| `ambiguousTerms` | array | `{ term, prompt }` entries for vague language. |
| `isExclusion` | boolean | True for a verified out-of-scope item. |
| `hideQuote` | boolean | True when the quotation could not be located. |
| `origin` | string | `client_request` or `user_decision`. |
| `evidence` | object | `quote`, `start`, `end` (UTF-16 offsets; `-1` when unlocated). |
| `verification` | object | `matchType`, `verified`, `l1Passed`, `l2Verdict`, `l3Passed`. |

### Status and reason codes

| Code | Status produced | Meaning |
| :--- | :--- | :--- |
| `VERIFIED_STATEMENT` | `confirmed` | All gates passed. |
| `EXCLUSION_CONFIRMED` | `confirmed` | Client explicitly excluded the item. |
| `UNLOCATED` | `unclear` | Quote could not be located; quote is hidden. |
| `NEGATED_OR_QUALIFIED` | `unclear` | Negation, condition, or quantifier mismatch. |
| `OPTIONAL_FEATURE` | `unclear` | Framed as optional or nice-to-have. |
| `PARTIAL_SUPPORT` | `unclear` | Quote supports only part of the claim. |
| `CONTRADICTED_BY_QUOTE` | `unclear` | Quote opposes the claim. |
| `UNSUPPORTED_BY_QUOTE` | `unclear` | No semantic entailment. |
| `MISSING_GROUNDING` | `unclear` | Numbers, dates, or actors not in the quote. |
| `AMBIGUOUS_QUALIFIER` | `unclear` | Contains a vague term such as "modern". |
| `CONFLICTING_REQUIREMENTS` | `unclear` | Conflicts with another statement. |
| `DEGRADED_RULE_BASED` | `unclear` | AI verification unavailable. |
| `MISSING_ESSENTIAL_DECISION` | `missing` | Essential decision not stated by the client. |
| `USER_CONFIRMED` | `user_confirmed` | Human decision recorded in the ledger. |

### Question fields

| Field | Type | Description |
| :--- | :--- | :--- |
| `id` | string | `GAP-…`, `CONF-n`, or `Q-ITEM-…`. |
| `fieldId` | string | Canonical field or generated item key. |
| `isEssential` | boolean | Guarantees inclusion within the cap. |
| `dependsOn` | string \| null | Prerequisite `fieldId`. |
| `conditional` | boolean | True when the question depends on another. |
| `question` | string | Client-facing wording. |
| `whyItMatters` | string | Reason shown in the UI and copy. |
| `linkedItemIds` | array | Items or gaps this question resolves. |
| `score` | number | Weighted 7-factor score. |
| `dominantFactor` / `dominantFactorKey` | string | Largest weighted contribution. |
| `priorityBand` | string | `P0 Critical`, `P1 High`, or `P2 Medium`. |
| `source` | string | `missing_gap`, `conflict`, or `unclear_item`. |
| `rank` / `displayId` | number / string | Final order and `Q-01`-style label. |

### Conflict fields

| Field | Type | Description |
| :--- | :--- | :--- |
| `id` | string | `CONF-n`. |
| `category` | string | Requirement category containing the conflict. |
| `itemAId`, `itemBId` | string | The two conflicting items. |
| `detailA`, `detailB` | string | Raw conflicting values (e.g. `"2 weeks"`, `"6 weeks"`). |
| `question` | string | Disambiguating question, ranked highest by ICQP. |

### Brief fields

| Field | Type | Description |
| :--- | :--- | :--- |
| `overview` | object | Domains, shape, delivery model, deadline, budget, responsibilities. Unresolved values are `To be confirmed`. |
| `confirmedRequirements` | array | Confirmed non-exclusions with verbatim quotes. |
| `confirmedExclusions` | array | Confirmed out-of-scope items. |
| `needsClarification` | array | Unclear items with reasons; quotes may be `null`. |
| `missingDecisions` | array | Essential gaps rendered as `To be confirmed`. |
| `userDecisions` | array | Human decisions; only populated when the caller supplies them. |
| `assumptionLedger` | array | Ledger entries; the server pipeline starts empty. |

### Degraded-mode example

```bash
curl -X POST http://localhost:3001/api/analyze \
  -H "Authorization: Bearer <token>" \
  -H "Content-Type: application/json" \
  -d '{
    "requestText": "Build a modern website quickly for our bakery. Home and Contact pages, no blog.",
    "forceDegraded": true
  }'
```

Expected characteristics:

- `flags.degradedMode` is `true`.
- `mode` is `"degraded_rules_only"`.
- `counts.confirmed` is `0`.
- `markdown` contains `To be confirmed`.
- Gap detection, questions, and the checklist still populate.

---

## Versioned briefs and sharing

### `GET /api/briefs`

Returns up to 50 owner-scoped project summaries: title, a short prompt excerpt, project type/status labels, tags, version tag, domains, counts, `currentVersion`, and share state. Full `snapshot` and `versions` are omitted so the library stays light; fetch a single brief before resuming it.

| Query | Meaning |
| :--- | :--- |
| `q` | Case-insensitive match on project title, request text, tags, and version label. |
| `type` | One of `website`, `mobile_app`, `ui_ux_design`, `api_backend`, `ai_ml`, `general`. |
| `status` | One of `draft`, `in_review`, `shared`, `archived`. |
| `shared` | `true` or `false` to keep only shared or unshared projects. |
| `sort` | `recent` (default) or `oldest`. |
| `limit` | 1–50; defaults to 50. |

### `PATCH /api/briefs/:id/meta`

Renames a project or updates its `projectType`, `projectStatus`, `tags`, or `archived` flag. Setting `projectStatus: "shared"` is reserved for the share endpoint, which keeps the stored status in sync when a link is created or revoked. Unknown fields, invalid enum values, and tags outside the allowed shape return `400`; a non-owner receives `404`.

### `POST /api/briefs/:id/versions`

Snapshots the current state as a new revision and makes it current. Accepts an optional `label` (shown in the version tag, for example `v3 · Client review`) and `note`. Pinned revisions and the current revision are never pruned; older unnamed revisions are trimmed past the 40-version cap.

### `PATCH /api/briefs/:id/versions/:version`

Renames (`label`), annotates (`note`), or pins (`pinned: true|false`) a stored revision without changing its snapshot.

### `DELETE /api/briefs/:id/versions/:version`

Deletes a guarded non-current revision. The current revision returns `400` so the workspace always has a live state to restore.

### `POST /api/briefs/:id/versions/:version/restore`

Restores a revision's snapshot, overrides, and ledger as a **new** current revision, preserving the audit trail instead of rewriting history. Accepts an optional `note` for the restore reason.

### `PUT /api/briefs/:id`

The body mirrors `POST /api/briefs`. Each accepted update appends a version record containing a snapshot, the ledger and override state at that moment, the four counts, and a deterministic diff against the previous version. `currentVersion` always points at the newest revision. Ownership is enforced before any write; a non-owner receives `404`.

Passing `"autosave": true` marks the revision as a live draft: repeated autosaves refresh that draft in place instead of appending, and a later explicit save promotes it to a named revision. This keeps one workspace row per session in the user's history.

### `POST /api/briefs/:id/share`

`{ "enabled": true }` creates a fresh share token (regenerating replaces the old one). `{ "enabled": false }` clears the token so previously distributed links return `404`. Responses include `shareEnabled`, `shareToken`, and `shareUpdatedAt`.

### `GET /api/share/:token`

Public, rate-limited, and read-only. The payload is sanitized: no owner ID, email, password hash, JWT, API keys, or raw prompt. It contains the project title, verified items with client quotes, team decisions, open items, ranked questions, counts, version metadata, ledger, and the latest diff. Revoked or unknown tokens return `404`.

---

## `POST /api/analyze/recheck`

Re-runs verification over **only** the new client reply and merges the result into the existing analysis. Prior items, ledger entries, and overrides are preserved; new statements still require a verbatim quote and every EGRV gate before becoming `Confirmed`. New requirements are renumbered `REQ-R###` and deduplicated against existing items.

Request body: `{ result, replyText, forceDegraded? }`. Returns `200 { result }` with a `followUps` entry recording the re-checked text. A missing base `result` or empty `replyText` returns `400`.

---

## `POST /api/voice/transcribe`

Optional fallback for browsers without the Web Speech API. Accepts base64-encoded audio (max 5 MB) plus `mimeType` and an optional two-letter `language`, and returns `{ text }`. Requires the server's OpenAI key; without one it returns `503`. Audio is transcribed and discarded — it is never persisted.

---

## Error responses

All errors return JSON with an `error` string. The input text is never echoed back and stack traces are never exposed.

| Status | When | Example message |
| :--- | :--- | :--- |
| `400` | Invalid body, unknown fields, empty text, control characters, malformed JSON. | `"Please paste a client project request before analyzing."` |
| `401` | Missing, expired, or invalid JWT on a protected endpoint. | `"Authentication required. Please sign in."` |
| `409` | Registration email is already in use. | `"An account with this email already exists."` |
| `413` | Request exceeds the character limit. | `"Request exceeds the 25,000 character limit."` |
| `429` | Rate limit exceeded. | `"Rate limit exceeded. Please wait 42s before trying again."` |
| `500` | Unexpected pipeline or server failure. | `"Analysis could not be completed. Your input was preserved — please retry."` |

### Example error

```json
{
  "error": "Please paste a client project request before analyzing."
}
```

### Rate limiting

- Applied per client IP (`req.ip`).
- Default: **30 requests per 60 seconds**, configurable with `RATE_LIMIT_MAX_REQUESTS` and `RATE_LIMIT_WINDOW_MS`.
- The limiter is checked before input validation, so rejected requests still consume quota.
- State is in memory and resets when the process restarts.

---

## HTTP behaviour and headers

- **Body limit:** 8 MB (`express.json({ limit: '8mb' })`) to accommodate the optional 5 MB voice clip plus base64 overhead. Request text, brief snapshots, and audio each enforce their own stricter size limits.
- **Response headers:** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, and a restrictive `Content-Security-Policy`.
- **SPA fallback:** any `GET` path that does not start with `/api/` returns `client/dist/index.html` when a build exists.
- **No CORS middleware:** the UI is served same-origin. A separate frontend origin would need a proxy or explicit CORS configuration.

---

## Environment variables affecting the API

| Variable | Default | Effect |
| :--- | :--- | :--- |
| `PORT` | `3001` | Listen port. |
| `JWT_SECRET` | random per process in development | Signs sessions; required in production. |
| `MONGODB_URI` | — | Enables MongoDB storage; required in production. Empty uses the in-memory store outside production. |
| `MONGODB_DB_NAME` | `briefready` | Database name when the URI has no path database. |
| `PRIMARY_PROVIDER` | `gemini` | Provider order; the other configured provider becomes the fallback. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | —, `gemini-2.5-flash` | Gemini credentials and model. |
| `OPENAI_API_KEY`, `OPENAI_MODEL` | —, `gpt-4o-mini` | OpenAI credentials and model; the key also enables `/api/voice/transcribe` (`whisper-1`). |
| `MAX_REQUEST_CHARS` | `25000` | Input length limit. Also update `AnalysisInputSchema` if raised. |
| `RATE_LIMIT_WINDOW_MS` | `60000` | Rate-limit window. |
| `RATE_LIMIT_MAX_REQUESTS` | `30` | Requests per window. |
| `PROVIDER_TIMEOUT_MS` | `45000` | Per-call provider timeout. |

See the [README](../README.md#environment-variables) for setup guidance.
