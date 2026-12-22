# CityLore AI — Cost Model & Operations

> **Implemented chat controls:** [14-grounded-chat.md](14-grounded-chat.md) describes the atomic `admit_chat_turn` wallet+daily-budget gate, conservative reservation retention, attempted-operation limit, runtime kill switch and owner-triggered expiry recovery. Hosted inference is disabled. The remaining operational infrastructure and dollar estimates below are not claims of deployed alarms or measured billing.

Rule: **no dedicated always-on application or inference infrastructure.** Backend compute sleeps when idle; storage, operational activity, and usage-based services still bill. Every traveler AI action is credit-metered; admin and global allowances cover what wallets can't (`07-security.md` §2). **All dollar figures below are estimates from published rates, not observed usage** — this file is the single canonical cost model (no other doc quotes prices), and the article's "what it costs to run" section reports *measured* numbers from our dashboard, labeled as such.

## 1. The Amplify Gen 3 free plan (Basic, $0/mo) vs our needs

One app, **one backend**, environment *branches* (preview + production) that share the backend's allowance and failure domain (`02` §4).

| Allowance (Basic) | Our usage & the honest caveat |
|---|---|
| 100 BCU-hrs compute per backend /mo | At the documented 0.5 BCU minimum awake capacity this is ≈ **200 awake-hours/month** (always-on would need ~360). Fine for bursty demo traffic + 5-min sleep — but preview-branch activity draws from the same pool, so previews stay frugal in judging weeks |
| 5 vCPU-hrs + 400 GB-hrs memory hosting /mo | **Builds share this pool with SSR.** Route handlers are I/O-bound, but frequent preview builds/CI experiments are the likelier drain — batch pushes, keep CI lean, watch the meter. Sufficiency is monitored, not assumed |
| 1 GB database storage | POIs + ledger + messages ≪ 1 GB (photos in S3; embeddings ≈ 4 KB each) ✓ |
| 100 GB transfer, 1M requests | ✓ at demo scale |
| **Auth email: 100 OTP emails /account /region /day** (shared sender) | **A hard demo ceiling** — thousands of signups in a day is impossible on defaults. Mitigations: §4 judge/demo plan; configure own SMTP (e.g., SES) or add Google sign-in before any traffic push. Do not discover this during judging |

**Three availability traps, all owned:**
1. **7-day idle pause** — a paused free backend does *not* wake on request (`aws amplifygen3 backend resume`). Mitigation: the daily synthetic check (§4) is real backend traffic.
2. **Allowance exhaustion pauses the backend until next month** — judging runs weeks past submission. Mitigation: monitor remaining allowance (not just liveness) with alert thresholds at 50/75/90%.
3. **Plan upgrade as contingency is NOT pre-approved.** "Built on the free tier" is the rule; whether upgrading mid-judging is permissible is an organizer question — ask in the hackathon Discussion tab and record the answer. Until confirmed, the plan is: stay within Basic by design, not by luck.

## 2. Costs outside the Amplify plan (standard rates; estimates until measured)

### Idle
| Item | Idle cost |
|---|---|
| S3 (few GB photos + audio) | < $0.50/mo |
| Amazon Location / Bedrock / Polly | $0 idle, pay-per-use |
| CloudWatch, Budgets | free tier at our scale |
| **Total idle** | **≈ $0.50/mo** — *not zero; storage is retained and billed* |

### Per action (estimate ranges; pin model/region, then measure)
| Action | Est. AWS cost | Credits |
|---|---|---|
| Chat message (Haiku-class, ~3k in / ≤1k out) | ~$0.003–0.006 | 1 |
| Photo ID (Titan embed + vision call) | ~$0.004–0.008 | 2 |
| Narration — browser TTS (MVP) | $0 | 0 |
| Narration — Polly neural *if adopted* (~1k chars) | **~$0.016** uncached; $0 on cache hit (hits are free and checked before charging) | 1 on miss only |
| Map session (~50 tiles) | ~$0.002 | 0 (loss-leader) |

### Unit economics (self-consistent with the ranges above)
- Fully-spent 20-credit signup grant (chat-only mix): **$0.06–0.12/user**.
- A judging **scenario** (not a worst case — uncached narration, daily top-ups, retries, and admin usage all push it up): 2,500 curious users spending chat-only grants ≈ **$150–300** before storage/email/tiles. The launch hard stop is **100 reserved chat attempts per UTC day and 1,000 total** across retained budget days. These are attempt ceilings, not dollar caps; the per-call model, input/output bounds and billing rates determine spend. AWS Budgets provides delayed alerts, not a money-level hard stop.
- Hypothetical $2.99 per 100 credits (illustrative, not validated willingness-to-pay): 100 chat credits cost $0.30–0.60 → **~80–90% gross margin on inference alone**, before payment fees, maps, email, storage, refunds, and free users. Good economics, stated honestly.

## 3. Cost controls (priority order)

