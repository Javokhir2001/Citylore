# CityLore AI — System Design & Infrastructure Architecture

> **Platform note:** the hackathon's "new AWS Amplify" is **Amplify Gen 3** — a different product from Gen 2. Backends are a managed **PostgreSQL 17** database + managed **Better Auth** + a **PostgREST-compatible Data API** behind one endpoint, configured via `amplify.jsonc` and SQL migrations, deployed with the `aws amplifygen3` CLI. No CloudFormation/CDK/IAM authoring. This document targets Gen 3.

## 1. Architecture at a glance

Serverless, scale-to-zero (backend sleeps after 5 min idle), everything defined in the repo: `amplify.jsonc` + `migrations/*.sql` are the backend; a small Pulumi stack (planned from W1 — nothing is provisioned yet) owns the resources Amplify explicitly does not manage: the S3 bucket, AWS Budgets, CloudWatch alarms/dashboard, and the synthetic-check schedule (`08-cost-ops.md` §4).

```mermaid
flowchart TB
    subgraph Client["Next.js + Tailwind PWA (Amplify Hosting: CDN + SSR compute)"]
        MAP[Map] --- CHAT[Chat] --- PROF[Profile] --- ADMIN[Admin panel]
    end

    subgraph Routes["Next.js route handlers (app/api/*) — all server logic"]
        CHATR[/api/chat — SSE stream/]
        IDR[/api/identify/]
        NARR[/api/narrate/]
        ADMR[/api/admin/* — POI CRUD + photo ingest/]
        UPR[/api/uploads — presigned URLs/]
    end

    subgraph Backend["Amplify Gen 3 managed backend (one endpoint)"]
        AUTH[Better Auth<br/>email OTP, Google, sessions]
        DATAAPI[Data API PostgREST<br/>RLS-enforced]
        PG[(PostgreSQL 17<br/>+ pgvector + PostGIS<br/>pois, photos+embeddings,<br/>profiles, ledger, messages)]
    end

    subgraph Integrations["First-party integrations (env vars + scoped IAM)"]
        BR[Amazon Bedrock<br/>Claude Haiku chat+vision<br/>Titan Multimodal Embeddings]
        S3[(S3 bucket<br/>photos, cached audio)]
    end

    LOC[Amazon Location Service<br/>map tiles, API key]
    PUL[Pulumi stack Python:<br/>S3 bucket, Budgets,<br/>alarms/dashboard, synthetic check]

    POLLY[Amazon Polly<br/>narration — upgrade path,<br/>browser TTS is MVP default]

    Client -->|session| AUTH
    Client -->|user token — RLS enforced| DATAAPI --> PG
    MAP --> LOC
    Client --> Routes
    Routes -->|user token — RLS enforced<br/>reads, bootstrap RPCs| DATAAPI
    Routes -->|service_role — BYPASSES RLS:<br/>begin/finalize/refund + privileged SQL —<br/>route must validate session+ownership itself| DATAAPI
    CHATR -->|Converse stream| BR
    IDR -->|Titan embed, then vision| BR
    NARR -.-> POLLY
    IDR & ADMR & UPR & NARR --> S3
    Client -->|presigned PUT, server-minted key| S3
    PUL -.creates.-> S3
```

## 2. Service choices and why (ADR summary)

