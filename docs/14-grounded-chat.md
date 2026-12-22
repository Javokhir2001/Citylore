# Grounded text-chat slice

## Implemented boundary

The `/chat` page opens a Tashkent city-guide conversation without requiring a
selected place. It also supports optional POI-bound conversations, latest-100-message history,
streaming provisional answers, and owner-only operation recovery. The map links
with `/chat?poi=<uuid>`; saved conversations use `/chat?conversation=<uuid>`.
The latest 30 conversations appear in the sidebar. These are bounded windows,
not deletion of older records. No photograph, voice, tool execution, web search,
or arbitrary provider/model selection is exposed.

The BFF revalidates managed authentication on every request. It computes the
subject and request fingerprint itself, enforces same-origin JSON mutations,
and uses a server-only SigV4 service-role client for narrowly scoped RPCs.
Browser-supplied subjects, prices, context, provider settings and output are
not accepted. The hosted SigV4/auth/Data API path still requires preview checks;
local tests use synthetic managed-auth/provider fixtures and real PostgreSQL.

## API and durable state

- `GET /api/conversations`: latest 30 owned conversations.
- `POST /api/conversations`: `{id, poi_id?}` creates an owned conversation
  idempotently. Omitted or null `poi_id` starts a Tashkent city guide; an explicit
  POI must be published in an active city. Reusing the ID with a different owner
  or POI scope is rejected. Bare `/chat` reuses the first no-POI guide from the
  latest 30 owned conversations (backend newest-first order), creating only when
  that fetched window has no guide. It canonically navigates before enabling the
  composer, without charging credits. Explicit conversation URLs take priority;
  POI deep links retain place-bound creation. **New conversation** deliberately
  creates a fresh guide via `/chat?new=1`, then navigates to its canonical URL.
  This client reuse is not API creation rate limiting or a cross-tab uniqueness
  guarantee; concurrent first visits may still create distinct conversations.
- `GET /api/conversations/history?conversation=<uuid>`: latest 100 messages,
  frozen curated source references and the current pending idempotency key.
- `POST /api/chat`: `{conversation_id, key, question, max_answer_chars, max_credits}`.
  The answer cap is an integer from 1 to 4,000 Unicode scalar values; the maximum
  credit acknowledgement must exactly equal the server-computed quote. Missing
  acknowledgements and forged/lower quotes are rejected before admission. Keys are 16–100 ASCII
  alphanumeric/underscore/hyphen characters. Questions are nonblank and at most
  4,000 UTF-8 bytes; the full JSON envelope is bounded at 8,192 bytes.
- `GET /api/operations?key=<key>`: own state only, never inference. This is
  **not a read-only database operation**: checking expired work can commit an
  idempotent compensating refund. Responses are private/no-store; do not cache,
  prefetch, or replace this recovery path with a cacheable status read.

The POST response is newline-delimited JSON with `op`, `token`, `done`,
`recovery` or `error` events. `done` follows successful database finalization,
not merely the last provider token. Provisional text is marked unsaved and is
not treated as durable history after interruption. Tokens render as plain text.
Reference links are validated HTTPS URLs and labeled curated references for the
place or city guide, not model-verified per-claim citations.

Admission serializes on the existing subject lock and binds the conversation,
question, optional published POI/version, bounded facts/history and source snapshot.
General-guide turns snapshot up to four published Tashkent stories and ten
references from an active city. Planning and orientation do not require a POI;
place-specific facts must come from the supplied catalog. Current opening hours,
prices, accessibility and live conditions are not verified by this service.
City guides currently start in Tashkent; other cities remain map-browsable and
can be discussed through their POI context. General city switching is not exposed.
The wallet debit, one provider-budget unit and durable user message commit in
one transaction. A rejected budget admission rolls back all three, rather than
leaving a debit needing compensation. Replays neither debit nor reserve nor
invoke the provider. Only one pending turn per conversation is permitted.

