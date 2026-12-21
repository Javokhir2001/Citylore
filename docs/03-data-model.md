# CityLore AI — Data Model (LLD)

Store: **Amplify Gen 3 managed PostgreSQL 17** with **PostGIS** (geo) and **pgvector** (embeddings). Schema lives in `migrations/*.sql`, applied per deployment (expand/contract discipline — §7). Client CRUD goes through the Data API (PostgREST) under **row-level security**; anything involving credits, AI, or S3 goes through route handlers.

> **Status: proposed design with an implemented catalog baseline.** The migrations implement `cities`, `pois`, and `poi_photos` with the fields and publication semantics below, including the city foreign key, draft/published status, version, content/provenance fields, and private story drafts. Published map browsing is public through explicit anonymous column grants and active-city/published RLS; personal data and all writes remain private. See [the public contract](17-public-discovery.md). Publication is an explicit status change, not timestamp scheduling. Profile bootstrap, owner-scoped profile/ledger access, the operation/price schema, server-only transactional AI admission/replay and refunds are also implemented and covered by local PostgreSQL tests. Conversation/message tables with owner-only reads, conversation-bound admission and atomic text-result finalization are also implemented locally. Provider execution/budget reservation, structured photo/audio result persistence, stale recovery, demo top-ups, transcript creation/management routes, admin workflows and hosted integration remain contracts to implement and test; the negative tests in `05-frontend.md` §8 remain part of the definition of done.

## 0. Identity, privilege, and RPC placement (read first)

- **Auth subjects are `text`, not `uuid`.** Gen 3's `auth.uid()` and Better Auth user IDs are text. All owner columns are `text`; application entities keep `uuid` PKs.
- **Two database identities, different guarantees:**
  - **User-scoped** (user token via Data API/RPC): `auth.uid()` is the subject; RLS + grants enforce.
  - **Privileged** (`service_role` via SigV4): **bypasses RLS**, and **carries no end-user `auth.uid()`** — a privileged call must pass the session-derived subject explicitly as a parameter, and the route must have validated it first.
- **RPC placement (per Gen 3 Data API docs, functions are exposed from `public` only):**
  - Private schema **`app`** (created and owned in migration 0001) holds internals. Nothing in `app` is API-callable.
  - **`public`** holds thin API entry points. Grants are explicit per function:

  | Function (public) | Execute granted to | Subject comes from |
  |---|---|---|
  | `begin_ai_operation(subject, action, idem_key, fingerprint)` | `service_role` only — **server-only; browsers cannot call admission** | explicit parameter, session-validated by the route |
  | `begin_ai_conversation_operation(subject, action, idem_key, fingerprint, conversation_id)` | `service_role` only — binds chat/photo text results before execution | explicit parameter, session-validated by the future route |
  | `ensure_profile()`, `demo_topup()` | `authenticated` | `auth.uid()` (per-subject lock + deletion-tombstone check first, §2.6) |
  | `finalize_ai_operation(op_id, new_status, result_msg)` | `service_role` only | op row itself |
  | `refund_ai_operation(op_id)` | `service_role` only | derived from the locked op row |
  | `sweep_stale_operations()`, `recompute_balance(subject)` | `service_role` only | explicit parameter |

  Admission is deliberately **not** browser-callable: every AI operation already flows through a route handler (the model call is server-side), so there is no legitimate direct-client path — and admission needs the route-computed payload fingerprint (§2.2), which a client could otherwise fabricate. The route validates the session, resolves and authorizes the inputs, computes the fingerprint, then calls `begin_ai_operation` privileged with the session-derived subject.

  Every privileged function listed above: `security definer`, **empty `search_path`** (`set search_path = ''`), **fully schema-qualified names** (`app.ai_operations`, `public.profiles`…), `revoke all from public` then the single grant above. `security definer` is privilege escalation — these four disciplines are each mandatory, per function. The read-only `public.nearby_pois` catalog RPC instead uses `security invoker`, is executable only by `authenticated`, and returns explicitly selected public catalog fields under the caller's grants/RLS; it must not elevate a traveler to the table owner's privileges.

## 1. Schema

```sql
-- 0001_extensions.sql
create extension if not exists postgis;
create extension if not exists vector;
create schema app;                -- private: not exposed by the Data API
revoke all on schema app from public;

create function app.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at := now(); return new; end $$;
-- attached as BEFORE UPDATE trigger wherever updated_at exists
```