| # | Decision | Choice | Rejected | Why |
|---|---|---|---|---|
| 1 | App IaC | **Amplify Gen 3** (`amplify.jsonc` + SQL migrations in git) | Gen 2 (TS/CDK), console clicking | The event's required platform *is* Gen 3 ("the new AWS Amplify"); repo stays the single source of truth |
| 2 | Out-of-band IaC | **Pulumi (Python) stack**: S3 bucket, AWS Budgets, CloudWatch alarms/dashboard, synthetic-check schedule (scope matches `08-cost-ops.md` §4) | CLI one-offs | Amplify integrations *attach to* existing resources — "Amplify doesn't create, change or delete the resource." Something must own them reproducibly; this scopes Pulumi to exactly what Amplify won't do (original req. 6, right-sized) |
| 3 | Language | **TypeScript end-to-end** (Next.js route handlers) | Go services | Gen 3 server logic = framework route handlers deployed with the app; Go would mean separate SAM Lambdas for no measured benefit. Go's seam: roadmap |
| 4 | Database | **Gen 3 managed Postgres 17 + pgvector + PostGIS** | DynamoDB, RDS we run | It's the platform's native store, included in the free plan, and strictly better for us: geo queries (PostGIS), vector similarity (pgvector), transactions for the credit ledger, RLS for authz. (The original RDS wish — granted by the platform, without the idle bill) |
| 5 | API | **Data API (PostgREST) for CRUD reads/writes under RLS; route handlers for AI, credits, uploads** | Custom GraphQL | Data API is generated + policy-enforced; route handlers own anything with money or model calls |
| 6 | Auth | **Better Auth (managed by Gen 3)** — passwordless email OTP; Google OAuth as config fast-follow | Cognito user pool, Auth0 | Built into the backend + free plan; OTP = no password surface. (Gen 3 can plug an existing Cognito pool if ever needed — documented escape hatch) |
| 7 | Authorization | **Two explicit regimes.** User-scoped calls (user token): grants + RLS, enforced by the database. Privileged calls (`service_role`, which **bypasses RLS** per AWS docs): the route handler itself validates session subject, resource ownership, and allowed mutation, with cross-user negative tests per endpoint | "RLS protects everything" | The earlier claim that policies hold even if a handler has a bug was wrong for privileged paths; the identity contract per call is defined in `03-data-model.md` §0 |
| 8 | Chat AI | **Bedrock first-party integration** (`integration connect bedrock`), Claude Haiku-class via `@ai-sdk/amazon-bedrock`, SSE streaming from `/api/chat` | AppSync subscriptions, client→Bedrock | Integration = env vars + scoped IAM, zero credentials in code; SSE from a route handler is the simplest streaming that works |
| 9 | Photo recognition | Geo-filter + **Titan embeddings in pgvector** + Claude vision confirm — one SQL query does filter+rank | Rekognition Custom Labels | CL bills ~$4/hr hosted + training per landmark. Ours: `ST_DWithin` (PostGIS) + `<=>` (pgvector) + $0.0001 of Titan |
| 10 | Vector store | **pgvector in the same Postgres** | OpenSearch Serverless, external vector DBs | In the free plan, transactional with the catalog, one query with the geo filter. Scales far beyond our 2k-photo trigger |
| 11 | Maps | **Amazon Location Service + MapLibre GL** (domain-restricted API key) | Google/Mapbox | AWS-native, pay-per-tile, $0 idle |
| 12 | Voice out | **Browser TTS is the MVP default.** Polly (cached to S3) is the upgrade, conditional on a W1 permissions spike | Polly-first | Polly isn't a first-party integration; per Gen 3 docs, custom integrations require **full permissions mode** while scoped mode covers only first-party ones — adopting Polly means deliberately narrowing the environment role and revising the scoped-permissions claim (`04-ai-pipeline.md` §6). It is a permissions fork, not "one more action" |
| 13 | Voice in | Browser `SpeechRecognition` | Transcribe | Free, zero infra; roadmap |
| 14 | Mobile | **PWA now** | React Native now | Better Auth sessions + Data API + routes are exactly what a native client would consume later |

## 3. Request flows

### 3.1 Every AI request follows one durable sequence

The arrows in the diagram show dependencies; **this is the execution order**, and it is the same for chat, identify, and narrate:

1. **Validate** the session and every referenced resource (conversation/file ownership — explicitly, since this path may run privileged).
2. **Begin the durable operation**: `public.begin_ai_operation(subject, action, idempotencyKey, fingerprint)` — **privileged, server-only** (granted to `service_role` alone; browsers cannot call admission): the route has validated the session, resolved and authorized the inputs, and computed the canonical fingerprint from them (`03-data-model.md` §0/§2.2). One transaction creates/reuses the operation and reserves credits from the server-side price list; immediately after it (admission-time, before any provider call — the single reservation point) the route reserves the operation's **weighted provider-budget units** (`08-cost-ops.md` §3), refunding the credits if that reservation fails. Replay → the existing operation's state returns (fresh-`pending` creator alone owns provider execution — state machine in `03` §2.3); insufficient balance → typed 402, **no model call ever starts**.
3. **Invoke the provider** with a bounded deadline (25 s) and bounded retries *only before first output*.
4. **Persist the result** and finalize the operation (`pending → succeeded/failed`).
5. **Deliver**: stream events to the client (chat streams during step 3–4; delivery and persistence overlap — a token the user saw is not yet durable until step 4 completes). On failure: refund is linked to the operation (`REFUND#<opId>`, at-most-once); on a dropped connection the client re-queries **operation state** by idempotency key instead of re-firing inference. Stale `pending` operations are reconciled by an admin sweep (MVP).

