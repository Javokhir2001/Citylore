# CityLore AI — Data Model (LLD)

Store: **Amplify Gen 3 managed PostgreSQL 17** with **PostGIS** (geo) and **pgvector** (embeddings). Schema lives in `migrations/*.sql`, applied per deployment (expand/contract discipline — see §7). Client CRUD goes through the Data API (PostgREST) under **row-level security**; anything involving credits, AI, or S3 goes through route handlers.

> **Status: proposed design, not executed SQL.** Every statement here is a contract to implement and test, not a verified behavior. Negative tests listed in `05-frontend.md` §8 are part of the definition of done.

## 0. Identity and privilege contract (read first)

- **Auth subjects are `text`, not `uuid`.** Gen 3's `auth.uid()` and Better Auth user IDs are text; comparing a `uuid` column to `auth.uid()` fails (`operator does not exist: uuid = text`). All owner columns are `text`. Application entities (POIs, conversations, messages, operations) keep `uuid` PKs.
- **Two database identities exist, with different guarantees:**
  - **User-scoped** (user token via Data API/RPC): `auth.uid()` is the subject; RLS and grants are the enforcement.
  - **Privileged** (`service_role` via SigV4 from route handlers): **bypasses RLS entirely.** Any route using it must itself validate session subject, resource ownership, and allowed mutation. "RLS protects us" is never a valid claim on this path.
- Functions below are `security definer` — a privilege-escalation mechanism, safe only with: fixed `search_path`, schema-qualified names, explicit `revoke all` + narrow `grant execute`, and validated inputs. All four are required, per function.

## 1. Schema

```sql
-- 0001_extensions.sql
create extension if not exists postgis;
create extension if not exists vector;

-- housekeeping: updated_at maintenance
create function app.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;
-- (attach as BEFORE UPDATE trigger on tables that carry updated_at)
```

### profiles
```sql
create table profiles (
  id             text primary key,             -- = auth.uid() (Better Auth subject)
  email          text not null,
  display_name   text,
  language       text not null default 'en' check (language in ('en','ru','uz')),
  role           text not null default 'user' check (role in ('user','admin')),
  credit_balance int  not null default 0 check (credit_balance >= 0),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
```
Grants/RLS: owner `select`; owner `update` of `display_name`, `language` only (column-level grant); `role` and `credit_balance` have no client write path — they change only inside the §2 functions or privileged routes. Admin promotion = migration or manual privileged update; **no API mutates it**. Note: deleting a Better Auth user does **not** cascade here automatically — account deletion is an explicit workflow (`07-security.md` §5).

### cities
```sql
create table cities (
  id text primary key, name text not null,
  center geography(point) not null,
  default_zoom int not null default 13,
  status text not null default 'active'
);
```
RLS: `authenticated` select where `status='active'`; admin write. (If public map browsing lands, an `anon` select policy is a deliberate addition, not a default.)

### pois / poi_photos
```sql
create table pois (
  id uuid primary key default gen_random_uuid(),
  city_id text not null references cities(id),
  name text not null, name_local text,
  category text not null check (category in
    ('landmark','mosaic','bazaar','museum','metro','street','other')),
  location geography(point) not null,
  hook text not null,
  story text not null,                      -- curated lore (markdown) — grounding source
  story_draft text,                         -- editing happens here; publish copies to story
  facts jsonb not null default '[]',
  sources jsonb not null default '[]',      -- provenance: [{claim?, url/title}]
  hero_photo_key text,
  status text not null default 'draft' check (status in ('draft','published')),
  version int not null default 1,           -- optimistic concurrency for admin edits
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index pois_location_gix on pois using gist (location);

create table poi_photos (
  id uuid primary key default gen_random_uuid(),
  poi_id uuid not null references pois(id) on delete cascade,
  s3_key text not null unique,              -- server-generated, never client-supplied
  license text not null default 'own',      -- provenance for judges & law
  embedding vector(1024),
  embedding_model text,
  status text not null default 'pending' check
    (status in ('pending','ready','failed','deleting')),
  created_at timestamptz not null default now()
);
create index poi_photos_poi_idx on poi_photos (poi_id);
-- Exact scan over the geo-filtered set; add an ANN index only when measured
-- latency/recall on the real catalog demands it, not at a preset row count.
```
RLS: `authenticated` select `pois` where `status='published'` (and only non-draft columns via view or column grants — `story_draft` is admin-only); admins CRUD both tables; `poi_photos` not readable by travelers (embeddings are internal).

### conversations / messages
```sql
create table conversations (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null references profiles(id) on delete cascade,
  title text, last_message_at timestamptz,
  unique (id, owner_id)                      -- enables composite FK below
);
create table messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  owner_id text not null,
  role text not null check (role in ('user','assistant')),
  content text not null,
  poi_id uuid references pois(id) on delete set null,
  poi_name_snapshot text,
  photo_s3_key text, audio_s3_key text,
  operation_id uuid,                         -- links to ai_operations
  created_at timestamptz not null default now(),
  foreign key (conversation_id, owner_id)
    references conversations (id, owner_id) on delete cascade
);
create index messages_conv_idx on messages (conversation_id, created_at);
```
The composite FK makes "message owner = conversation owner" a database invariant, not a handler convention. Coordinates are **not** stored on messages — they are transient request inputs (`07-security.md` §5).

