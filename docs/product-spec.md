# JobberIO product specification

Status: proposed implementation baseline, formalized from the project plan on 2026-12-02. Requirements below capture the intended product; proposed defaults and unresolved decisions remain explicitly marked.

## 1. Purpose and user

JobberIO consolidates the workflow after a job application has been submitted externally. It replaces repeated navigation between Gmail, people search, email enrichment, writing tools, and an application tracker.

The product serves one authorized Google account. It is personal-use software, self-hosted with Docker Compose, with a target of zero additional recurring provider expenditure.

The user retains three decisions:

1. Select appropriate contacts.
2. Review and personalize each message.
3. Approve each outgoing message, including replies and follow-ups.

Everything else should be automated when evidence, configured limits, and provider availability permit it. Missing information and failed operations become resumable review tasks.

## 2. Scope and release boundaries

### Usable MVP

The first usable release supports Google authentication; Gmail and manual application ingestion; application review and correction; company and job context; Exa contact discovery; contact selection; Hunter or manual email entry; deterministic templates and optional Ollama personalization; immutable message approval; Gmail sending and uncertain-send reconciliation; reply monitoring; and follow-up tasks.

Durable scheduling, credential protection, provider usage limits, manual recovery, and safe sending belong in the first implementation of the features they protect. They are release requirements, not later hardening tasks.

Initial support includes a reusable profile, factual experience bank, résumé attachment, per-contact drafts, application timeline, and contact-level correspondence history. UI breadth can grow incrementally; these functions do not require seven complete screens before the first vertical slice works.

### After the MVP

Expand evaluation datasets, improve measured contact relevance and writing quality, refine dashboard prioritization and operational reporting, and streamline repetitive interactions. Do not add providers or autonomous actions as a shortcut around validation failures.

### Excluded

Automatic job applications, job recommendations, LinkedIn scraping or messaging automation, mass outreach, unapproved sending, secondary discovery or enrichment providers, multi-tenancy, billing, autonomous LLM agents, vector databases, microservices, Kubernetes, and a general-purpose Gmail client.

## 3. Non-negotiable constraints

| ID | Requirement |
| --- | --- |
| G-01 | Restrict all business data and commands to the single configured Google account. |
| G-02 | Use Exa exclusively for automated people discovery and Hunter exclusively for automated email enrichment. |
| G-03 | Enrich only explicitly selected contacts. Never guess an email address. |
| G-04 | Bind every send authorization to an immutable recipient, subject, body, and attachment snapshot. |
| G-05 | Never blindly retry a send whose delivery outcome may be ambiguous. |
| G-06 | Keep PostgreSQL authoritative; queues and LLM output cannot independently determine business state. |
| G-07 | Never switch providers automatically. Expose failures and manual alternatives. |
| G-08 | Enforce configured usage limits before provider requests. Free allowances and pricing remain unverified until validation. |
| G-09 | Treat all imported email, job text, and profiles as untrusted data. |
| G-10 | Retain source evidence, history, and user corrections. Unknown information stays unknown. |

## 4. Functional requirements

### F-01 Account setup and configuration

Authenticate through Google OAuth with validated state and a single-account allowlist. Request only the permissions needed for identity, relevant Gmail reads, and approved sends. Encrypt refresh tokens at rest, keep provider secrets in the backend, and expose configured/healthy status rather than secret values.

Set provider API keys, inference endpoint and task models, and provider execution and usage limits through backend deployment environment variables. In-app onboarding covers Google account authorization, profile setup, and Gmail import. The app shows read-only provider health and manual recovery paths. Exa spending, budgets, and usage totals are internal. Health checks must distinguish unavailable, misconfigured, and usage-blocked providers. A failed integration must not block unrelated manual work.

### F-02 Gmail ingestion

Support initial historical import, scheduled incremental synchronization, and manual synchronization. Proposed defaults are 90 days and five-minute polling. Use one configurable Gmail label for application ingestion, defaulting to `Apps`. Apply that label to historical import, polling, manual sync, and recovery. Verify label membership before fetching message content for application processing. If the configured label is missing or deleted, pause application sync and show a setup action. When the label changes, run a bounded import for the new label and deduplicate against existing records.

Persist Gmail messages idempotently by account and message ID. Advance the persisted History ID only after all relevant changes through that checkpoint are durably recorded. Recover an invalid checkpoint with bounded reconciliation and surface any coverage gap. Do not imply a full mailbox recovery from a bounded scan.

Use deterministic relevance filters before LLM classification within the selected label. Outreach correspondence is tracked separately through known Gmail threads. Combine classification and extraction where practical. Support confirmation, rejection, assessment, interview, offer, application update, recruiter outreach/reply, automated reply, out of office, irrelevant, and unknown classifications.