Failed provider streams are refunded through the existing idempotent refund
function. An ambiguous finalization is not assumed failed: a committed success
cannot be refunded. SDK and application generation retries are both disabled.
The shared provider deadline is 25 seconds; output is capped at 1,000 tokens and
32,000 UTF-8 bytes. Prompt sections have explicit byte limits; byte bounds are
not a claim of an exact model-specific tokenizer count. Published content and
history are delimited untrusted data. They do not authorize tools or override
system instructions; this reduces rather than eliminates prompt injection.

On a transport failure/reload, the UI polls operation state with bounded
backoff, never re-POSTs the question. Recovery after a 45-second lease atomically
refunds pending work under the same subject lock as finalization. New admissions
also reap this owner's expired chat operations **only if that new admission
commits**. A later kill-switch, rate, budget or catalog rejection rolls back that
same-transaction sweep; the status-only recovery endpoint can still commit the
refund independently. There is **no background
sweeper**: abandoned operations are compensated when their owner returns and
checks/re-admits. If recovery remains unavailable, sending is blocked and the UI
offers a status-only check. Partial results arriving after a refund are discarded.

## Usage-based CityLore credits

Pricing v1 charges **one credit per started 500 Unicode scalar values** of the
current question plus the durably saved answer combined (minimum one). Whitespace
counts, emoji/combining sequences can contain multiple scalar values, and malformed
surrogates are rejected. This is product pricing, **not Bedrock token metering**.
Instructions, curated context and prior turns are not charged again to the user,
though the provider can bill for processing them. Model output prices and language
specific tokenization are not represented exactly by character pricing.

Before Send, the composer shows question cost, selected answer-character limit,
and maximum total charge. The BFF binds both acknowledgements into idempotency.
`admit_priced_chat_turn` atomically enters the shared abuse gate, reserves the full
maximum against the wallet and records `app.chat_credit_reservations`; insufficient
funds roll back wallet, attempt reservation and durable user message together.
`finalize_priced_chat_turn` atomically saves the answer and returns unused credits
through the deterministic `SETTLEMENT#<operation>` ledger entry. The original debit
continues to record the full reservation for refund integrity; net charge is that
debit minus settlement, with actual charge recorded separately. Duplicate finalization
or refund-after-success cannot release more credits. A failed/interrupted generation
refunds the full reservation exactly once. Recovery/refund and settlement serialize
on the same subject lock; a refund winner prevents late answer persistence.

The stream caps the answer before emitting characters beyond the agreed limit and
aborts generation at that boundary; the saved answer may end mid-sentence. Provider
cancellation is best effort, not a guarantee of no additional AWS billing. Existing
1,000-output-token, byte and deadline bounds remain; they can end generation before
the selected character maximum. The unused reservation is released only after durable
success, not merely after the last streamed chunk. Old pending operations retain
their original refund contract; existing saved history/recovery remains available.

The pricing rule applies to **all current accounts**, regardless of where credits
came from. This change does not implement payments, a paid entitlement, or a paid
bypass of the demo inference allowance. That requires a separate server-verified
payment/allowance integration; a browser `paid` flag is never trusted. Keep the
existing global safety controls active until that integration is reviewed.

## Retention and deletion constraints

`app.chat_turns` currently has no expiry or cleanup job. Its durable rows retain
context/source snapshots used by saved answers; the latest-100 history window
is a response bound, not a retention policy. A future cleanup policy must define
snapshot/history retention explicitly before deleting these rows.

The `conversations.poi_id` foreign key also constrains content deletion. Future
account/content deletion must order or explicitly reconcile conversations,
messages, operations and chat-turn snapshots before removing referenced POIs;
this slice does not implement that deletion workflow or a cascade policy.

## Activation: separate authorization required

Nothing in this change enables hosted inference or modifies IAM/integrations.
[Bedrock connection readiness](16-bedrock-connection.md) provides current sourced
model options, offline budget/policy planning and owner-only setup instructions.
Both gates default closed:

1. Server configuration requires `CITYLORE_AI_ENABLED=true`, `BEDROCK_REGION`
   and an exact `BEDROCK_MODEL_ID` from a pinned Amplify Bedrock integration.
   There is no guessed default model or automatic model subscription.