### credit_entries (append-only ledger) & ai_operations (durable operation record)
```sql
create table ai_operations (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null references profiles(id) on delete cascade,
  action text not null,                      -- 'chat_message' | 'photo_id' | 'narration'
  idempotency_key text not null,             -- client-generated per logical request
  payload_fingerprint text,                  -- hash of inputs; detects key reuse w/ new payload
  credits_charged int not null,
  status text not null default 'pending' check
    (status in ('pending','succeeded','failed','refunded')),
  result_message_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, idempotency_key)
);

create table credit_entries (
  id text primary key,            -- DETERMINISTIC ids make money idempotent:
                                  --  'SIGNUP#<uid>' | 'DEMO#<uid>#<date>'
                                  --  'OP#<operation_id>' (debit)
                                  --  'REFUND#<operation_id>' (at most one refund per op)
  owner_id text not null references profiles(id) on delete cascade,
  delta int not null,
  reason text not null check (reason in
    ('signup_grant','chat_message','photo_id','narration',
     'demo_topup','refund','purchase')),
  operation_id uuid references ai_operations(id),
  created_at timestamptz not null default now(),
  check ((reason in ('signup_grant','demo_topup','refund','purchase')) = (delta > 0))
);
create index credit_entries_owner_idx on credit_entries (owner_id, created_at desc);
```
RLS: owner `select` on both; **no insert/update/delete grant to `authenticated` on either** — writes happen only inside §2 functions.

### action_prices (server-owned price list — no caller ever supplies a price)
```sql
create table action_prices (
  action text primary key, credits int not null check (credits > 0)
);
insert into action_prices values ('chat_message',1), ('photo_id',2), ('narration',1);
```

### files (user uploads)
```sql
create table files (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null references profiles(id) on delete cascade,
  s3_key text not null unique,     -- SERVER-GENERATED: uploads/<uid>/<fileId>.<ext>
  purpose text not null default 'identify',
  status text not null default 'pending' check
    (status in ('pending','uploaded','processed','failed')),
  size_bytes int, content_type text,
  created_at timestamptz not null default now()
);
```
Rows are inserted **only by the upload route** (privileged) with a key it generated and bound to the verified session user; `authenticated` gets `select` of own rows only. **A files row is bookkeeping, not S3 authorization**: every later resolve of a `fileId` (identify, signing a GET) re-checks owner + purpose + status, and the route verifies the actual S3 object (size, content signature, decodable image within pixel bounds) before any inference (`07-security.md` §4).

## 2. Money: the durable-operation contract

The P0 lesson baked in here: *the debit transaction is atomic, but the business operation spans Postgres and an external model call.* So every AI request is a **durable operation** with idempotency, and all money movements hang off it with deterministic ledger ids.

```sql
create function app.begin_ai_operation(
  p_action text, p_idempotency_key text, p_fingerprint text
) returns table (operation_id uuid, status text, balance int, replay boolean)
language plpgsql security definer set search_path = app, public, pg_temp as $$
declare v_uid text := auth.uid(); v_price int; v_op ai_operations;
begin
  if v_uid is null then raise exception 'NOT_AUTHENTICATED'; end if;
  select credits into strict v_price from action_prices where action = p_action;
  -- replay? return the existing operation instead of charging again
  select * into v_op from ai_operations
    where owner_id = v_uid and idempotency_key = p_idempotency_key;
  if found then
    if v_op.payload_fingerprint is distinct from p_fingerprint
      then raise exception 'IDEMPOTENCY_KEY_REUSED'; end if;
    return query select v_op.id, v_op.status,
      (select credit_balance from profiles where id = v_uid), true;
    return;
  end if;
  perform 1 from profiles where id = v_uid for update;          -- row lock
  insert into ai_operations (owner_id, action, idempotency_key,
    payload_fingerprint, credits_charged)
    values (v_uid, p_action, p_idempotency_key, p_fingerprint, v_price)
    returning * into v_op;
  insert into credit_entries (id, owner_id, delta, reason, operation_id)
    values ('OP#' || v_op.id, v_uid, -v_price, p_action, v_op.id);
  update profiles set credit_balance = credit_balance - v_price
    where id = v_uid and credit_balance >= v_price;
  if not found then raise exception 'INSUFFICIENT_CREDITS'; end if;
  return query select v_op.id, v_op.status,
    (select credit_balance from profiles where id = v_uid), false;
end $$;
revoke all on function app.begin_ai_operation from public;
grant execute on function app.begin_ai_operation to authenticated;
```