Chat specifics: context assembly between steps 2 and 3 — PostGIS query for POIs ≤ 1 km (full story only for the nearest/referenced POI) + last 10 turns, under hard token/byte budgets (`04-ai-pipeline.md` §5).

### 3.2 Photo identification
1. `/api/uploads` mints a server-generated key, records a `files` row bound to the session user, returns a short-expiry presigned PUT; client uploads **directly to S3** (SSR request bodies are capped at 6 MB on Gen 3 — bytes never pass through a route).
2. `POST /api/identify {fileId, lat?, lng?}` → sequence §3.1: validate file ownership + verify the landed S3 object → begin operation (2 credits) → **Titan-embed the user photo (external Bedrock call)** → candidate SQL: indexed geographic filter (`ST_DWithin` 500 m, re-run at 5 km when empty or when all scores are poor) + exact pgvector ranking, aggregated **per POI** → total decision function incl. margin, single-candidate, no-GPS and verifier-disagreement branches (`04-ai-pipeline.md` §3.2) → structured Claude vision decision + story.

### 3.3 Admin ingestion ("remember this")
`POST /api/admin/pois/{id}/photos` (admin-checked): upload → resize → Titan embed → `poi_photos` row flips `pending → ready` — synchronous per photo, with **bounded concurrency (2), per-photo status, and idempotent retry** (a retry reuses the existing row and any *persisted* embedding; if the embedding never persisted, the call necessarily repeats — best-effort dedup, as `06-admin-panel.md` §2.2 states, not an exactly-once guarantee). **Note the invariant precisely: traveler AI operations require credit admission; admin ingestion is a separate authorization path — admin-only, rate-limited, and counted against the global inference budget (`08-cost-ops.md` §3), not against a wallet.**

### 3.4 First sign-in
No trigger needed: `ensure_profile()` runs on first authenticated API call — one transaction where the +20 grant's balance update is conditioned on the deterministic ledger insert (`SIGNUP#<uid>`) actually inserting, so retries and races cannot double-credit (`03-data-model.md` §2).

## 4. Environments & CI/CD

**Model this correctly: one app, one backend, environment branches.** Preview and production are *branches* of the same backend — each branch gets its own database (data isolation), but they **share the backend's allowance and failure domain**: a pause or allowance exhaustion caused by preview activity takes production down with it.

| Env | What | How |
|---|---|---|
| Local | `aws amplifygen3 local run` (Docker) — local backend + migrations | plus `local migration create` for schema changes |
| `preview` branch | Default; first `aws amplifygen3 deploy` creates the backend | own database, shared allowance |
| `production` branch | **The judged URL** | GitHub-connected: push to `main` deploys. A Git push deploy does not create the backend — first deploy is CLI |

Consequences: keep preview traffic frugal during judging weeks, delete unused branches, and monitor usage **at backend level**. Free-plan traps: (1) a backend idle 7 days is paused and **requests do not wake it** (`aws amplifygen3 backend resume`); (2) an exhausted monthly allowance pauses until next month. Mitigations in `08-cost-ops.md` §1/§4.

## 5. Repository layout

```
amplify.jsonc             # backend config: auth providers, extensions, env refs
migrations/               # SQL: schema, RLS policies, functions (begin_ai_operation…)
pulumi/                   # Python stack: S3 bucket, Budgets, alarms/dashboard, synthetic check
src/
  app/
    (auth)/login/         # Better Auth UI (or managed page at <backend>/auth/ui/)
    (app)/map|chat|profile/
    (admin)/admin/
    api/chat|identify|narrate|uploads|admin/
  components/             # ui/ + features/ (map, chat, credits, admin)
  lib/                    # backend client factory, hooks, errors.ts, locales/
  server/core/            # pure domain logic: credits.ts, geo.ts, recognition.ts,
                          # prompts.ts, models.ts  ← unit-test target, framework-free
scripts/seed.ts           # POI seed (12-factor admin process)
docs/
```

**Dependency rule — two paths that never merge:**

- **Browser path:** `components → lib/hooks → HTTP (/api/*) or Data API client`. Client code never imports server modules.
- **Server path:** `app/api routes → server/core (domain services) → provider/database adapters`.

