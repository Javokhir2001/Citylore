# CityLore AI — Design Docs

**CityLore AI**: a personal AI guide to the city around you, in development. The repository currently provides a runnable application shell and authenticated catalog/profile flows; completing the interactive map and grounded text-chat path on Amplify is the immediate priority. See the root README for implemented versus deferred behavior.

The later community direction would let residents share moderated stories, local facts and practical insights, with attribution, consent and corrections. It is roadmap work, not a current demo capability; the first pilot is Tashkent and the long-term audience is worldwide. See [the community plan](12-community-stories-plan.md).

> **Status:** most documents below describe the target architecture. Catalog/auth/credit foundations and the grounded text-chat slice are implemented locally; live model access and hosted end-to-end chat remain unverified and disabled. [The chat implementation contract](14-grounded-chat.md) records current API, recovery and activation differences. See the root README for runnable scope.
> **Verified:** platform capabilities against current AWS Gen 3 docs (managed Postgres with pgvector/PostGIS, Better Auth, Data API/RLS, Bedrock & S3 integrations, free-plan limits).
> **Unverified assumptions, each with an owned task:** recognition accuracy (holdout evaluation, W2 — `04` §3.4), hosted auth/session behavior (W1), Polly permissions path (W1 spike), all cost figures (estimates until measured — `08`).
> **Known limitations:** no payments (demo top-up only), one city, bearing-not-navigation, login required for AI features. This block is updated as items move to *verified*; a separate application README (quickstart, live URL, license, demo access) ships with the submission.

## Reading order

| Doc | What's inside |
|---|---|
| [01-product.md](01-product.md) | Problem, personas, MVP scope (3 pages + admin), credit economy, YAGNI ledger |
| [02-system-design.md](02-system-design.md) | Amplify **Gen 3** architecture, ADRs (incl. the scoped Pulumi role and deferred Go), request flows, repo layout, 12-factor + Well-Architected mapping, extensibility seams |
| [03-data-model.md](03-data-model.md) | Postgres schema (PostGIS + pgvector), RLS + RPC placement/grants, the durable-operation money contract (`begin_ai_operation`, replay, refunds), recognition SQL, S3 layout + upload immutability |
| [04-ai-pipeline.md](04-ai-pipeline.md) | Chat pipeline (SSE streaming), photo recognition (geo-filter + Titan embeddings + Claude vision), RAG-lite grounding, voice, AI cost/abuse controls |
| [05-frontend.md](05-frontend.md) | Next.js + Tailwind architecture, routes, components, app-like UX rules, state/error conventions, testing |
| [06-admin-panel.md](06-admin-panel.md) | Content-ops panel: POI editor, "remember this" photo ingestion UX, integrity rules |
| [07-security.md](07-security.md) | Auth layers, threat model (STRIDE), LLM-specific risks, privacy |
| [08-cost-ops.md](08-cost-ops.md) | Cost model (~$0.50/mo idle), budgets/alarms, observability, backup |
| [13-interactive-map.md](13-interactive-map.md) | Implemented map canvas, published POI APIs, worker packaging and tile-provider activation boundary |
| [14-grounded-chat.md](14-grounded-chat.md) | Implemented text-chat API, durable recovery, budget/credit gates and disabled-by-default activation |
| [19-linen-vector-basemap.md](19-linen-vector-basemap.md) | Opt-in Linen & Sage OSM vector basemap, fail-closed OpenFreeMap boundary, privacy disclosures and live-service acceptance gates |
| [17-public-discovery.md](17-public-discovery.md) | Public read-only map, contextual sign-in, labeled guest sample and existing finite starter-credit contract |
| [09-roadmap.md](09-roadmap.md) | Post-MVP phases: payments, native mobile, multi-city, Pulumi/Go return triggers |
| [12-community-stories-plan.md](12-community-stories-plan.md) | Planned open contributions, moderated personal place stories, explicit content rights, optional author encounters and retained usage credits; no community functionality implemented yet |
| [architecture.html](architecture.html) | The architecture drawn: system figure, recognition pipeline, AgentCore before/after. Repo hosts render HTML as source — download and open in a browser |

Platform-capability claims in these docs were checked at design time against the official sources — chiefly the [Amplify user guide](https://docs.aws.amazon.com/amplify/latest/userguide/welcome.html) (backend database/auth/RLS/Data API-RPC, integrations, quotas, backups pages), [Amplify pricing](https://aws.amazon.com/amplify/pricing/), the [S3 versioned-object deletion](https://docs.aws.amazon.com/AmazonS3/latest/userguide/DeletingObjectVersions.html) and [lifecycle](https://docs.aws.amazon.com/AmazonS3/latest/userguide/lifecycle-expire-general-considerations.html) docs, and the [PostgreSQL 17 manual](https://www.postgresql.org/docs/17/). This was a documentation review, **not** deployed integration testing; the W1 spike exists to close that gap.

## The architecture in one paragraph

Next.js + Tailwind on **AWS Amplify Gen 3** ("the new Amplify"): managed **PostgreSQL 17** with **PostGIS + pgvector**, managed passwordless auth (Better Auth), a PostgREST data API under **row-level security** for user-scoped access (privileged routes validate ownership explicitly — `service_role` bypasses RLS), and server logic as Next.js route handlers — all defined in the repo (`amplify.jsonc` + SQL migrations). AI = **Bedrock** via the first-party integration: Claude Haiku-class for chat/stories/vision, Titan Multimodal Embeddings for photo recognition — an indexed PostGIS filter narrows candidates by GPS and pgvector ranks reference images in the same database and statement, **avoiding a separate vector service and custom landmark-model training** (reference-photo curation, threshold calibration, and evaluation still required). Maps via **Amazon Location Service**; narration is browser TTS with a cached-Polly upgrade path. A small **Pulumi** stack owns what Amplify won't create (S3 bucket, Budgets, alarms/dashboard). **No dedicated always-on compute** — the backend sleeps when idle (storage and usage-based services still bill). Every traveler AI call passes a transactional, idempotent **credit gate**; wallets are user-level admission control, layered with global allowances, rate limits, and independent budget monitoring.