Model confidence is an uncalibrated heuristic. Missing identifiers, contradictions, and invalid output must trigger deterministic validation or review regardless of confidence.

### F-03 Applications and lifecycle

Support manual creation, searchable/filterable lists, detail views, corrections, notes, priority, and a source-attributed timeline. Store company, original role title, department, requisition ID, job URL and description, location, optional compensation, application date, hiring status, source, and context.

Match conservatively using, in order: existing Gmail association; company and requisition; canonical job URL; company, normalized title, location, and application date; manual review. Conflicting strong identifiers require review rather than lower-confidence matching. Repeated applications to one posting may be distinct submissions.

Hiring status is independent of outreach and processing state. An interested recruiter does not imply an interview. A rejection preserves contact and correspondence history and suppresses application follow-ups.

### F-04 Company and role context

Reuse company records and locally known domains. Use Exa to resolve unknown companies and retrieve job context. Store evidence supporting the employer domain before Hunter use. Check retrieved postings against role, company, location, and requisition evidence; ambiguous matches require review.

Accept manual job descriptions and allow discovery with incomplete context. Normalize function, seniority, department, specializations, technical skills, employment type, geography, company size, early-career relevance, and a summary. Do not fabricate missing facts.

### F-05 Contact discovery and review

Start discovery automatically once an application is confidently matched or created and context processing finishes, even if optional context is missing. Pause for review when application identity is ambiguous. Separate reusable company-level searches from application-specific searches. Generate a bounded plan, initially three to five queries with at most ten results per query. Reuse fresh company results; the proposed cache lifetime is 30 days. Additional searches require a user request or a recorded reason and remain subject to budgets.

Preserve source URLs, original evidence, retrieval time, provider identity, and the context used for ranking. Normalize profile URLs, deduplicate canonical LinkedIn identities, and treat name/employer matches conservatively. Current employment is evidence to evaluate, not a guaranteed fact.

Rank by role relevance, function, seniority, location, specialization, and employment evidence. Show reasons, evidence, concerns, and previous correspondence alongside the score. Scores estimate relevance, not reply likelihood. Never automatically select contacts.

Allow selection, dismissal for an application, manual contact entry, profile inspection, and further discovery. A dismissed contact remains in company history but is excluded from repeat recommendations for that application unless explicitly restored.

### F-06 Email enrichment

Selection checks existing usable email addresses before requesting Hunter. Use a provider-supported identifier verified in Phase 0, or name plus a validated employer domain. Preserve multiple addresses with source, confidence, verification status, timestamps, and preference.

No result or exhausted allowance creates a manual-entry action. Invalid credentials disable automated enrichment until corrected. Transient errors have bounded retries; rate limits respect provider instructions. Risky addresses require explicit review and invalid addresses cannot be sent to. One blocked contact must not block other selected contacts.

### F-07 Profile, templates, and drafts

Maintain factual experiences, tags, approved paragraphs, education, graduation date, professional summary, résumé, and writing preferences. User-confirmed facts are the source for personalization; illustrative experiences in the original plan are not preloaded as verified claims.

Render template variables deterministically without inference, and flag unresolved variables before approval. Support recruiter, university recruiter, manager, founder, follow-up, and reply use cases. Each contact gets an individually editable draft.

AI edits are explicit user requests: personalize by company, role, or contact; select relevant experience; rewrite a paragraph; shorten; adjust style; or draft a follow-up. Preserve prior revisions and allow reverting. Only relevant profile and correspondence context goes to inference.

### F-08 Approval and delivery

Review the exact recipient, subject, content, and attachments individually. Any edit creates a new version and invalidates approval for the edited draft. Persist authorization before scheduling delivery.

Use standards-compliant MIME and record the stable RFC Message-ID, approved snapshot, approval time, attempt state, Gmail identifiers, and successful send time. Concurrent requests and duplicate jobs must not produce multiple send attempts for the same authorization.

Ambiguous delivery becomes `UNCERTAIN`. Reconcile against Gmail evidence before another attempt; a missing search result alone is not proof of non-delivery. Unresolved outcomes remain visible and require manual review. The product does not claim exactly-once delivery across Gmail and PostgreSQL.

### F-09 Correspondence and follow-ups

Associate replies using Gmail thread IDs, message headers, and sender information. Include manually sent Gmail messages where association is reliable; ambiguous associations require review. Classify positive, action-required, neutral, negative, out-of-office, automated, stop-request, and unknown responses.