### profiles
```sql
create table public.profiles (
  id             text primary key,             -- = auth.uid()
  email          text not null,
  display_name   text,
  language       text not null default 'en' check (language in ('en','ru','uz')),
  role           text not null default 'user' check (role in ('user','admin','demo')),
  credit_balance int  not null default 0 check (credit_balance >= 0),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
```
`public.ensure_profile()` returns the caller's profile row. Its subject comes exclusively from `auth.uid()`. On first creation, email is read from that subject's managed `auth."user"` record; absent identity or blank/missing email fails without a profile or grant. Caller-provided email is not accepted. A deterministic `SIGNUP#<subject>` ledger insert grants 20 credits once, atomically. Retries preserve the existing wallet, role, preferences and initial profile email rather than resynchronizing or resetting them. The per-subject lock precedes the tombstone check.

Grants/RLS: owner `select`; owner `update` of `display_name`, `language` only (column grant). `role`/`credit_balance`: no client write path. `demo` role (judge accounts, demo-access requirements): same reads, but denied account deletion and profile edits; demo data is wiped by a daily reset job. Admin promotion = migration or manual privileged update only.

### deleted_subjects (deletion tombstone — survives every cascade)
```sql
create table app.deleted_subjects (
  subject text primary key,
  requested_at timestamptz not null default now(),
  state text not null default 'draining' check (state in ('draining','cleaned','done')),
  cleanup_manifest jsonb not null default '{}'   -- (key, version_id) pairs etc., captured before cascade
);
```
A tombstone check alone is not an exclusion boundary — a request could pass its check just before deletion commits. Every lifecycle-sensitive transaction therefore checks this table **under the per-subject lock** (§2.6), which deletion also takes before writing the tombstone (`07-security.md` §5).

### cities / pois / poi_photos
```sql
create table public.cities (
  id text primary key, name text not null,
  center geography(point) not null,
  default_zoom int not null default 13,
  status text not null default 'active'
);
-- RLS: anon/authenticated select where active; anonymous column allowlist; no public writes

create table public.pois (
  id uuid primary key default gen_random_uuid(),
  city_id text not null references public.cities(id),
  name text not null, name_local text,
  category text not null check (category in
    ('landmark','mosaic','bazaar','museum','metro','street','other')),
  location geography(point) not null,
  hook text not null,
  story text not null,                    -- live, published lore
  story_draft text,                       -- autosave target; publish copies draft → live
  facts jsonb not null default '[]',
  sources jsonb not null default '[]',    -- provenance per claim
  story_only boolean not null default false,  -- explicitly not recognizable (no photo refs needed)
  hero_photo_key text,
  status text not null default 'draft' check (status in ('draft','published')),
  version int not null default 1,         -- optimistic concurrency
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index pois_location_gix on public.pois using gist (location);

create table public.poi_photos (
  id uuid primary key default gen_random_uuid(),
  poi_id uuid not null references public.pois(id) on delete cascade,
  s3_key text not null unique,            -- server-generated, never client-supplied
  license text not null default 'own',
  embedding vector(1024),
  embedding_model text,
  status text not null default 'pending' check
    (status in ('pending','ready','failed','deleting')),
  created_at timestamptz not null default now(),
  check (status <> 'ready' or (embedding is not null and embedding_model is not null))
);
create index poi_photos_poi_idx on public.poi_photos (poi_id);
```
Draft semantics (per `06-admin-panel.md`): only `story` has a draft twin; **all other publishable fields are manual-save, never autosaved** — so "published POIs never leak unfinished edits" holds exactly as far as the schema supports it. Travelers read published POIs minus `story_draft` (view/column grants); `poi_photos` is not traveler-readable.

### conversations / messages
```sql
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null references public.profiles(id) on delete cascade,
  title text, last_message_at timestamptz,
  unique (id, owner_id)
);
create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  owner_id text not null,
  role text not null check (role in ('user','assistant')),
  content text not null,
  poi_id uuid references public.pois(id) on delete set null,
  poi_name_snapshot text,
  photo_s3_key text, audio_s3_key text,
  operation_id uuid references app.ai_operations(id) on delete set null,
    -- valid: app.ai_operations is created first (migration-order note below)
  created_at timestamptz not null default now(),
  foreign key (conversation_id, owner_id)
    references public.conversations (id, owner_id) on delete cascade
);
create index messages_conv_idx on public.messages (conversation_id, created_at);
```
Composite FK makes "message owner = conversation owner" a database invariant. Coordinates are **never stored** — transient request inputs only.

