---
name: jobberio-tickets
description: Draft, publish, or implement JobberIO GitHub tickets as vertical slices, including frontend and backend orchestration and delegated implementation.
---

# JobberIO tickets

Read the repository's [AGENTS.md](../../AGENTS.md) and the relevant sections of the [delivery plan](../../docs/delivery-plan.md), [product specification](../../docs/product-spec.md), and [architecture](../../docs/architecture.md). Apply confirmed decisions and leave unrelated open decisions with their existing owners.

## Draft or publish a ticket

Name the outcome a user or operator can verify. Keep the UI action, API behavior, persistence, and background processing together when they form a single workflow. If a ticket is too large, split at a usable workflow boundary. For example, manual application tracking and Gmail import can ship separately. Gmail sync, application creation, and import review belong together for the import slice.

Use this structure. Omit sections that have no relevant content.

```markdown
## Outcome
What the user can do or what the experiment will establish.

## Scope
The behavior this ticket delivers and its relevant specification requirements.

## Dependencies
Links to prerequisite tickets. Use planning IDs while drafting.

## Acceptance criteria
- [ ] Observable success through the normal entry point.
- [ ] Relevant failure and recovery behavior.

## Verification
How to exercise the feature or reproduce the experiment.
```

For a provider validation ticket, identify the bounded sample and the decision its findings will support. Include sanitized evidence and record any checks still blocked by missing access.

When the user requests publication, check the target repository for existing issues by planning ID or title so retries do not create duplicates. Publish issues directly and link their dependencies. Keep one ticket per slice and preserve its planning ID in the body for traceability.

## Implement a ticket

1. **Pick the ticket and prepare the branch.** Read the issue and check its prerequisites. Use its existing branch or create one from `master`. The lead handles branch operations. Orchestrators and their workers make assigned edits in the shared ticket checkout.
2. **Agree on the contract and ownership.** The lead defines request and response shapes, loading and error behavior, and which track owns each shared file. Give each orchestrator the ticket, acceptance criteria, contract, editable paths, and expected checks. The frontend track owns the React workflow. The backend track owns the NestJS endpoints, persistence, and worker behavior. Route contract changes and new overlaps through the lead before either track changes shared files.
3. **Launch only the needed tracks.** For a substantial slice across both layers, launch a frontend orchestrator and a backend orchestrator. Use one orchestrator when a single track needs delegation. The lead can handle small edits directly. Each orchestrator delegates implementation to at least one fast, low-cost subagent. Use an available economical model, such as `gpt-6-luna` at low effort, for implementation workers. When overriding the model or reasoning effort, start with `fork_turns: "none"` and give the worker the relevant context explicitly. Fit the work to available agent slots. If both tracks cannot run their workers concurrently, stagger the tracks or worker assignments to leave a slot for implementation.
4. **Review, iterate, and commit locally.** Workers report changes, checks, and blockers to their orchestrator. The orchestrator reviews the diff against the ticket, contract, and repository code and test rules. Check that handwritten types are in DTO files, existing logic is reused where it fits, and added tests exercise meaningful behavior. Give specific revision feedback and repeat as needed. Orchestrators decide when to commit their reviewed changes. Stage only assigned files and coordinate staging and commits with the other track because both share the index. Report commit IDs, validation results, and integration risks to the lead.
5. **Integrate, verify, and push.** The lead brings both tracks together on the ticket branch and verifies the feature through React and NestJS, including relevant failure and recovery behavior. Where provider access is unavailable, use fixtures and identify acceptance criteria that still need live validation. The lead commits any final integration fixes and pushes the branch once when the complete slice is ready.

When preparing the PR, target `master` and include `Closes #<number>`. Describe the behavior through the user’s normal entry point, how it was verified, and any unresolved release checks.