An explicit stop request suppresses future outreach to that contact across applications. Automated acknowledgments and out-of-office messages do not count as substantive replies. Suggest at most one follow-up per unanswered outreach thread, by default five business days after the most recent outreach. Further follow-ups are initiated by the user. Every follow-up requires approval.

Suppress follow-ups after substantive replies, stop requests, application rejection, or a newer sent message. Recheck these conditions immediately before dispatch, not only when creating a reminder. Account timezone and business-day semantics must be defined before implementation.

### F-10 Action queue and operations

Surface incoming replies, contact reviews, drafts awaiting approval, missing emails, follow-ups, ambiguous records, provider failures, and uncertain sends. Prioritize by application importance, urgency, and age.

Provide application details, company/contact history, a focused outreach inbox, profile/templates, review tasks, and settings/operations as the seven target views. Show synchronization health, usage limits, recent jobs, and eligible manual retries. Updates may use SSE; reconnecting clients reload authoritative state.

## 5. Quality and release criteria

The MVP release requires an automated fixture-driven path from confirmation ingestion through discovery, selection, enrichment, draft approval, simulated send, and reply import. Tests must exercise replay, interruption, conflicting identifiers, exhausted budgets, invalid model output, stale approvals, concurrent sends, and ambiguous delivery.

Use actual PostgreSQL and Redis for integration tests. Automated tests must never deliver real email. A separate controlled delivery check is required before enabling routine sending, with explicit approval of the exact test message.

Secrets and sensitive message bodies must not appear in ordinary application logs. Backup and restore tooling and deployment-wide recovery drills are deferred beyond the MVP.

| Outcome | Target | Measurement |
| --- | --- | --- |
| Active time per application | 2–3 minutes | Measure user review/edit/approval time, separately from background latency |
| Confirmation detection recall | At least 95% | Compare imported confirmations with a manually reviewed sample inside the configured Gmail label |
| Useful contact coverage | At least 80% | Fraction of evaluated applications with a user-accepted relevant contact |
| Duplicate deliveries | Zero | Audit sent message identities and incident reports |
| Additional recurring provider spend | $0 | Compare metered requests and account billing against configured allowances |
| Authorized outgoing messages | 100% | Every delivered message traces to its exact approved version |

These are evaluation targets, not validated performance claims. Also track corrections, enrichment coverage, selected/suggested contacts, substantive replies, and interviews without attributing causation to automation alone.

## 6. Decision register

| Decision | Status | Proposed resolution or next action |
| --- | --- | --- |
| Single user, personal use, self-hosting | Established | One authorized Google account; Docker Compose |
| Backend and persistence | Established | NestJS, TypeScript, PostgreSQL, Prisma |
| Queues and provider restrictions | Established | BullMQ/Redis; Gmail, Exa, Hunter, Ollama only for their specified roles |
| Repository and application boundaries | Confirmed | One monorepo with a React frontend and a separate NestJS API. The worker shares the NestJS backend codebase |
| Frontend build tooling and UI libraries | Open | Choose during workspace setup |
| Workspace, events, reverse proxy | Proposed | pnpm workspaces, SSE, Caddy |
| Sync and caching defaults | Proposed | 90-day import; five-minute sync; 30-day company discovery cache |
| Follow-up policy | Proposed | Five Monday–Friday business days in the configured account timezone; holidays excluded initially |
| Private access | Proposed | Homelab network or VPN; HTTPS for external access |
| Inference model and task overrides | Open | Evaluate extraction, ranking, and writing separately; select from measured results |
| Exa/Hunter allowances and costs | Open | Verify account-specific limits before enabling automated paid requests |
| Paid spending ceiling | Proposed | $0 by default; explicit configuration required to permit paid usage; do not inherit the illustrative $10 Exa budget |
| Gmail application ingestion | Confirmed | One configurable Gmail label, defaulting to `Apps` |
| Provider configuration | Confirmed | Configure API keys, inference endpoint and models, and provider limits through backend deployment environment variables. The app exposes read-only health. |
| Discovery trigger | Confirmed | Automatic after a confident application match and context processing. Ambiguity pauses for review |
| Follow-up limit | Confirmed | One suggestion per unanswered thread, after five business days by default |
| Reapplication matching window | Open | Choose a conservative policy using real confirmation examples |
| Data retention and deletion | Open | Define retention for raw mail, evidence, résumé files, and inference inputs before routine mailbox import |
| Provider validation sample | Proposed | Approximately ten user-approved, representative applications |

Phase 0 records provider capabilities and account evidence. This specification does not treat example quotas, model names, profile coverage, or delivery behavior as verified integration contracts.
