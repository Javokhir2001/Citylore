# Grounded text-chat slice

## Implemented boundary

The `/chat` page supports POI-bound conversations, latest-100-message history,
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
- `POST /api/conversations`: `{id, poi_id}` creates an owned conversation
  idempotently; only a published place in an active city can be selected.
- `GET /api/conversations/history?conversation=<uuid>`: latest 100 messages,
  frozen curated source references and the current pending idempotency key.
- `POST /api/chat`: `{conversation_id, key, question}`. Keys are 16–100 ASCII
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
place, not model-verified per-claim citations.

Admission serializes on the existing subject lock and binds the conversation,
question, published POI/version, bounded facts/history and source snapshot.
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
Both gates default closed:

1. Server configuration requires `CITYLORE_AI_ENABLED=true`, `BEDROCK_REGION`
   and an exact `BEDROCK_MODEL_ID` from a pinned Amplify Bedrock integration.
   There is no guessed default model or automatic model subscription.
2. The database singleton `app.ai_runtime_config` starts with `disabled=true`.
   An operator can flip it at runtime without redeployment. Its daily allowance
   is at most 2,000 units and attempted operations are limited to six per owner
   per minute by default (failed/refunded operations still count).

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