Shared between them: DTO/type definitions and genuinely pure utilities only, in a dedicated `src/shared/` (no credentials, no providers, no Node APIs). Everything under `src/server/` carries the `import 'server-only'` build marker so a client import fails at build time. To be precise about "framework-free": the marker is a one-line build guard, not runtime framework logic — `server/core`'s *domain logic* stays free of framework APIs (testable in plain vitest), while `server/adapters` may use SDKs freely; both are server-only. Route handlers stay thin (validate → core call → response); interfaces only where variation is real (`StoryModel`, `Embedder`, `TTS`).

## 6. 12-Factor compliance

| Factor | How |
|---|---|
| I–II | One repo; lockfile; migrations versioned with code |
| III Config | Amplify-injected env vars (`AMPLIFY_BACKEND_URL`, `BEDROCK_*`, `BUCKET_*`); secrets as `${env:NAME}` refs in `amplify.jsonc`; nothing in code |
| IV Backing services | Bedrock/S3/Postgres behind `server/core` interfaces + env-var attachment (Gen 3 integrations are literally this factor as a product) |
| V Build/release/run | Amplify pipeline per commit; migrations applied per deployment — expand/contract only, since a website rollback does **not** roll back the database (`03-data-model.md` §7) |
| VI Processes | SSR/route compute stateless; state in Postgres/S3/auth sessions |
| VIII Concurrency | Hosting compute scales; backend BCUs autoscale |
| IX Disposability | Idempotent handlers; transactions; crash-only |
| X Parity | Verify rather than assume parity: the Amplify local image currently lacks PostGIS. Once canonical migrations require PostGIS, run the complete migration chain against a compatible disposable PostgreSQL 17 + PostGIS + pgvector test environment, and separately verify hosted Amplify auth/Data API behavior. Never silently skip extensions or migrations to obtain a green local run |
| XI Logs | stdout JSON → CloudWatch |
| XII Admin | `scripts/` one-offs + SQL migrations |

## 7. Well-Architected — six pillars

- **Operational excellence:** repo-defined backend; migrations as the only schema path; synthetic daily check; runbook in README.
- **Security:** `07-security.md`. Headlines: RLS for user-scoped access + explicit ownership validation on privileged paths (service_role bypasses RLS), scoped integration IAM, no credentials in code anywhere (provider chain), passwordless auth.
- **Reliability:** graceful-degradation ladder (no GPS → pin mode; Bedrock throttle → bounded retry → linked refund; backend cold start → honest skeleton states); the one-backend/branches failure domain and pause mitigations above. **Basic plan has no point-in-time restore** — recovery = weekly exports + reseed/re-ingest (`08-cost-ops.md` §5), with RPO ≤ 7 days on catalog content and RTO a target until a restore drill proves it.
- **Performance:** CDN static delivery; SSE streaming masks inference latency; recognition = indexed geographic filter + exact vector ranking in one SQL statement (expected fast at this catalog size — measure, don't assert); Haiku-class latency; cold start after 5-min backend sleep is treated honestly in UX (skeletons).
- **Cost:** free plan covers the build (`08-cost-ops.md`); variable costs = Bedrock/Polly/Location, controlled by credit admission (traveler), separate admin budget (ingestion), and a global daily inference allowance.
- **Sustainability:** no dedicated always-on compute (backend sleeps at 5 min; storage and usage-based services still bill), smallest capable models, narration cache.

## 8. Extensibility map

| Future need | Seam |
|---|---|
| Native apps | Reuse the Better Auth + Data API + routes contracts — a goal to prove with a native auth prototype, not a zero-change guarantee (`09-roadmap.md`) |
| More cities | `city_id` on every POI; admin picker |
| Payments | Stripe webhook route → `PURCHASE` ledger entries — the enum is a schema slot; real payment readiness is defined in `09-roadmap.md` |
| Catalog growth | pgvector already scales past any MVP number; add an ANN (HNSW) index when *measured* latency/recall on the real catalog demands it |
| Richer RAG | Swap `assembleContext()` to pgvector text-embedding retrieval over story chunks — same database |
| Async/heavy jobs | Gen 3's documented SAM Lambda path (events, schedules) |
| Go hot path | A route's logic re-homed behind the same HTTP contract |
| Platform infra | The Pulumi stack grows (multi-account, log archiving) — it exists from W1 as the ops-resources home |
