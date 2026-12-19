# CityLore AI — AI Pipeline (LLD)

> **Text-chat implementation:** [14-grounded-chat.md](14-grounded-chat.md) is the current implemented contract. It uses the direct Bedrock Runtime SDK, NDJSON events, query-parameter operation/history endpoints, atomic admission+budget reservation and owner-triggered expiry recovery. The pipeline below otherwise remains target design; no live model pin or hosted provider verification is claimed.

Four capabilities: **chat**, **photo recognition**, **grounding (RAG-lite)**, **voice**. All model calls run in route handlers behind the durable-operation gate (`03-data-model.md` §2); the browser never holds AWS credentials.

> **Status:** recognition quality is a **hypothesis until measured** (§3.4). Thresholds below are provisional starting points, not calibrated values. The canonical cost model lives in `08-cost-ops.md`; where this file quotes a provider list rate (e.g., Polly's), it is a sourced rate repeated deliberately, not a second cost model.

## 1. Models & plumbing

| Job | Model | Notes |
|---|---|---|
| Chat, storytelling, vision decision | **Claude Haiku-class on Bedrock** | Cheapest/fastest Claude with vision; latency is UX |
| Image embeddings | **Titan Multimodal Embeddings** (1024-dim) | Supported dimension per Bedrock docs; an external call per ingest/query photo |
| Narration (upgrade path) | **Polly** | MVP default is browser TTS — see §6 |

**Pinning contract (W1, before any other AI work):** record in `server/core/models.ts` the exact model ID, inference profile ARN, region, SDK versions, and provider params, after a real successful invocation in our account. "Newest Haiku in region" is a selection heuristic, not a configuration. Model access is requested manually in-console (Amplify doesn't do it); whether a use-case submission is needed is confirmed per model at that time, not assumed from a version rule.

Plumbing: `aws amplifygen3 integration connect bedrock` per model → env vars + scoped IAM; code via `@ai-sdk/amazon-bedrock` + `fromNodeProviderChain()`. Note both capabilities (text/vision model *and* the embedding model) need granted ARNs — one pinned model ARN does not cover two models. `StoryModel`/`Embedder` interfaces keep providers swappable.

## 2. Chat (`POST /api/chat`)

Follows the universal sequence (`02-system-design.md` §3.1): validate session + conversation ownership → compute the fingerprint from the resolved inputs → privileged `begin_ai_operation(subject, 'chat_message', idempotencyKey, fingerprint)` (`03-data-model.md` §2.1–2.2) → reserve provider-budget units (`08` §3) → assemble context → stream → persist → finalize (conditional transition — a result landing after the sweep refunded the op is discarded, `03` §2.3).

**Transport:** a `fetch` POST whose response body is a typed event stream read via `ReadableStream` (not native `EventSource`, which can't carry a JSON POST). Events: `op` (operation id — first event), `token`, `done {messageId}`, `error {code}`. Once streaming has begun, a failure arrives **as an `error` event in-stream**, never as a replacement HTTP status.

**Recovery is operation-state, never assumption:** on disconnect the client calls `GET /api/operations/{idempotencyKey}` (owner-authenticated; contract in `03-data-model.md` §2.4) and renders by state — `succeeded` → fetch the stored message; `failed/refunded` → terminal error card (+ explicit retry = new key); `pending` → poll with backoff up to deadline + grace, then "still working — refunded if it fails." Reconnecting never re-fires inference, and **no code path assumes a final message exists**.

**Retries:** bounded, **before first output only**, under one shared 25 s deadline covering SDK and application retries together. After partial output, no silent whole-generation retry (it would duplicate text and hide cost): the operation fails visibly, is refunded via its linked `REFUND#<opId>`, and the UI offers an explicit "try again" (a new operation). A missing persisted message is a visible recoverable state, not an assumed fallback.

**Context assembly** (`server/core/prompts.assembleContext`) under **hard budgets enforced at ingress and assembly** — message length capped at input, per-section byte/token caps (system ≈ 400, curated context ≈ 2,000, history ≈ 1,200), truncation order: oldest history → extra POIs → never the system prompt; output reserved via `maxTokens` ≈ 1k. Ten turns is a window, not a budget — the caps are the budget. Curated stories carry provenance (`pois.sources`), injected as delimited data.

## 3. Photo recognition — the signature feature

### 3.1 Ingestion ("this is the Tashkent TV Tower — remember it")
Admin uploads 3–5 reference photos (angles/light/seasons) → resize ≤1024 px → Titan embed → `poi_photos.status: pending → ready`. Bounded concurrency, per-photo idempotent retry (`02` §3.3). Separately authorized and budgeted — **not** credit-gated (admin ops are not traveler ops). No training, no endpoints, no idle cost; a new landmark is live in minutes *after its photos pass ingestion*.

### 3.2 Query (`POST /api/identify`) — the decision function, **evaluated strictly in order**

Inputs: `s1` = best per-POI score, `s2` = second-best **distinct POI** score (per-POI aggregation in `03-data-model.md` §3), `m = s1 − s2`. The rules below apply top-down; **the first matching rule decides**, which removes every overlap (a low-scoring single candidate is *unknown* by rule 3 before rule 5 can see it; a low-scoring tie likewise never reaches rule 6):

1. **No GPS** → never run the coordinate query blind: manual pin / chosen POI, or an explicit city-bounded fallback.
2. **No candidates in 500 m** → re-run once at 5 km; still none → **unknown** (vision-only, honest).
3. **s1 < 0.55** (quality gate, applies regardless of candidate count) → re-run once wider (nearby candidates existing doesn't mean the right one is among them); still s1 < 0.55 → **unknown**.
4. **Single candidate** (no s2 exists, and s1 ≥ 0.55 by rule 3) → **probable**, never confident — a margin that can't be computed can't be claimed, and a weak match is not upgraded for lack of rivals.
5. **s1 ≥ 0.75 and m ≥ 0.10** → **candidate-confident**, still subject to the verifier (§3.3); the UI shows nothing definitive until the verifier's decision returns.
6. **Otherwise** (0.55 ≤ s1 < 0.75, or high score with m < 0.10, including ties m ≈ 0 within ε) → **probable**: "This looks like {name} — am I right?" + correction chips (both candidates on a tie).
7. **Verifier post-check (applies to every proposed identity):** `reject`/`uncertain` downgrades to unknown/probable — the verifier's decision, not the similarity score, controls the displayed identity. The verifier can only **downgrade**, never upgrade: a `match` on a *probable* candidate confirms the probable presentation, it does not promote it to confident.

**Bounded procedure, not a loop:** the pipeline performs at most **one** widened retrieval total (triggered by rule 2 *or* rule 3, whichever fires first), then evaluates rules 3–6 exactly once on the final candidate set. There is no iterative widen-and-retry.

Scores are cosine similarities, **not probabilities** — the UI never says "95% sure". All thresholds (0.75/0.55/0.10/ε) are provisional until the §3.4 evaluation, then frozen in `server/core/recognition.ts` with the evaluation results beside them.

### 3.3 Verification is a structured contract, not a vibe

The storyteller call doubles as verifier for latency reasons, but with discipline: Claude receives the photo + proposed identity + reference facts and must return a **structured response**: `{decision: match|uncertain|reject, story}`. The `decision` field drives application state and the displayed header; the story renders after the decision is processed, never before. Caveats stated honestly: passing the candidate identity can **anchor** the model, so this reduces embedding false-positives rather than eliminating them, and it is not independent ground truth — which is why the verifier post-check (§3.2 rule 7) exists and why §3.4 measures the *combined* pipeline. Authoritative facts in the story come only from the curated content.

### 3.4 Evaluation before the pitch (W2, not W5)

Build a **holdout set captured separately from the reference photos**: different days/angles/light, night shots, partial views, interiors, unknown landmarks, unrelated photos, lookalike pairs (domes, mosaics), missing/bad GPS. Measure: confident-precision (the metric that matters — **a false confident identity is worse than an honest unknown**), top-k recall, unknown-rejection rate, p50/p95 latency, observed per-call cost. Tune thresholds on a separate slice from the one reported. Results and limitations go in the article — honest numbers are a storytelling asset.

### 3.5 Correction loop
"Am I right?" taps are logged on the message. Roadmap: confirmed traveler photos → admin approval queue → new reference photos.

## 4. Grounding: RAG-lite now, vector RAG later

MVP retrieval = geo-scoped injection of curated stories (§2): proximity *is* relevance for "what is this building", the corpus is tiny and curated, and semantic search adds nothing yet. Upgrade path stays in the same database (story-chunk embeddings in pgvector) behind `assembleContext()` — trigger: content outgrows per-POI stories. Honesty hierarchy in the prompt: curated facts > model memory > admitted uncertainty.

## 5. System prompt (v1, versioned in `server/core/prompts.ts`)

```
You are CityLore, a local friend and storyteller in {city}. The traveler
has limited time and explores on foot.
- Reply in {language}. Warm, vivid, concrete; 120–200 words unless asked.
  One story per reply, ending with ONE nearby suggestion.
- CURATED CONTEXT below is verified local lore: prefer it over memory.
  If you use general knowledge for specifics, say so briefly. Never
  invent dates, names, or architects.
- When asked to assess a proposed identity for a photo, return the
  structured decision first; if the photo clearly doesn't match, reject.
  Never identify people; places only.
- Politely decline requests unrelated to travel and city exploration.
[CURATED CONTEXT] … [NEARBY] …
```

## 6. Voice

| Direction | MVP | Upgrade |
|---|---|---|
| In | Browser `SpeechRecognition` → text → normal chat (0 credits). Feature-detected; **disclosed in the privacy note** (speech may be processed by the browser vendor's service — zero app-side fee ≠ on-device) | Transcribe (roadmap) |
| Out | **Browser `speechSynthesis`** (0 credits) | **Polly**, behind the same `TTS` interface, conditional on the permissions spike (`02` ADR 12 — custom integrations require full permissions mode; adopting Polly = deliberately narrowing the environment role) |

**Polly contract when adopted:** neural voices cost **$16 per 1M characters (~$0.016 per 1k-char story)** — the earlier $0.004 figure was the standard engine's and was wrong. Pricing policy (decided): **cache lookup happens before charging; cache hits are free and never call Polly**; only a miss charges 1 credit and synthesizes. Cache identity = hash of (text, language, voiceId, engine) — all four in the key, so a story edit or voice change misses correctly. Concurrent first requests for the same key single-flight behind a lock row. Audio is served by presigned GET (private), not a shared public CDN path. Expect limited cache value if stories become personalized; the cache earns its keep on the canonical POI narrations.

## 7. Cost & abuse controls (AI-specific)

- Per-user: credit admission (wallet) + rate limit counting **attempted operations** (`ai_operations` rows/min — failed attempts count, since refunded failures would be invisible in net spend).
- Global: the weighted provider-budget reservation at admission (`08-cost-ops.md` §3) — the layer that caps account-farming, which wallets can't.
- Admin ingestion: rate-limited + reserves from the same global budget (1 unit per photo embedded).
- Inputs: images ≤ 8 MB via direct-to-S3 (server-verified size/type/pixels before inference, `07-security.md` §4); text length caps at ingress.
- `AI_DISABLED` kill switch is **checked at admission at runtime** (DB/config flag readable without redeploy), so containment doesn't wait on a deployment.
- Structured metric per call (model, latency, tokens, outcome) → dashboard.