### ai_operations / credit_entries / action_prices
```sql
create table app.ai_operations (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null references public.profiles(id) on delete cascade,
  action text not null,
  idempotency_key text not null,
  payload_fingerprint text not null,      -- ROUTE-computed canonical hash (see §2.2); never null
  credits_charged int not null,
  status text not null default 'pending' check
    (status in ('pending','succeeded','failed','refunded')),
  -- result_message_id is added AFTER public.messages exists — see the migration-order note below
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, idempotency_key)
);

create table public.credit_entries (
  id text primary key,            -- deterministic: 'SIGNUP#<uid>' | 'DEMO#<uid>#<date>'
                                  -- | 'OP#<op_id>' | 'REFUND#<op_id>'
  owner_id text not null references public.profiles(id) on delete cascade,
  delta int not null check (delta <> 0),
  reason text not null check (reason in
    ('signup_grant','chat_message','photo_id','narration',
     'demo_topup','refund','purchase')),
  operation_id uuid references app.ai_operations(id),
  created_at timestamptz not null default now(),
  check ((reason in ('signup_grant','demo_topup','refund','purchase')) = (delta > 0))
);
create index credit_entries_owner_idx on public.credit_entries (owner_id, created_at desc);

create table app.action_prices (
  action text primary key, credits int not null check (credits > 0)
);
insert into app.action_prices (action, credits) values
  ('chat_message', 1), ('photo_id', 2), ('narration', 1);
-- seed ships IN the migration (values mirror 01-product.md §4.3) — without it,
-- every admission on a fresh database fails with UNKNOWN_ACTION.
```

**Migration-order note (`messages` ⇄ `ai_operations` reference each other — neither complete CREATE can precede the other):** the migration creates `app.ai_operations` *without* `result_message_id`, then `public.messages` (whose `operation_id` FK now has its target), then closes the cycle:

```sql
alter table app.ai_operations
  add column result_message_id uuid unique
  references public.messages(id) on delete set null;
```

**Acceptance test: the full migration chain + price seed runs on an empty database**, not only against an already-populated dev database.

RLS: owner `select` on `credit_entries`; ledger and operations are written **only** inside the §2 functions. (`ai_operations` lives in `app`; the owner-visible operation status surface is `GET /api/operations/…`, §2.4.)

### files (user uploads)
```sql
create table public.files (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null references public.profiles(id) on delete cascade,
  s3_key text not null unique,     -- server-minted: uploads/<uid>/<fileId>.<ext>
  s3_version_id text,              -- pinned at validation; inference reads THIS version
  etag text,
  purpose text not null default 'identify',
  status text not null default 'pending' check
    (status in ('pending','uploaded','processed','failed')),
  size_bytes int, content_type text,
  created_at timestamptz not null default now()
);
```
Rows inserted only by the upload route (privileged, subject validated). A files row is bookkeeping, **not S3 authorization**; every resolve re-checks owner+purpose+status. Upload immutability is enforced, not assumed — §5.

## 2. Money: the durable-operation contract

### 2.1 `public.begin_ai_operation(p_subject, p_action, p_idem_key, p_fingerprint)` — race-correct version

Server-only (§0): the route hands in the session-derived subject and the fingerprint it computed from the resolved inputs — the function now actually *receives* what it compares, instead of pretending to derive it. Order of operations: **per-subject lock → tombstone check → price lookup → lock the wallet row → replay lookup under the locks → insert → debit.**

All arguments must be non-null and non-blank under the `btrim` guard below. Idempotency keys and fingerprints are opaque strings of at most **200 characters** each (not bytes); accepted values are preserved without trimming or truncation. Invalid arguments raise `INVALID_ARGUMENTS` with SQLSTATE `P0001`; route error mapping must preserve the documented error names.

**Action-price operating rule:** never delete rows from `app.action_prices`: price lookup precedes even a matching replay, so deleting an action makes its existing operations return `UNKNOWN_ACTION`. Reprice existing rows instead; retiring an action requires a future disabled flag that rejects only fresh admissions while preserving matching replays (not implemented yet).

