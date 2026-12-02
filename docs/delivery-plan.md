# JobberIO delivery plan and GitHub backlog

Track the active backlog in [GitHub Issues](https://github.com/benmaxlevy/JobberIO/issues). The planning IDs below also appear in the issue bodies. GitHub issues link directly to their prerequisites.

Each user-facing ticket delivers a working feature through the React UI and NestJS API. Include its worker jobs, provider integration, schema migrations, and verification in the same ticket where needed. Validation and shared infrastructure have their own tickets when they produce an independently verifiable result.

## 1. Delivery order

Foundation work can proceed alongside integration validation. Use ticket dependencies to track when provider-specific implementation can start. Keep reliability requirements in the tickets for the features they protect.

The simulated end-to-end workflow marks the feature-complete MVP. Routine sending requires a controlled delivery check. Backup and restore tooling and broad recovery drills are deferred in [#23](https://github.com/benmaxlevy/JobberIO/issues/23).

## 2. Ticket and branch conventions

Track work as GitHub issues and link dependencies directly between tickets. Use descriptive titles such as “Import applications from Gmail.”

Keep all layers of the feature in one branch and one PR. Create one branch per ticket from `master`, using a name such as `123-gmail-sync`. Target `master` in the pull request and include `Closes #123` to link the ticket. Start dependent work from `master` once the prerequisite code is merged.

Every published issue includes the objective, in-scope behavior, relevant product requirement IDs, dependencies, acceptance checklist, verification method, and any unresolved decision. Spikes close with recorded findings and a decision, including a negative result where appropriate. Implementation issues close only when their behavior and necessary tests are delivered.

Use the acceptance statements below as issue checklists. Credentials, real correspondence, résumé contents, and personal contact data do not belong in GitHub issues or fixtures.

## 3. Integration validation

### VAL-01 Validate Google OAuth and Gmail contracts

Dependencies: none. Requirements: F-01, F-02, F-08, F-09.

- Record identity/read/send scopes, callback configuration, refresh-token behavior, and account restriction behavior.
- Validate label-scoped listing and history, including labels applied after delivery. Test historical pagination, invalid checkpoints, message/thread headers, and RFC Message-ID search against a controlled sample.
- Prepare a user-approved controlled-message test and record its result only after exact-message approval; do not use automated test suites for delivery.
- Record sanitized request/response contracts, limitations, and any blocked live check separately from verified behavior.

### VAL-02 Evaluate Exa discovery and research

Dependencies: none. Requirements: F-04, F-05, G-02, G-08.

- Use approximately ten approved applications spanning company sizes and role types, under an explicit request cap.
- Measure user-accepted contact coverage, useful profile evidence, employer freshness, duplicate profiles, and job/company resolution quality.
- Verify current API contracts and account-specific allowances; record request usage and cache opportunities.
- Produce sanitized fixtures and a decision on discovery defaults without adding another provider.

### VAL-03 Validate Hunter identifiers, coverage, and quotas

Dependencies: VAL-02 for representative contacts. Requirements: F-06, G-03, G-08.

- Test only user-selected representative contacts within an explicit allowance.
- Verify supported input identifiers, email verification/confidence fields, no-result semantics, rate limits, API eligibility, and credit accounting.
- Record lookup coverage and manual-entry outcomes; produce sanitized fixtures for success and failure categories.

### VAL-04 Evaluate Ollama structured tasks

Dependencies: none. Requirements: F-02, F-04, F-05, F-07, F-09.

- Assemble a private labeled sample with confirmations, updates, replies, irrelevant mail, and ambiguous examples.
- Measure structured-output validity, extraction accuracy, latency, ranking usefulness, and factual writing across representative task/model settings.
- Record endpoint compatibility, task overrides, timeouts, context limits, prompt versions, and chosen defaults.
- Keep private inputs out of Git; publish only sanitized fixtures and aggregate findings.

### VAL-05 Record integration decisions and implementation contracts

Dependencies: VAL-01–VAL-04. Requirements: decision register and G-01–G-10.

- Resolve or explicitly defer account allowances, import policy, retention, and model selection.
- Document normalized provider contracts and remaining manual paths using measured evidence.
- Establish the initial evaluation baseline and revise affected issue criteria when provider results require changes.
- No unverified capability or account allowance is presented as validated.

## 4. Foundation

### PLAT-01 Bootstrap the workspace and local quality checks

Dependencies: none; use proposed tooling only with its status documented. Requirements: architecture sections 1–2.

- Bootstrap one TypeScript monorepo with a React app in `apps/web`, a NestJS API and separate worker entry point in `apps/backend`, and a shared contracts package. Select React build tooling and document the choice.
- Verify that the frontend and API can build and run independently and that the worker starts through its own entry point.
- Add formatting, type checking, scoped test commands, CI, and a documented local development path.
- Exclude secrets, raw evaluation mail, private résumé files, generated artifacts, and dependency directories from Git.

### PLAT-02 Add Compose deployment and persistent storage

Dependencies: PLAT-01. Requirements: architecture section 9.

- Provide development/production configuration, backend shared image, migration job, service health checks, persistent storage, and optional Ollama profile. Pass provider configuration to the API and worker through backend deployment environment variables.
- Keep PostgreSQL and Redis private in production; document external inference and HTTPS routing.
- Verify clean startup, migration ordering, health/readiness distinction, and persistence across restarts.

### PLAT-04 Implement single-account authentication and settings

Dependencies: VAL-01, PLAT-02. Requirements: F-01, G-01, G-09.

- Implement OAuth state checking, allowlist enforcement, protected routes, secure sessions, logout, and CSRF protections.
- Encrypt Google refresh tokens and expose sanitized connection status. Load provider API keys through backend deployment environment variables.
- Deliver the React sign-in, protected shell, and logout alongside the NestJS session API and account/credential migrations. Verify wrong-account rejection and secret redaction. Add read-only provider health in the slices that use each integration.

### PLAT-05 Implement durable operations and transactional outbox

Dependencies: PLAT-02. Requirements: G-06, G-07; architecture section 4.

- Persist operations and outbox events with domain mutations; dispatch stable jobs and atomically claim operations.
- Create the operation/outbox migrations and add leases, bounded retries, error categories, correlation IDs, cancellation, and safe recovery after Redis loss.
- Verify crashes before/after enqueue and duplicate worker execution without duplicating business effects.
- Provide shared scheduling primitives that send workflows can restrict; do not implement generic blind send retries.

## 5. Application tracker

### APP-01 Deliver manual applications and action queue shell

Dependencies: PLAT-04. Requirements: F-03, F-10.

- Support manual company/application entry, list/filter/detail/edit, notes, priority, and source-attributed hiring events.
- Display hiring status separately from processing/outreach status; preserve corrections and history.
- Ship the React list, detail, and edit views with their API and CRM migrations. Verify creating, finding, and editing an application through the UI.

### APP-02 Import and review applications from Gmail

Dependencies: VAL-01, VAL-04, APP-01, PLAT-05. Requirements: F-01–F-03, F-10, G-07, G-09.

- Ship React label and schedule settings, Sync now, progress and recovery states, and imported applications in the tracker. Include the NestJS API, migrations, and sync worker.
- Scope initial, scheduled, manual, and recovery sync to one configurable Gmail label, defaulting to `Apps`. Handle late labeling, label changes or deletion, duplicate history, and bounded recovery. Persist eligible messages and downstream work before advancing the checkpoint.
- Configure the Ollama endpoint, optional API key, models, and execution limits through backend deployment environment variables. Ship read-only health with the shared client and validated classification/extraction task. Record prompt/schema versions, bound inference concurrency, timeouts and retries, and treat source text as untrusted. Keep known-thread correspondence separate.
- Match conservatively, preserve source-attributed changes, and ship a review UI and API for ambiguous matches and failed extractions. Resume the affected work after correction without duplicating applications. Verify replay, interruption, conflicting evidence, and that off-label bodies are never fetched for application processing.

### APP-05 Resolve companies and contextualize roles

Dependencies: VAL-02, APP-02. Requirements: F-04.

- Show role context and its evidence in React, with a manual description editor and a refresh action. Ship the API, persistence, and contextualization worker together.
- Configure Exa through backend deployment environment variables and expose read-only health. Keep Exa spend, budgets, and usage totals internal. Reserve usage before transport, account for retries and uncertain consumption, and disable paid usage by default. Verify concurrent reservations and exhausted budgets.
- Reuse companies, resolve and validate official domains with evidence, and retrieve bounded job context through Exa or safe URL retrieval.
- Validate posting identity, retain unknowns, support manual descriptions, and continue with incomplete context where valid.
- Test wrong-role results, SSRF/redirect rejection, stale results after a user edit, and resumable context failures.

## 6. Contact discovery

### DISC-01 Discover and review ranked contacts

Dependencies: APP-05. Requirements: F-05, F-10, G-02, G-08, G-10.

- Automatically start after a confident application match or creation and context processing, including incomplete optional context. Ambiguous matches wait for review.
- Generate validated company and application search queries. Enforce query, result, and usage caps, reuse fresh company results, and retain source evidence.
- Normalize profile URLs, deduplicate reliable identities, and rank contacts with evidence and concerns. Review ambiguous matches and persist per-application rankings separately from contact identity.
- Ship the React recommendation list and company history with their API, migrations, and workers. Show progress, profile links, evidence, and prior correspondence. Support selecting, dismissing or restoring, adding manually, and requesting extra searches.
- Verify replay, worker restart, cache expiry, duplicate identities, and unsupported ranking claims. Persist selections for enrichment in COMP-01.

## 7. Composition

### COMP-01 Enrich selected contacts and support manual addresses

Dependencies: VAL-03, DISC-01. Requirements: F-06, G-03.

- Configure Hunter through backend deployment environment variables. Show read-only health, lookup progress, address selection, and manual entry in the contact UI. Queue enrichment durably on selection and apply the shared provider budget.
- Reuse valid cached addresses, then call Hunter only for selected contacts with supported identity evidence.
- Preserve multiple emails and provenance; implement quota/no-result/manual entry, risky review, and invalid-address blocking.
- Verify independent per-contact progress, duplicate selection, prior enrichment outcomes, and rate-limited retry behavior.

### COMP-02 Deliver profile, experience bank, and deterministic templates

Dependencies: APP-01. Requirements: F-07.

- Add profile/preferences, factual experiences with tags/approved paragraphs, template CRUD, and deterministic variable rendering.
- Ship React editors for profile, experiences, and templates with their API and migrations. Provide a preview with unresolved variables flagged.
- Support the defined outreach/reply/follow-up template purposes; do not prepopulate illustrative claims as facts.

### COMP-03 Implement versioned drafts and requested AI edits

Dependencies: COMP-01, COMP-02. Requirements: F-07, G-04.

- Generate per-contact drafts from a template and validated application/contact/profile data. Ship the React composer with API, revision migrations, and personalization worker.
- Add per-contact draft editing, immutable revisions, expected-version conflicts, preview, copy/reset, and revision restore.
- Personalization runs only on request, uses relevant factual context, and preserves the original revision.
- Detect stale AI completions rather than overwriting intervening user edits; verify unsafe or unsupported output requires review.

### COMP-04 Add private résumé and attachment storage

Dependencies: PLAT-02, PLAT-04, COMP-03. Requirements: F-07, F-08.

- Validate upload size/type, sanitize filenames, authorize access, and persist immutable content checksums and metadata.
- Let the user attach/remove files per draft; attachment changes create a new revision.
- Verify path traversal/access rejection and protection of attachment content referenced by an approved or in-flight message.

## 8. Outreach MVP

### SEND-01 Approve, send, and reconcile outreach

Dependencies: VAL-01, COMP-03, COMP-04, PLAT-05. Requirements: F-08, G-04, G-05.

- Ship the React approval and send flow, exact snapshot review, delivery status, and uncertain-send review with the NestJS API, migrations, and worker.
- Persist authorization for the exact recipient, content, and attachments. Cancel unclaimed approvals on edit or revoke. Atomically claim sends and check approval, suppression, address validity, and attachment identity immediately before transport.
- Persist a stable RFC Message-ID, build MIME from the approved snapshot, and record Gmail IDs, audit timestamps, and attempt outcomes.
- Reconcile timeouts after possible acceptance and expired send leases. Inconclusive evidence stays reviewable and blocks a replacement send. Verify stale approval, concurrent claims, and ambiguous delivery with simulated transport.

### SEND-03 Associate replies and deliver the outreach inbox

Dependencies: SEND-01, APP-02. Requirements: F-09, F-10.

- Ship the React inbox and thread view with their API, persistence, and reply worker.
- Associate threads/headers/senders and reliably matched manually sent Gmail messages; review ambiguous associations.
- Classify replies, create response actions, record global stop-request suppression, and display contact history and Gmail links.
- Reply drafts use the same version/approval/send pipeline; test automated versus substantive replies and late arrivals.

### SEND-04 Schedule reviewable follow-ups

Dependencies: SEND-03, COMP-02. Requirements: F-09.

- Suggest at most one follow-up per unanswered outreach thread. Calculate its due date from the latest outreach using the configurable business-day interval, defaulting to five days. Further follow-ups are user-initiated.
- Suppress reminders and queued follow-ups after replies, stop requests, rejection, or newer sends.
- Show due tasks and a draft action in React with the corresponding API and scheduler. Create tasks and drafts; verify boundary dates, deduplication, and suppression again at dispatch.

### SEND-05 Verify the complete workflow with provider fixtures

Dependencies: SEND-04. Requirements: all functional requirements.

- Run confirmation → application → context → discovery → selection → enrichment → draft → approval → simulated delivery → reply end to end.
- Include provider failure/manual recovery, outbox replay, invalid inference, stale approval, and ambiguous delivery variants.
- Use actual PostgreSQL/Redis and enforce disabled live delivery in automated environments; document remaining release blockers.

## 9. Operational readiness

### OPS-01 Complete live progress and operations controls

Dependencies: SEND-05. Requirements: F-10.

- Improve existing status and recovery views with authenticated SSE, reconnect refresh, action prioritization, and consolidated provider usage. Deliver the React updates and NestJS event/operations API together.
- Expose only eligible retries and safe review actions; display uncertain sends distinctly.
- Verify disconnected clients converge to database state and logs/errors do not expose credentials or private bodies.

### OPS-03 Establish the personal-use release baseline

Dependencies: OPS-01, VAL-05. Requirements: product quality/release criteria.

- Re-evaluate the private sample and record detection, contact coverage, enrichment, latency, and human editing effort.
- Document setup, routine use, manual fallbacks, measured costs, known limitations, and remaining targets.
- Complete the explicitly approved controlled delivery check if still outstanding; keep routine sending disabled until it succeeds.
- Review release gates and record which success targets are measured versus still aspirational.

## 10. Definition of done

A feature issue is complete when the workflow can be exercised from the UI, its acceptance criteria and relevant checks pass, and affected failure and recovery states are visible. Keep documentation and configuration current. Follow the [repository code and test rules](../AGENTS.md#code-and-tests). Add tests when they verify meaningful behavior or catch a specific regression. For documentation-only changes, run the relevant documentation checks.

Any external command must preserve approval, usage, and idempotency contracts. No issue is complete by silently omitting a required provider behavior or presenting simulated integration results as live validation.

## 11. Starting tickets

Start with [Gmail validation (#1)](https://github.com/benmaxlevy/JobberIO/issues/1), [Exa validation (#2)](https://github.com/benmaxlevy/JobberIO/issues/2), [Ollama validation (#4)](https://github.com/benmaxlevy/JobberIO/issues/4), and [workspace setup (#6)](https://github.com/benmaxlevy/JobberIO/issues/6) as samples and credentials become available.

Estimate implementation after the validation spikes. The original 58–104 hour range remains a rough planning input, not a delivery commitment or a reason to weaken release gates.
