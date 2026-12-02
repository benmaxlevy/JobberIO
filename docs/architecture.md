# JobberIO architecture and workflow contracts

Status: proposed implementation design. Product requirements and decision status live in [the product specification](product-spec.md). This document defines the contracts that implementation issues must preserve; it is not yet a field-complete Prisma schema or OpenAPI specification.

## 1. Runtime boundaries

Keep the React frontend in `apps/web` and the NestJS backend in `apps/backend` within one TypeScript monorepo. Build and run the frontend and API independently. The frontend uses the REST API and a shared contracts package for request and response types.

The NestJS backend is a modular monolith with separate API and worker entry points sharing domain services, Prisma models, and a backend image. The API validates and persists user commands. The worker executes integrations and asynchronous stages. PostgreSQL owns business state. Redis owns transient queue execution.

```mermaid
flowchart LR
  U[User] --> W[React frontend]
  W --> A[NestJS API]
  A --> P[(PostgreSQL)]
  P --> O[Outbox dispatcher]
  O --> R[(Redis / BullMQ)]
  R --> B[NestJS worker]
  B --> P
  B --> G[Gmail]
  B --> E[Exa]
  B --> H[Hunter]
  B --> L[Ollama]
  P --> N[Change notifications]
  N --> A
  A --> W
```

The notification path above is logical. The initial implementation may poll persisted changes or publish transient notifications after commits; SSE is never the source of truth and requires a state refresh on reconnect.

Provider adapters handle provider-specific protocols, error normalization, and response shapes. Domain services handle decisions, state transitions, validation, deduplication, and scheduling. The LLM has no tools or authority to send messages, mutate records, or enqueue arbitrary work.

## 2. Module responsibilities

| Module | Responsibility |
| --- | --- |
| Auth and users | OAuth, sessions, account restriction, profile, preferences, encrypted credentials |
| Gmail | Import, checkpoints, message normalization, correspondence associations, send transport |
| Applications and companies | Application identity, hiring state, company resolution, context, timeline |
| Contacts and discovery | Contact identity, evidence, search plans, cached results, per-application ranking and selection |
| Enrichment | Selected-contact lookup policy, email provenance, Hunter outcomes and manual alternatives |
| Outreach and templates | Rendering, revisions, approval, send state machine, thread history, follow-ups |
| Attachments | Private storage, validation, immutable content identity and authorized download |
| LLM | Versioned task contracts, model selection, bounded inference, schema/business validation |
| Providers | Exa/Hunter adapters, request accounting, quotas, health and normalized errors |
| Queues and outbox | Durable dispatch, operation identity, leases, retry policy and reconciliation |
| Dashboard, review and events | Actionable tasks, resource reads, progress notifications and manual recovery |

## 3. Independent state models

### Hiring lifecycle

Proposed statuses: `APPLIED`, `ASSESSMENT`, `INTERVIEW`, `OFFER`, `REJECTED`, `WITHDRAWN`, `ACCEPTED`, `CLOSED`. Steps may be skipped. Explicit manual corrections are allowed and recorded. Delayed older messages cannot silently regress a newer status; contradictory evidence creates review work.

Every change records previous/new value, event time, recorded time, source message or user action, and reason in `ApplicationEvent`.

### Processing stages

Track each resumable operation as `PENDING`, `RUNNING`, `SUCCEEDED`, `NEEDS_REVIEW`, `FAILED`, or `CANCELED`, with a stage kind, attempt count, correlation ID, lease metadata, and last error category. `NEEDS_REVIEW` resumes only after its missing input or decision is supplied. Terminal operations do not restart merely because a duplicate job arrives.

The application pipeline is ingestion → classify/extract → match/create → retrieve context → contextualize → plan discovery → search → normalize/rank → contact review. Dependent stages are scheduled on completion; no worker waits for another queued job while holding its own execution slot.

Contact selection then starts a separate operation for each selected contact: reuse/lookup email → draft review → approval → send → monitor reply. One failed lookup leaves other contact workflows runnable.

### Contact association and outreach

`ApplicationContact` tracks recommendation state (`SUGGESTED`, `SELECTED`, `DISMISSED`) and per-application relevance. Contact-wide suppression and correspondence history live separately. UI labels such as “email needed” or “awaiting reply” are derived from underlying records; they are not hiring states.

### Message approval and delivery

```mermaid
stateDiagram-v2
  [*] --> DRAFT
  DRAFT --> APPROVED: Approve exact version
  APPROVED --> QUEUED: Persist send command
  APPROVED --> CANCELED: Revoke or edit
  QUEUED --> CANCELED: Revoke or edit before claim
  QUEUED --> SENDING: Atomic claim and final checks
  SENDING --> SENT: Gmail success recorded
  SENDING --> FAILED: Conclusive non-delivery
  SENDING --> UNCERTAIN: Ambiguous result or expired lease
  UNCERTAIN --> SENT: Delivery evidence reconciled
  UNCERTAIN --> NEEDS_REVIEW: Inconclusive evidence
```