```sql
create function public.begin_ai_operation(
  p_subject text, p_action text, p_idem_key text, p_fingerprint text)
returns table (operation_id uuid, status text, balance int, replay boolean)
language plpgsql security definer set search_path = '' as $$
declare v_price int; v_op app.ai_operations; v_bal int;
begin
  if p_subject is null or p_action is null
     or p_idem_key is null or p_fingerprint is null
     or pg_catalog.btrim(p_subject) = '' or pg_catalog.btrim(p_action) = ''
     or pg_catalog.btrim(p_idem_key) = '' or pg_catalog.btrim(p_fingerprint) = ''
     or pg_catalog.length(p_idem_key) > 200 or pg_catalog.length(p_fingerprint) > 200
    then raise exception 'INVALID_ARGUMENTS'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_subject, 42));  -- §2.6
  if exists (select 1 from app.deleted_subjects d where d.subject = p_subject)
    then raise exception 'ACCOUNT_DELETING'; end if;
  select credits into v_price from app.action_prices where action = p_action;
  if not found then raise exception 'UNKNOWN_ACTION'; end if;

  select credit_balance into v_bal from public.profiles
    where id = p_subject for update;                   -- wallet lock
  if not found then raise exception 'NO_PROFILE'; end if;

  select * into v_op from app.ai_operations
    where owner_id = p_subject and idempotency_key = p_idem_key;
  if found then
    if v_op.action <> p_action or v_op.payload_fingerprint <> p_fingerprint
      then raise exception 'IDEMPOTENCY_KEY_REUSED'; end if;
    return query select v_op.id, v_op.status, v_bal, true; return;
  end if;

  if v_bal < v_price then raise exception 'INSUFFICIENT_CREDITS'; end if;
  insert into app.ai_operations (owner_id, action, idempotency_key,
    payload_fingerprint, credits_charged)
    values (p_subject, p_action, p_idem_key, p_fingerprint, v_price)
    returning * into v_op;
  insert into public.credit_entries (id, owner_id, delta, reason, operation_id)
    values ('OP#' || v_op.id, p_subject, -v_price, p_action, v_op.id);
  update public.profiles set credit_balance = credit_balance - v_price
    where id = p_subject returning credit_balance into v_bal;
  return query select v_op.id, 'pending'::text, v_bal, false;
end $$;
revoke all on function public.begin_ai_operation(text, text, text, text) from public;
grant execute on function public.begin_ai_operation(text, text, text, text) to service_role;
```

No `unique_violation` fallback: the per-subject advisory lock serializes **every** inserter of a subject's operations (this function is the only insert path into `app.ai_operations`, and the lifecycle writers — bootstrap, deletion — take the same lock; refund takes subject → wallet → op locks, and finalization uses that same order before taking the conversation-row lock), so a concurrent same-key request waits and then finds the row in the ordinary replay branch. The `unique (owner_id, idempotency_key)` constraint remains as a pure invariant backstop — if it ever fires, that's a protocol bug to surface, not a case to paper over with a weaker replay path.

**Required tests:** (a) two simultaneous requests, same fresh key — exactly one debit commits, the loser gets the replay response, not an error; (b) same owner + key + action but **different chat text / different file version** → `IDEMPOTENCY_KEY_REUSED`, no second charge.

### 2.2 Canonical fingerprint — route-computed, with a real data path

The **route** computes `p_fingerprint` after validating the session and resolving/authorizing the inputs; the client sends only its idempotency key and raw payload. Per action, the fingerprint is a hash over exactly these immutable resolved inputs:

| Action | Fingerprint inputs |
|---|---|
| `chat_message` | `conversation_id` + sha-256 of the message text (+ coords presence flag, not values) |
| `photo_id` | `file_id` + pinned `s3_version_id` (§5) |
| `narration` | `message_id` + voice + language + engine |

The fingerprint is a **consistency tool, not authorization**: authorization is the route's session validation and ownership checks (file owner, conversation owner) *before* `begin_ai_operation` is called. Same key + different action or payload → `IDEMPOTENCY_KEY_REUSED`, never silent reuse.

### 2.3 Operation state machine — execution ownership and arbitration

