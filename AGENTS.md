# JobberIO repository instructions

## Read before changing behavior

- [Product specification](docs/product-spec.md) defines the user workflows, confirmed decisions, and open questions.
- [Architecture](docs/architecture.md) defines data ownership, state transitions, and integration contracts.
- [Delivery plan](docs/delivery-plan.md) lists proposed tickets and dependencies.
- For drafting, publishing, or implementing JobberIO tickets, read the [JobberIO tickets skill](skills/jobberio-tickets/SKILL.md).

## Repository and delivery

- Keep the React frontend in `apps/web` and the NestJS API in `apps/backend`. They build and run independently inside one TypeScript monorepo. The worker has its own entry point and shares the backend codebase. Share API contracts through a workspace package.
- Track work in GitHub issues. Create one branch per ticket from `master` and one PR targeting `master`. Link the PR to the ticket with `Closes #<number>`.
- Deliver each feature as a vertical slice. Put its React UI, NestJS API, migrations, background work, and verification in the same ticket and branch. Add schema and provider support where the feature first needs it. Validation and shared infrastructure tickets need their own verifiable outcome.
- When implementing a ticket, the lead picks the ticket and prepares its branch, then delegates frontend and backend work to separate orchestrators when both tracks warrant it. Each active orchestrator delegates implementation to at least one fast, low-cost subagent and reviews the result. The lead owns the shared contract, integration, and final verification. Follow the [ticket implementation workflow](skills/jobberio-tickets/SKILL.md#implement-a-ticket) for agent roles and feedback.
- Orchestrators may make local commits as they see fit for their reviewed changes. The lead pushes the ticket branch once, after the complete slice is integrated and verified.
- Verify user-facing changes through the UI and API together. Cover the failure or recovery paths affected by the ticket with the appropriate checks.

## Code and tests

- Keep all handwritten TypeScript type definitions in DTO files (`*.dto.ts`). Import those types where needed and use the shared contracts package for types used by both React and NestJS. Let TypeScript infer local types when it can.
- Keep the implementation simple. Reuse existing code for the same behavior and keep one source of truth for shared rules and shapes. Extract an abstraction when it removes real duplication or makes the code easier to follow.
- Keep tests focused on meaningful behavior, such as user workflows, edge cases, failure and recovery, and regressions. Skip tests that only restate implementation or exercise trivial plumbing. Run the existing checks relevant to the change.

## Product boundaries

- Application ingestion reads from one configured Gmail label, defaulting to `Apps`. Correspondence lookup is targeted to known outreach threads.
- Exa handles discovery, Hunter enriches selected contacts, and Ollama handles bounded inference. Respect provider limits and expose a manual path when a provider cannot complete the work.
- PostgreSQL owns durable workflow state. Use the transactional outbox for committed work and make workers safe to replay. Keep hiring status independent of outreach status.
- Require explicit approval of the exact recipient, subject, body, and attachments before Gmail sends. Reconcile ambiguous delivery before considering another attempt. Use simulated delivery in automated tests.
- Keep credentials, private email samples, and résumé contents out of GitHub and ordinary logs.