These labels describe an approved send's lifecycle; immutable draft revisions are separate records. A new edit creates a new revision, while the old authorization is canceled if it has not been claimed. Approval and dispatch compare the expected version under database concurrency control. An approved version cannot be edited in place.

If a worker already claimed `SENDING`, cancellation cannot guarantee recall. The UI must show that delivery is underway and prevent edits from being represented as changes to the in-flight message. Any later draft is a separate revision requiring new approval. Unresolved prior delivery blocks a replacement send for that message until reviewed.

Final checks include account authorization, current approval, recipient validity, contact selection and suppression, current attachment checksums, and any follow-up suppression conditions. The worker sends only the persisted snapshot. A unique authorization per version and an atomic state transition prevent concurrent claims; an active-attempt constraint protects the authorization from duplicate execution.

Persist a stable RFC Message-ID before sending. A worker recovering an expired `SENDING` lease reconciles instead of repeating transport. Errors are retryable only when the adapter can establish the request could not have been accepted. Reconciliation uses Gmail identifiers, headers, and content/recipient evidence. An inconclusive search remains unresolved; a reviewer cannot convert “not found” into proof of non-delivery.

## 4. Durable scheduling and idempotency

In one PostgreSQL transaction, persist the domain mutation, operation record, and uniquely identified `OutboxEvent`. The dispatcher claims committed events with a bounded lease, adds a BullMQ job using a stable identifier, and marks successful dispatch. A crash after enqueue but before marking may enqueue again.

Workers therefore check PostgreSQL operation state and claim work atomically. Stable BullMQ IDs are an optimization, not sufficient protection once completed jobs are removed. Deduplicate durable business effects and insert the next outbox event in the same transaction as stage completion.

Leases prevent permanently stuck work. Maintenance recovers expired leases and detects dispatched operations missing from Redis. It can redispatch safe incomplete work from PostgreSQL after queue loss; it must reconcile send uncertainty instead of resending. Cancellation, exhausted retry limits, and manual blocks survive redispatch.

External reads can also consume credits. A crash after provider acceptance may leave usage uncertain; record the attempted request before transport and conservatively retain its usage reservation until reconciled. Do not promise exactly-once billing for Exa or Hunter.

| Queue | Initial concurrency | Responsibility |
| --- | --- | --- |
| `gmail-sync` | 1 | Import and mailbox reconciliation |
| `application-processing` | 2 | Matching and context orchestration |
| `people-discovery` | 2 | Exa searches and profile processing |
| `email-enrichment` | 1 | Selected-contact Hunter requests |
| `llm-inference` | 1 | All inference tasks |
| `outreach-send` | 1 | Approved sends with guarded dispatch |
| `maintenance` | 1 | Outbox/lease recovery, reminders and reconciliation |

Concurrency is configurable. Payloads contain identifiers such as `applicationId`, `discoveryRunId`, `enrichmentAttemptId`, or `approvedMessageId`, not message bodies or credentials.

Transient reads retry with bounded backoff; rate limits respect provider instructions. Invalid credentials, exhausted allowances, contradictory identities, and exhausted inference validation become review tasks. The dispatcher must run independently of the health of the queue it is repairing.

## 5. Gmail synchronization contract

Serialize synchronization per account with a database lease. Capture the baseline history boundary before the initial scan, paginate the bounded import, then catch up from that boundary. Record progress so interruption is resumable.

Scope application ingestion to the configured Gmail label ID. Handle messages already carrying the label and messages tagged after delivery. Confirm current label membership before fetching application message bodies. A missing label pauses application sync, and changing the label starts a bounded import against it with existing deduplication. Known outreach threads use a separate, targeted lookup for correspondence.

For incremental history, durably record eligible message IDs and required downstream work before advancing the checkpoint. Process pagination fully through the checkpoint being committed. Replays are harmless because message identity and downstream operation identity are unique.

Handle disappearing messages as explicit outcomes, not silently swallowed fetch errors. Preserve the old checkpoint until a replacement reconciliation has durably completed. A bounded recovery scan must expose its date range and possible coverage gap for user review. Provider-specific pagination and history behavior must be confirmed in the Gmail validation issue.

## 6. Data model inventory

| Group | Entities and ownership |
| --- | --- |
| Account | `User`, `UserExperience`, `OAuthCredential`, backend-only provider configuration, session records |
| CRM | `Company`, `Application`, `ApplicationContext`, `ApplicationEvent` |
| People | `Contact`, `ContactEmail`, `ApplicationContact` |
| Correspondence | `EmailTemplate`, `OutreachMessage`, `OutreachMessageVersion`, `SendAuthorization`, `SendAttempt`, `GmailMessage`, `Attachment` |
| Synchronization | `MailboxSyncState` |
| Discovery and inference | `DiscoveryRun`, `DiscoveryQuery`, `DiscoveryResult`, `EnrichmentAttempt`, `InferenceRun` |
| Operations | `Operation`, `ProviderRequest`, `OutboxEvent`, `ReviewTask` |