| Returned state | Route behavior |
|---|---|
| `replay=false` (fresh `pending`) | **This request alone owns provider execution.** It invokes the model, persists, finalizes |
| `replay=true`, `pending` | Return status + operation id. **Never start inference** — the owner (or the sweep) will resolve it |
| `replay=true`, `succeeded` | Return the stored `result_message_id` content |
| `replay=true`, `failed`/`refunded` | Return the terminal outcome; a genuinely new attempt requires a **new idempotency key** |

Terminal transitions arbitrate atomically through conditional writes or a locked status check in the same transaction:
- `finalize`: locks and rechecks the operation status; only a still-pending operation can insert output and transition within that transaction. A terminal state returns `replay=true` with its stored status/result pointer; the future route discards a late provider result when the returned status is not `succeeded`.
- `refund_ai_operation(op_id)`: takes the subject advisory lock, wallet lock, then op-row lock; allowed transitions `pending→refunded`, `failed→refunded` only; **owner and amount are read from the locked op row** (never parameters — this, plus the deterministic `REFUND#<op_id>` id, is what actually prevents cross-user or double refunds; the prose claim is now backed by a mechanism); balance increment executes only when the refund entry is newly inserted, same transaction.
- `sweep_stale_operations()`: refunds `pending` ops older than 30 min via the same conditional transition — so a slow handler and the sweep can race, and exactly one wins.

**Honesty boundary preserved:** none of this makes the *provider* exactly-once — an ambiguous network outcome can still bill us twice at Bedrock. The contract guarantees the user is charged at most once and every state is visible.

**Implemented refund contract:** `public.refund_ai_operation(uuid)` is a service-role-only definer with an empty search path. It returns `(operation_id uuid, status text, balance integer, refunded boolean)`; the boolean indicates that this invocation performed the transition. Existing `succeeded` and consistent `refunded` states return unchanged with `refunded=false` and the current wallet balance. The initial operation-owner lookup is advisory only: after the subject lock (hash seed 42), the wallet and operation are locked and the operation's owner is rechecked. All wallet/lifecycle writers must preserve subject → wallet → operation lock order when taking those locks; never acquire a subject lock while already holding an operation lock.

The original positive charge must match the `OP#<id>` entry's owner, amount, reason and operation reference. A replay of `refunded` must match its deterministic `REFUND#<id>` entry. Corruption raises `REFUND_INTEGRITY_ERROR`, null input raises `INVALID_ARGUMENTS`, and missing/deleted work raises `OPERATION_NOT_FOUND` (SQLSTATE `P0001`). An unexpected existing refund primary key before terminal settlement raises `23505` without mutation; do not swallow it as successful compensation. SQL errors, including wallet overflow, roll back the entry, wallet and status together. This function does not reconcile arbitrary pre-existing ledger corruption.

Compensation remains allowed after a tombstone while draining; no profile is created and missing/deleted work is not resurrected. The helper does not consult current prices, start a provider, expose an HTTP endpoint, schedule a sweep or implement output finalization. The sweep remains future work. Earlier synthetic terminal-race fixtures establish only protocol arbitration; the new committed tests also use the real finalizer to prove atomic durable text output against refunds in both commit and rollback orderings.

**Implemented conversation finalization:** `begin_ai_conversation_operation(subject, action, key, fingerprint, conversation_id)` wraps the original admission under the same subject lock. It accepts `chat_message`/`photo_id`, verifies conversation ownership and binds the operation's new `conversation_id` atomically with its charge. Existing keys cannot change conversation context, and unbound legacy operations cannot be retroactively attached. The wrapper raises `UNSUPPORTED_ACTION` for null or non-chat/photo actions. Context validation also precedes the finalizer's `failed` branch, so unbound legacy operations cannot be failed through this finalizer: their implemented compensation path is `refund_ai_operation`; a future stale sweep is not yet available. The conversation FK deliberately prevents deleting a referenced conversation until its operations are handled; transcript/deletion workflows remain deferred.

`finalize_ai_operation(op_id, new_status, result_msg)` returns `(operation_id, status, result_message_id, replay)`. The owner derives from the operation, not a session claim in the privileged call. The tombstone is checked under the subject advisory lock (seed42), followed by wallet, operation and conversation locks; existence/owner/status are rechecked. `failed` requires SQL NULL output, changes only the pending operation and remains refundable. `succeeded` accepts exactly a JSON object with `conversation_id` (UUID string matching admission) and `content` (nonblank string, at most32000 PostgreSQL characters). No extra fields or typed coordinates are accepted. Structured POI/photo/audio persistence, narration finalization, user-message writes and transcript-creation/management endpoints are not implemented; canonical reserved columns remain null.

