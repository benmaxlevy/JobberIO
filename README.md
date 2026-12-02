# JobberIO

JobberIO is a personal, self-hosted job application and recruiter outreach CRM. It turns application confirmation emails into an actionable workflow: understand the role, discover relevant contacts, prepare correspondence, and track replies.

The user selects contacts, reviews correspondence, and explicitly approves every outgoing message. Deterministic services own execution and persistence; a bounded LLM assists with interpretation and writing.

## Project status

Planning. This repository contains the proposed implementation baseline; no application code or live provider validation is complete.

## Planning documents

| Document | Purpose |
| --- | --- |
| [Product specification](docs/product-spec.md) | Scope, requirements, user workflows, release criteria, and open decisions |
| [Architecture](docs/architecture.md) | System boundaries, state models, data ownership, security, and reliability contracts |
| [Delivery plan](docs/delivery-plan.md) | Milestones, dependencies, acceptance criteria, and proposed GitHub issues |

The product specification defines required behavior. The architecture defines how that behavior stays reliable. The delivery plan organizes implementation without changing either contract.

## Technology baseline

- One TypeScript monorepo with a React frontend (`apps/web`) and a separate NestJS API (`apps/backend`).
- PostgreSQL and Prisma for persistence. BullMQ and Redis for background jobs. The API and worker run as separate processes from `apps/backend`.
- Gmail for ingestion and approved delivery, Exa exclusively for discovery, Hunter exclusively for automated email enrichment.
- Ollama through an OpenAI-compatible API for inference.
- Docker Compose for self-hosting.
- Proposed supporting choices include pnpm workspaces, SSE, and Caddy. Frontend build tooling and UI libraries are open.

## Start here

Track work in [GitHub Issues](https://github.com/benmaxlevy/JobberIO/issues). Begin provider validation and repository foundations in parallel where dependencies allow. Set explicit request limits for provider experiments and approve the exact test message before sending it to an address you control.

No production Gmail messages should be sent merely to validate infrastructure or run automated tests.