`SendAuthorization` and `Operation` make the original plan's implicit authorization and durable work identities explicit. Final implementation may choose equivalent table names, but must preserve these responsibilities.

A message has immutable revisions; authorization references exactly one revision and attachment content hashes. An attempt references authorization. Attachment content referenced by an approval is immutable and cannot be deleted while a send depends on it.

Store evidence once, referenced by ranking and review records. Provider request logs store usage, latency, outcome, correlation, and source references, not redundant full responses. Inference metadata records task, prompt/schema versions, model, validated outcome, latency, and failure category; retention of private inputs is an explicit policy decision.

Required constraints and indexes:

- Unique `(accountId, gmailMessageId)`, canonical LinkedIn URL when present, and `(applicationId, contactId)`.
- Unique send authorization per message version; at most one active attempt per authorization, enforced in PostgreSQL, using a SQL migration if necessary.
- Unique outbox and operation idempotency keys that survive queue cleanup.
- Index application status/date, company associations, contact history, pending operations, and undispatched outbox events.
- Do not impose identity uniqueness on company/name, role/title/date, or requisition alone without handling legitimate ambiguity and repeat applications.

## 7. Integration and inference contracts

Provider adapters return normalized results and errors categorized as invalid credentials, rate limited, quota blocked, no result, transient, or terminal. Quota reservation and request accounting occur before transport under database concurrency control; concurrent workers cannot each spend the same remaining allowance. Retries also pass usage policy.

Exa search plans enforce query/result bounds and cache identity including company, scope, normalized query, and freshness. Hunter checks selection, current employer evidence, cached addresses, and previous outcomes. No alternate provider is configured.

Each of the six inference tasks has versioned input/output schemas, prompt, model configuration, temperature, token bound, timeout, retry policy, and business validation:

1. Email classification and application extraction.
2. Application contextualization.
3. Discovery planning.
4. Profile interpretation and ranking.
5. User-requested personalization.
6. Reply classification.

Use Zod to validate outputs and then apply domain rules: query bounds, allowed contact IDs, evidence references, unknown fields, and valid categories. Mark imported text as data. Inference receives the minimum relevant context and never provider credentials. Model output cannot independently choose a contact, resolve ambiguous identity, authorize sending, or invoke tools.

## 8. API and frontend contract

REST endpoints cover authentication; Gmail sync/status; application list/detail/edit/events/contextualize/discover/contact selection; contact identity/emails/history; drafts/version edits/personalization/approval; send/reconcile; templates/profile/attachments; dashboard/reviews; provider status/usage; operations/retry; and SSE.

Persisted asynchronous commands return `202 Accepted` with an operation ID and status URL. Synchronous writes return their updated resource and version. Use expected-version checks for edits and approvals, stable command idempotency keys for retriable user commands, and actionable validation/conflict responses. Job retry endpoints inspect domain eligibility and cannot bypass approval or send uncertainty.

Enforce authentication, account ownership, input validation, and session/CSRF protections on every protected command. SSE uses the same authenticated session, emits resource IDs and change types rather than private bodies, and triggers authoritative refetches. REST writes must also update the visible state when SSE is disconnected.

Configure provider API keys, inference endpoint and task models, and provider execution and usage limits through backend deployment environment variables. The frontend can read provider health, sanitized diagnostics, and supported usage metrics. Exa usage totals and spending data stay internal. Google account authorization and Gmail import settings remain in the app.

## 9. Deployment, security, and operations

Compose services: web, API, worker, PostgreSQL, Redis, Caddy, one-shot migration, and optional Ollama profile. API and worker use the same backend image with separate startup commands. Application processes start after successful migrations. PostgreSQL, Redis, attachments, and optional model weights use persistent volumes; production databases and Redis have no public ports.

Configure external Ollama through its base URL without code changes. Use secure HTTP-only sessions, OAuth state validation, refresh-token encryption, secret redaction, and authenticated attachment access. Restrict upload sizes and allowed types; sanitize filenames and prevent path traversal.

Outbound retrieval must reject private/reserved destinations and revalidate redirects and resolved addresses. Keep fetching bounded by timeout, size, and content type. Configured private inference endpoints are an explicit separate integration policy, not a bypass for arbitrary job URLs. UI rendering treats email, profiles, templates, and model text as untrusted content.

Record correlation IDs, stage timings, last successful sync, provider usage, inference failures, queue delay, and uncertain sends without logging private bodies. Database and attachment backup tooling, restore verification, and broad recovery runbooks are deferred.

## 10. Verification strategy

Use deterministic unit tests for identity normalization/matching, templates, business-day calculations, approval checks, and state transitions. Use PostgreSQL/Redis integration tests for transaction boundaries, uniqueness, concurrent claims, queue reconstruction, and worker interruption. Fixture adapters simulate provider errors and ambiguous Gmail acceptance without delivering messages.

Evaluate LLM quality separately on a private, manually labeled sample. Keep sanitized fixtures in the repository and personal mail, credentials, and résumé content outside version control. Record prompt/model versions and distinguish correctness from speed. No model benchmark substitutes for deterministic authorization checks.
