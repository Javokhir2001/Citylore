# CityLore AI — Post-MVP Roadmap

The MVP's seams (`02-system-design.md` §8) were placed so each phase below is additive, not a rewrite. Nothing here is built before its trigger fires (YAGNI enforcement doc).

## Product direction — moderated community stories

Owner-approved direction, **not implemented**: let regular signed-in contributors,
not only admins, submit meaningful personal stories about places. Moderators review
publication and revisions; attribution and clear personal-account/history labels
remain visible. Travelers and residents can discover approved stories. Authors may
later opt into meeting visitors, with separate mutual consent and safety controls.

Keep usage credits for metered AI/infrastructure costs. Approved browsing/reading
remains outside AI credit charging; participation does not buy publication or access
to private contact details. This does not introduce cryptocurrency, creator payouts,
anonymous access or an unmoderated social feed.

Deliver in order: working map/text-chat path → contributor drafts and moderation
pilot → approved discovery/corrections → separately gated optional encounters.
This is a focused content/community direction, not a reason to build native apps,
payments or unrestricted messaging first. The [community stories plan](12-community-stories-plan.md)
defines consent, moderation, content rights, privacy and later implementation
acceptance criteria. Resolve the exact permissions, moderation capacity and safety
rules before exposing a new user-content surface; do not treat an AI filter as
moderation or a story submission as consent to meet.

## Vision and sustainability gates

The long-term audience is worldwide, with an ambition to reach millions of users
and active local contributors. Tashkent remains the first learning pilot. Scope
expansion depends on useful content, willing contributors, moderation capacity and
measured reliability/cost, not a user-count promise. Language goals are Uzbek,
English, Spanish, French and German; these are future quality-gated capabilities,
not a change to current language preference enums.

Lead the project as a sustained product and contributor effort, not an endless
solo prototype. Validate recurring revenue for AI, infrastructure, moderation and
maintenance. Usage credits and optional hosted/institutional services are candidate
mechanisms; keep approved reading/contribution outside AI credit charging and code
open source, with explicit contributor rights. No current paid customers, partners,
profitable operation or guaranteed self-sufficiency is implied. The detailed
[vision and sustainability plan](12-community-stories-plan.md#vision-leadership-and-sustainability)
sets the boundaries.

## Phase 1 — Real users in Tashkent (weeks after submission)

| Item | Trigger | How it lands |
|---|---|---|
| Stripe payments | First user asks to buy credits | Stripe Checkout + a **Next.js webhook route** (no Lambda needed just because "webhook" sounds like one): verified signatures, unique event/payment IDs, transactional fulfillment, replay/retry handling, refund policy. The `purchase` ledger enum is a schema slot, not payment readiness |
| Google/Apple sign-in | Sign-up friction observed | Better Auth supported providers — config, not code |
| Conversation history UI | Users return | `Conversation` model already supports many-per-user |
| Recognition feedback loop | ≥ 50 corrections logged | Confirmed user photos → admin approval queue → reference photos (`04-ai-pipeline.md` §3.3) |
| Bedrock Guardrails | Any UGC surface expands | Attach to existing Converse calls |
| Uzbek Polly / Transcribe voice-in | Browser-TTS complaints | Behind the existing `TTS` interface — **after verifying the provider actually offers a suitable Uzbek voice at that time**; an adapter seam doesn't conjure a voice |

## Phase 2 — Mobile apps (the stated goal)

**Goal: reuse the backend contracts** (Better Auth + Data API + `/api/*`) — but "zero backend changes" is a hypothesis to prove with a native auth prototype, not a guarantee: native brings session/token persistence, OAuth redirects/deep links, secure storage, CORS/origin expectations, device permissions, push tokens, and lifecycle behavior. Capacitor also needs a deliberate hosting/assets approach — an SSR Next.js app doesn't simply ship its server inside a shell.

1. **Capacitor wrap first** (weeks): existing Next.js app in a native shell → App Store/Play presence, push notifications, better camera/GPS APIs. Cheap validation.
2. **React Native** (when Capacitor UX ceilings hurt): reuse `server/core` types + API layer; rewrite views only.
3. Unlocks the killer feature: **geofenced push** — "you're 200 m from a story" (EventBridge + **AWS End User Messaging**/FCM — Pinpoint ended Oct 2026; verify the then-current messaging service's contract when this phase starts).

## Phase 3 — Scale-out (multi-city, bigger catalog)

| Item | Trigger | How |
|---|---|---|
| ANN retrieval (e.g., HNSW) | Measured query latency/recall degrades on the real catalog (nowhere near MVP scale) | Not just "add an index": the current query ranks per-POI *maxima*, which an ANN scan doesn't directly accelerate — validate an ANN-compatible retrieval shape (per-photo kNN → regroup per POI), distinct-POI recall, and the plan before migrating |
| Vector RAG over story chunks | Content outgrows per-POI stories (city histories, routes, events) | Text embeddings into the **same pgvector database**; swap `assembleContext()` retrieval — no new infra |
| Viewport-bounded POI queries | > ~500 POIs per city | PostGIS `ST_Intersects` with the viewport bbox — index already exists |
| Multi-city admin | Second city signed | `cityId` is already on every POI; admin grows a picker |
| Curated routes ("2-hour layover walk") | User demand | New `Route` model referencing POIs; map polyline |
| Offline packs | Travelers without roaming | Tile cache + POI JSON bundle per city — **after verifying tile licensing/offline rights and device storage limits**; geofenced push likewise needs permission UX, battery behavior, and opt-in content proven useful before any messaging infra is chosen |

## Phase 4 — Platform maturity (revenue-funded)

- **The Pulumi (Python) stack grows** from its MVP role (S3 bucket, Budgets — the resources Amplify attaches to but doesn't create) into platform infra: multi-account landing zone, log archiving, Stripe/webhook infra, data pipelines. Amplify keeps owning the app stack; Pulumi owns the platform around it. (Original requirement 6 — scoped, not dropped.)
- **Go services** if a measured hot path appears (e.g., batch embedding pipelines, image processing at volume) — slots behind the same HTTP contracts, likely as the SAM-Lambda path Gen 3 documents. (Requirement 7 — same.)
- Dedicated/larger Postgres (or Aurora) only if the app outgrows Gen 3's managed backend tiers; the schema and RLS move as-is.
- CMK encryption, WAF in front of Hosting, SOC2-track logging — at B2B/partnership stage.
- B2B angle for commercial-potential follow-through: white-label city packages for airports, hotels, tourism boards (the admin panel is already the product here).

## Explicit non-goals (revisit only with evidence)

- World coverage via scraped/Wikipedia content — curation is our *bet* on differentiation (a moat only once demonstrated: provenance, freshness, recognizable-landmark coverage, and a repeatable cost per city package); generic content is what any assistant already gives for free. The admin editor is the supply-chain tool for that bet, not proof that airports/hotels will buy it.
- General-purpose social network features (follower graphs, unmoderated feeds and unrestricted messaging). Moderated place stories and separately gated optional author encounters are now a planned direction above, not covered by this blanket non-goal.
- AR overlays (fun, expensive, not the job-to-be-done).
- Kubernetes, containers, or any always-on compute. The bill stays proportional to the love.