2. The database singleton `app.ai_runtime_config` starts with `disabled=true`.
   An operator can flip it at runtime without redeployment. Its daily allowance
   is at most **100 attempts per UTC day**, with at most six attempted
   operations per owner per rolling minute (failed/refunded operations count).

The launch admission gate additionally enforces **1,000 total reserved attempts**
across all retained daily budget rows, **10 new attempts per rolling minute**
globally, **one unexpired pending turn per owner** across conversations and
**five globally**. A transaction-level lock on the runtime singleton serializes
these checks and the canonical debit/reservation transaction across instances;
there is no process-local counter or IP-header trust dependency. Matching replays
still undergo canonical ownership/fingerprint validation and consume no new slot.
The underlying admission RPC is private and has no client/service-role EXECUTE
permission; only the outer service-role RPC can enter it.

`app.inference_attempts` records only opaque operation IDs and admission/lease
instants, without prompts or owner identifiers. It deliberately has no cascading
foreign key: deletion of application history cannot erase the global minute
counter or prematurely free an unexpired global slot. Completed/refunded work
frees its pending slot, not its minute/daily/total reservation. Missing protection
state or database errors stop admission before inference. Burst/concurrency
denials return `RATE_LIMITED` (HTTP 429, `Retry-After: 60`); exhausted daily/total
allowance returns `PROVIDER_BUDGET_EXHAUSTED` (HTTP 503).

Concurrency is a **database admission lease**, not a guarantee that AWS stops
processing a canceled request. Leases expire after 45 seconds; the application
aborts generation after 25 seconds. Process suspension, network delays and
provider-side cancellation behavior can outlive local deadlines. Daily/total
reserved-attempt ceilings remain the cost boundary even in those cases. These
controls do not bound hosting, database, authentication-email or network costs
from abusive traffic; edge filtering is a separate defense.

Retain **all** `app.provider_budget` rows: their sum is the non-resetting launch
allowance. Do not prune/reset them or lower their counters during normal cleanup.
Existing reservations before this migration count toward the total; if already
exhausted, new inference remains stopped. Increasing the launch allowance requires
an explicitly reviewed change, not an automatic daily refill. Attempt history also
has no automatic retention job; any future cleanup must preserve the full rolling
minute and all unexpired leases.

Provider-budget days use UTC and independent users contend on an atomic daily
counter. A reserved unit remains consumed even after a user-credit refund, and
is conservatively retained if a process dies before invoking the provider. The
budget bounds attempts, not dollars; no billing guarantee is made. No additional
retry can evade the reservation because the SDK uses `maxAttempts:1` and there
are no route-level generation retries.

Before activation, separately approve the exact regional model/profile and its
pricing/input limits, provision the least-privilege preview integration, verify
account access and billing alarms, and run an expressly budgeted hosted smoke.
No production role repair or cloud configuration is part of this PR.

Server service-role RPC credential resolution additionally requires an explicit
valid `AWS_REGION` for the hosting region; there is no Stockholm or other silent
fallback. This is separate from the approved model's `BEDROCK_REGION`.

The direct AWS Bedrock Runtime SDK implements the existing `StoryModel`-style
boundary without the planned AI SDK wrapper, making retries and Converse event
completion explicit. It uses the standard SDK credential chain; credentials and
raw provider errors never go to the browser. Per-call CloudWatch dashboards and
alarms remain an operational prerequisite, not resources created by this code.
## Explore and conversation surfaces

Map and chat use compact operational headings rather than marketing heroes.
Chat has an independently scrolling transcript, a persistent composer, distinct
speaker treatments and a compact conversation-history disclosure on mobile.
Privacy/credit details and map availability are progressively disclosed; disabled
or unconfigured integrations retain honest states rather than fabricated results.
The Quiet brand mark, icon sprite and colored-house master assets are reused.

The map explicitly prefers `tashkent` when available, independently of catalog
ordering; explicit city choices win, with the first available city as fallback.
The additive Tashkent seed includes Amir Temur Square. Its original summary and
square-level map center (not an entrance) come from the official tourism page:
https://uzbekistan.travel/en/o/sqvare-of-amir-temur/ . Stockholm is retained.
No basemap provider or live inference is activated by this redesign.