1. **Admission controls** (architectural, immediate): per-user wallet; attempted-operation rate limit; **global daily provider budget with an atomic reservation contract** (below); separate admin ingestion budget; `AI_DISABLED` runtime flag readable without redeploy.

   **Reservation contract ("checked at admission" is not a concurrency model — this is):** a small table + function, no new service. `app.provider_budget(day, reserved_units, cap_units)` with `app.reserve_provider_units(n)`: an atomic conditional increment (`update … set reserved = reserved + n where day = <utc date> and reserved + n <= cap` — 0 rows = exhausted → typed 503/maintenance card; the day row is upserted on first reservation, days keyed in **UTC**, no rollover carry).

   **Units are weighted by provider calls, not one-per-operation** (a photo ID is *two* model invocations): `chat_message` = 1 (one Converse call), `photo_id` = 2 (Titan embed + vision verify), Polly `narration` = 2 (per ≤ 1k-char bounded synthesis ≈ $0.016 at list price), admin ingestion = 1 per photo embedded. A unit therefore represents one bounded model invocation estimated at ≤ ~$0.008 under our enforced input/output caps.

   **Timing — reserved at admission, one place only** (this supersedes any per-attempt phrasing): immediately after `begin_ai_operation` charges credits and before any provider call, the route reserves the operation's full weight. Replays reserve nothing (no new attempt); each *additional* route-level retry reserves its own units before firing; **SDK auto-retries are disabled (`maxAttempts: 1`)** so the counting boundary observes every underlying attempt. If the reservation fails after credits were charged, the route refunds the operation (`refund_ai_operation`) and returns the 503 — never a charged user against a stopped provider. A reservation is released **only** when no provider call was actually started; a **user-credit refund never releases consumed provider budget** — Bedrock billed us regardless.

   Launch cap: **100 chat attempts/day and 1,000 total**, enforced before provider invocation. **10 new attempts per rolling minute globally**, **six per owner**, and pending-admission concurrency of **one per owner / five globally** bound bursts. See [the implemented gate](14-grounded-chat.md) for lease/cancellation caveats. Retain all daily budget rows: refunds and account/history deletion do not restore this allowance. This is an attempt limit, not a dollar cap; it does not cap hosting/database/email costs. Budget-threshold alarms remain planned, not deployed by this change.
2. **AWS Budgets** (Pulumi-managed): $10 warn / $25 alert / $50 alarm → email. **Budgets are delayed alerts, not caps** — billing data lags, so thresholds can be exceeded before notification. They are the independent backstop behind layer 1, never the primary control. Created in W1 before the first Bedrock call.
3. `maxTokens` caps; ingress text/image budgets; images resized before embedding; narration cache.
4. Pinned model ARNs in integrations = scoped IAM also blocks accidental expensive-model use.
5. Weekly Cost Explorer review (§4).

## 4. Observability & rituals

- **Structured logs** (JSON: requestId, hashed user, action, latency, tokens, outcome) → CloudWatch; saved Logs Insights queries in `ops/queries/`.
- **Metrics:** `BedrockLatency`, `TokensIn/Out`, `RecognitionConfidence`, `AdmissionDenials` (by layer), `RefundsIssued`, `OpsPendingStale`, backend allowance consumption.
- **Alarms:** 5xx > 5%/5 min; p95 chat > 15 s; budget thresholds; daily attempted-operations ceiling; allowance 50/75/90%.
- **Ownership note:** these metrics/alarms/dashboards and the synthetic check are resources too. Decision: **the Pulumi stack owns them** alongside the bucket and Budgets (it's already the "things Amplify doesn't manage" home) — the earlier "Pulumi owns exactly S3 + Budgets" claim is hereby widened to "S3, Budgets, CloudWatch alarms/dashboard, synthetic-check schedule." Emission is code we write; nothing materializes by being named in a doc.

| Cadence | Ritual |
|---|---|
| Per deploy | Preview deploy → E2E golden path + negative tests → promote |
| Daily (judging weeks) | Synthetic check that **actually exercises the backend** — sign-in-less health route is not enough: perform one authenticated cheap read (hits Postgres through RLS), assert latency/status; alarm on failure. Daily cadence balances pause-prevention against waking the DB for nothing; an outage window up to ~24 h between checks is a consciously accepted risk, shortened during judging gates by an extra midday check. Weekly: one tightly budgeted real-inference smoke test |
| Weekly | Cost Explorer, allowance meter, `npm audit`, dependency PRs, catalog export (§5) |
| Jan 14 | Freeze `main`; verify backend resumed/unpaused, alarms armed, demo accounts credited; record fallback video of the live app; re-verify daily checks are green |

## 5. Backup & recovery (Basic plan reality)

- **There is no point-in-time restore on Basic** — AWS states this explicitly. Plan accordingly:
  - **What matters:** curated catalog (POI content + reference photos + embeddings-reproducible-from-photos) = admin labor.
  - **RPO:** ≤ 7 days via weekly `scripts/export-pois.ts` (JSON incl. sources/licenses) **plus reference-photo backup** (S3 → versioned export or local archive — JSON without image bytes does not rebuild recognition). Exports of *user* data stay out of the public repo; only licensed catalog material is committed as seed.
  - **RTO:** fresh deploy + migrations + seed + re-ingest. **Target < 1 h — a target until one restore drill proves it (scheduled in W5).** User conversations/wallets are declared acceptable-loss for MVP — a conscious free-demo tradeoff, to be disclosed in the in-app privacy note **when it ships** (no privacy notice exists yet; it's a W4 deliverable) and revisited before any paid credits exist.
- Infra recovery: repo (amplify.jsonc + migrations) + `pulumi up`.