For finalizer content, **nonblank** rejects the empty string and strings composed solely of ASCII whitespace: space (U+0020), horizontal tab (HT, U+0009), line feed (LF, U+000A), vertical tab (VT, U+000B), form feed (FF, U+000C), and carriage return (CR, U+000D). The guard is `pg_catalog.btrim(p_result_msg->>'content', E' \t\n\r\f' || pg_catalog.chr(11))=''`; it does not classify other Unicode whitespace as blank. This is validation only: accepted content is persisted unchanged, without trimming or normalization, and the 32000 PostgreSQL-character limit applies to the original content.

Success inserts an assistant message, sets the unique result pointer and terminal state, and monotonically advances `last_message_at` in one transaction. Replays return the original output pointer without replacement or timestamp mutation, but refuse inconsistent owner/conversation/operation/role links with `FINALIZATION_INTEGRITY_ERROR`. A refunded/failed operation cannot acquire late output. Malformed arguments raise `INVALID_ARGUMENTS`, missing work `OPERATION_NOT_FOUND`, wrong/unbound context `OPERATION_CONTEXT_MISMATCH`, missing/foreign conversations `CONVERSATION_NOT_FOUND`, and tombstones `ACCOUNT_DELETING` (SQLSTATE `P0001`). These are database semantics, not hosted API/session verification.

Conversation/message policies currently grant only owner SELECT to `authenticated`; there are no browser mutation grants. Restricted-role real-DB tests verify owner isolation and RPC denial. Independent sessions prove duplicate-finalizer commit/rollback, real finalizer/refund orderings, and tombstone/finalizer lock lifetime; a fresh owner-scoped connection reads the committed output. No provider is invoked by these tests or RPCs.

### 2.4 Operation status surface

`GET /api/operations/{idempotencyKey}` (session-authenticated, owner only): returns `{status, action, resultMessageId?, errorCode?}`. Clients recovering from a dropped stream poll this with backoff (1 s, 2 s, 4 s… capped, up to deadline + 30 s grace); `pending` past that renders "still working — we'll refund if it fails" and stops polling (the sweep settles it). This endpoint is the **only** client recovery path; a final message is never assumed to exist (`05-frontend.md` §5).

### 2.5 Bootstrap helpers

`public.ensure_profile()` / `public.demo_topup()` (granted to `authenticated`, subject = `auth.uid()`): one transaction that **first takes the §2.6 per-subject lock, then checks the tombstone**; balance update conditioned on the deterministic ledger insert actually inserting (`on conflict do nothing` + `if found`). Privileged admin variants (`service_role`) take an explicit, route-validated subject parameter — a SigV4 caller has no `auth.uid()`.

### 2.6 Per-subject serialization (one protocol for money, bootstrap, uploads, deletion)

Wallet-row locking can't serialize bootstrap or deletion — the profile row may not exist yet (or is about to stop existing), and you cannot lock an absent row. The uniform rule: **every transaction that admits work for, bootstraps, creates upload metadata for, or deletes a subject first takes `pg_advisory_xact_lock(hashtextextended(subject, 42))`**, then reads lifecycle state (tombstone, profile) under that lock. Deletion takes the same lock to write the tombstone, so the racy interleaving — request passes its tombstone check, deletion commits, request then creates untracked post-delete state — cannot happen: one of the two strictly precedes the other.