Companions (same hardening; **not granted to `authenticated`** — called only by privileged route code after its own validation):
- `app.finalize_ai_operation(op_id, new_status, result_message_id)` — pending→succeeded/failed only.
- `app.refund_ai_operation(op_id)` — inserts `REFUND#<op_id>` (+amount = the op's own `credits_charged`, never caller-supplied), flips status to `refunded`; the deterministic id makes a double-refund a primary-key violation, and the op linkage makes refunding someone else's debit impossible.
- `app.ensure_profile()` / `app.demo_topup()` — grant + balance update in **one transaction, balance conditioned on the ledger insert actually inserting** (`INSERT … ON CONFLICT DO NOTHING` + `IF FOUND`), so retries can't double-credit. Demo top-up id `DEMO#<uid>#<date>` = once per day by construction.
- `app.recompute_balance(uid)` — admin-only reconciliation: fold ledger → rewrite cache.

**Failure matrix this contract covers** (and what it honestly doesn't):

| Failure | Outcome |
|---|---|
| Process dies after debit, before inference | Op stays `pending`; a sweep (admin command in MVP) refunds stale pendings |
| Inference ok, persistence fails | Op `pending` with no result → same reconciliation; client re-poll sees state |
| Client retries a lost response | Same idempotency key → replay path returns the existing op; **no second debit, no second model call** started by the gate |
| Two handlers try to refund | `REFUND#<op_id>` PK collision — at most once |
| Ambiguous provider outcome (network) | **Not** exactly-once at the provider: Bedrock may have billed us. The contract guarantees the *user* is charged at most once and state is visible; provider-side double cost is accepted, monitored risk |

## 3. Geo + vector: recognition ranks POIs, not photos

Candidate query aggregates **best score per POI first** so multiple reference photos of one landmark can't crowd out the true second-best POI (which would fake a good margin):

```sql
-- $1 user-photo embedding, $2 lng, $3 lat, $4 radius m
select p.id, p.name, p.story,
       max(1 - (ph.embedding <=> $1)) as score,
       min(st_distance(p.location, st_makepoint($2,$3)::geography)) as meters
from pois p
join poi_photos ph on ph.poi_id = p.id and ph.status = 'ready'
where p.status = 'published'
  and st_dwithin(p.location, st_makepoint($2,$3)::geography, $4)
group by p.id, p.name, p.story
order by score desc
limit 5;
```

Mechanically: an indexed geographic filter followed by exact vector ranking, in one SQL statement; radius widening (500 m → 5 km) is a second execution of the same statement. The decision ladder — including the distinct-POI margin, single-candidate and no-GPS branches — is defined in `04-ai-pipeline.md` §3.2 and consumes `score(top1)`, `score(top2)` from this result.

Run as: privileged (embeddings aren't user-readable), **after** the route validated session + file ownership — see §0.

## 4. Access patterns

| Pattern | Path | Identity |
|---|---|---|
| Map POIs / near-me | Data API select on `pois` / nearby route | user token (RLS) |
| My balance, ledger, conversations, messages, files | Data API selects | user token (RLS) |
| Begin AI operation | `begin_ai_operation` RPC | user token (`auth.uid()`) |
| Finalize/refund, recognition query, message insert | route code + §2 functions | privileged — route validates ownership itself |
| Admin catalog CRUD | Data API + admin policies; side-effectful ops via `/api/admin/*` | user token (admin RLS) / privileged for S3+embedding steps |

## 5. S3 layout (single bucket, Pulumi-created, attached via `integration connect s3`)

| Prefix | Keys minted by | Read path |
|---|---|---|
| `poi-photos/{poiId}/{photoId}.jpg` | admin ingestion route | presigned GET for display; Titan at ingest |
| `uploads/{userId}/{fileId}.{ext}` | upload route (never the client) | `/api/identify` after §1 files checks; lifecycle-expire 30 days |
| `audio/{poiId}/{lang}/{voice}/{engine}/{contentHash}.mp3` | narrate route | presigned GET; cache identity includes voice+engine+text hash (`04` §6) |

Bucket private; all access presigned through route handlers; uploads use short-expiry presigned PUTs to non-overwritable keys, with server-side verification of the landed object before use (`07-security.md` §4). Lifecycle rules live in the Pulumi stack beside the bucket.

## 6. Seed data

`scripts/seed.ts` + a migration for the `cities` row. Tashkent set: TV Tower, Khast-Imam, Chorsu Bazaar dome, Amir Timur Square, Hotel Uzbekistan, Kosmonavtlar metro mosaics, Navoi Theater, Minor Mosque — 3–5 reference photos each, **license recorded per photo** (`poi_photos.license`), story sources recorded in `pois.sources`.

## 7. Migration discipline

A website rollback does **not** roll back the database (AWS states this explicitly). Therefore: expand/contract only — additive migration → deploy code reading both → contract migration later; destructive migrations require a manual decision + a fresh export (`08-cost-ops.md` §5). Old code must stay compatible with the expanded schema during each deploy window.