What the lock does *not* cover, handled explicitly in the deletion workflow (`07-security.md` §5): work already in flight when the tombstone lands (drained via operation reconciliation) and already-issued presigned PUTs (they expire ≤ 5 min; cleanup waits out the expiry window, then **re-scans the subject's S3 prefix** before declaring cleanup complete, rather than trusting the manifest snapshot alone).

**Required test:** the interleaving where an ordinary request passes admission just before deletion commits — it must either complete inside the drained pre-delete set or be rejected, never create untracked post-delete state.

## 3. Geo + vector: recognition ranks POIs, not photos

```sql
-- $1 user-photo embedding, $2 lng, $3 lat, $4 radius m
select p.id, p.name, p.story,
       max(1 - (ph.embedding <=> $1)) as score,
       min(st_distance(p.location, st_makepoint($2,$3)::geography)) as meters
from public.pois p
join public.poi_photos ph on ph.poi_id = p.id
  and ph.status = 'ready' and ph.embedding is not null
where p.status = 'published' and p.story_only = false
  and st_dwithin(p.location, st_makepoint($2,$3)::geography, $4)
group by p.id, p.name, p.story
order by score desc
limit 5;
```
(The `ready → embedding not null` invariant is also a table constraint; the filter is belt and braces.) An indexed geographic filter + exact per-POI vector ranking in one statement; radius widening re-executes it. The **ordered** decision rules consume `score(top1)`, `score(top2)` — `04-ai-pipeline.md` §3.2. Runs privileged, after the route validated session + file ownership (§0).

## 4. Access patterns

| Pattern | Path | Identity |
|---|---|---|
| Map POIs / near-me | Data API select on `pois` / nearby route | user token (RLS) |
| My balance, ledger, conversations, messages, files | Data API selects | user token (RLS) |
| Bootstrap (`ensure_profile`, `demo_topup`) | `public.*` RPCs | user token (`auth.uid()`) |
| Begin/finalize/refund/sweep, recognition query, message insert | route code + `service_role` functions | privileged — route validates session, computes fingerprint, passes explicit subject |
| Operation status | `GET /api/operations/{key}` | session-validated owner |
| Admin catalog CRUD | Data API (admin RLS); side-effectful ops via `/api/admin/*` | user token / privileged |

## 5. S3 layout and upload immutability (single bucket, Pulumi-created, versioning ON)

| Prefix | Keys minted by | Read path |
|---|---|---|
| `poi-photos/{poiId}/{photoId}.jpg` | admin ingestion route | presigned GET; Titan at ingest |
| `uploads/{userId}/{fileId}.{ext}` | upload route only | identify route; lifecycle-expire 30 days |
| `audio/{poiId}/{lang}/{voice}/{engine}/{hash}.mp3` | narrate route | presigned GET |

**Byte-substitution defense (server-minted names are not enough — a still-valid presigned PUT can overwrite its own key):**
1. Presigned PUTs are signed with **`If-None-Match: *`** (S3 conditional writes), so a second PUT to the same key fails instead of replacing the object; expiry ≤ 5 min.
2. **Bucket versioning is on**; at validation the route records the landed object's `version_id` + `etag` on the files row, and **inference reads exactly that version** — even a successful overwrite cannot change the bytes already validated.
3. Size/type/pixel verification happens against that pinned version (`07-security.md` §4). Conflict on PUT → client retries via a *new* upload (new key).

**Versioning changes what "delete" means — the lifecycle model must say so honestly:**
- A plain DELETE in a versioned bucket creates a **delete marker**; the stored bytes remain as a noncurrent version. Likewise, current-version lifecycle expiration only makes objects noncurrent.
- Therefore: **erasure = delete the specific versions** (`DeleteObject` with `VersionId`, needing `s3:DeleteObjectVersion` — verified against the deployment role in the W1 upload spike, not assumed), and cleanup manifests record `(key, version_id)` pairs, not bare keys.
- Bucket lifecycle rules (Pulumi-owned): current-version expiration at 30 days on `uploads/`, **noncurrent-version expiration** (7 days after becoming noncurrent) bucket-wide, and expired-delete-marker cleanup.
- Truthful retention statement: user photo bytes are gone when *all versions* are removed — ~30 + 7 days via lifecycle for the undeleted, promptly via version-aware deletion on account deletion — and database exports/backups still follow their own retention (`08-cost-ops.md` §5).

## 6. Seed data

`scripts/seed.ts` + a migration for the `cities` row. Tashkent set (TV Tower, Khast-Imam, Chorsu dome, Amir Timur Square, Hotel Uzbekistan, Kosmonavtlar mosaics, Navoi Theater, Minor Mosque), 3–5 reference photos each, `license` per photo, `sources` per story. The **demo seed set ships with an explicit grant** ("seed content may be used to run and evaluate this software; all other CityLore content rights reserved") so running the repo is actually permitted — a blanket all-rights-reserved notice would contradict shipping it.

## 7. Migration discipline

A website rollback does **not** roll back the database. Expand/contract only: additive migration → deploy code reading both → contract later. Destructive migrations need a manual decision + fresh export (`08-cost-ops.md` §5).