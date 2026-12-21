# CityLore AI

A personal AI guide to the city around you, in development: discover places and
explore their stories. The current application provides the shell, sign-in and
authenticated catalog/profile flows; live map tiles and AI storytelling are not
complete. The runnable Amplify tour-guide path is the immediate delivery priority.

## Status

The backend foundation includes the published POI catalog, nearby search,
input validation, transactional profile bootstrap with an idempotent signup grant,
and server-only credit admission, idempotent operation replay, transactional refunds,
conversation-bound admission and atomic text-result finalization.
A runnable Next.js + Tailwind application includes landing, Map, Chat, Profile
and email-OTP sign-in screens. When a backend is configured, same-origin server
routes validate managed sessions, bootstrap the signed-in user's profile and read
their ledger and the published catalog through a user JWT. Without configuration,
the application stays an explicitly disconnected preview; it never substitutes
fake users, balances or places. The [interactive map slice](docs/13-interactive-map.md)
adds public read-only published city/POI browsing, interactive pan/zoom and selectable markers,
curated place details and chat deep links. Basemap tiles remain disabled pending
provider approval; browser/WebGL and hosted integration acceptance remain open.
The [grounded chat slice](docs/14-grounded-chat.md) adds POI-bound conversations,
durable streaming-result recovery, atomic credits and provider-budget admission.
Hosted inference stays disabled pending explicit model/integration/spend approval;
local provider fixtures are not live AI evidence.
Published map browsing is available without signing in. Chat is the sign-in boundary; a sourced static sample and a validated local return path preserve selected-place intent. Personal APIs remain authenticated. See [public discovery and starter-credit terms](docs/17-public-discovery.md).

The shell uses Tailwind utilities for layout, typography, responsive behavior and
interaction states. `globals.css` contains theme tokens, the shared `compact`
variant (up to and including 700px), and small base/accessibility rules—not a
second component stylesheet. The selected Quiet style uses original SVG branding,
system sans fonts and softly colored house illustrations. The public homepage
uses an original decorative walking-guide loop, not a recording of working camera
recognition or a generated tour. Its same-origin, silent 12-second MP4 is 495,322
bytes rather than the equivalent 5,409,759-byte GIF. A fixed 2:1 poster prevents
layout shift and remains visible until the video can play. Reduced-motion visitors
start with the static image and no video request until they choose Play animation;
all visitors can pause/resume with a keyboard-accessible control. Changing the OS
preference to reduced motion stops playback and restores the poster.

## Authentication and backend configuration

Configure these server-side environment variables outside Git:

- `AMPLIFY_BACKEND_URL`: the actual backend endpoint.
- `AMPLIFY_BACKEND_PUBLISHABLE_KEY`: its publishable key, never AWS credentials.
- `CITYLORE_APP_ORIGIN`: the exact application origin, including a development port
  where applicable. This is the allowlisted Origin for mutation requests.

The managed backend must enable its `emailOtp` plugin and have the committed SQL
migrations applied. Backend setup and deployment are separate operations; this
application does not create resources or enable plugins automatically. HTTPS is
required except for an explicitly configured loopback backend used in local tests.
The local backend's publishable key is `hpk_v1.local`.

The browser talks only to same-origin `/api/*` routes. It does not receive JWTs or
session tokens in JSON, and stores no authentication state in localStorage or
sessionStorage. On successful OTP verification the server copies the managed
backend's native session cookie, with `HttpOnly`, `Path=/`, `SameSite=Lax` and
`Secure` on HTTPS. Stale clearing variants are ignored and old native names are
expired before the new cookie is written. The configured backend's own origin is
sent upstream only after our application has checked the incoming Origin.

For each authenticated read, `createServerAuth` checks managed auth, the returned
user and backend-issued JWT subject must agree, and the backend SDK sends that
user JWT to the Data API. No service-role client is used. Profile/ledger ownership
and published catalog status are checked again before serialization.

Background GETs never set or clear session cookies: a delayed read must not erase
a newer sign-in or restore a previous account. The JWT is obtained from managed
auth on each request, while the browser cookie keeps the bounded lifetime issued
at sign-in rather than a sliding client expiry. Logout clears native cookie names
even when upstream revocation cannot be confirmed, and the UI reports that case.
Private React state is cleared on logout, 401 and account refresh; request epochs
discard obsolete responses. All private responses use `private, no-store`.

Production HTML has a fresh nonce-based CSP; pages therefore render dynamically
rather than using static/ISR HTML. The public landing remains server-rendered and
does not request account/backend data. Security headers also cover JSON/assets;
backend access, CSP and cookie behavior still need verification on the hosted URL.

## Development

Requirements:
- Node.js 24.24.0+ (24.x) or 26.15.1+ (26.x). CI pins 26.15.1.
- A disposable PostgreSQL 17 database with PostGIS and pgvector available.

Install the locked development dependencies:

```sh
npm ci --ignore-scripts --include=optional
```

Run the application locally:

```sh
npm run dev
```

Or exercise the production build:

```sh
npm run build
npm start
```

The build uses platform-specific native compiler/CSS dependencies from the lockfile;
do not omit optional dependencies. No remote fonts or external API configuration
are required for this shell.

Next.js is pinned to 16.5.3 and React typings to 19.3.4. TypeScript stays at
6.0.3: the 7.1.2 CLI typecheck passed, but its changed compiler API broke the
existing UI test loaders. A compiler-API migration is a separate change, not part
of this security update. The supported Node floors above apply to developer and
build environments; the managed hosting runtime's actual patch level must be
verified separately before deployment.

Run validation that does not need a database:

```sh
npm run typecheck
npm run test:unit
```

For database tests, set `TEST_DATABASE_URL` in your local environment. The database
name must end in `_test`. Use a dedicated disposable instance: the suite creates
extensions and synthetic roles, applies migrations, and cleans up test objects.
Its database user needs permission for those operations. Never use production.

```sh
npm test
```

The suite covers published-only access, denied catalog writes, geographic filtering,
query bounds, profile/ledger isolation, signup idempotency, transaction races, and
committed migration behavior. Admission tests cover same-key races, changed-payload
rejection, competing spends, atomic rollback, and both deletion-lock orderings.
Refund tests cover original-charge compensation, duplicate refunds, terminal guards,
permission denial, corruption and late-write rollback. Committed independent-session
checks force refund/refund, refund/admission and deletion interleavings. Synthetic
terminal writers test arbitration only; they do not establish a working finalizer.
Database tests use explicit managed-auth and restricted service-role fixtures;
they do not validate hosted JWT/session handling or replace Data API integration tests.

Generated test reports go to `artifacts/test-results/` and are excluded from Git.
Connection strings and local environment files must not be committed.

With a disposable production preview already running, run HTTP route smoke tests:

```sh
APP_BASE_URL=http://localhost:3000 npm run test:web
```

These target an unconfigured preview and assert rendered routes and honest
connection states. They do not establish hosted authentication or real map/provider
integration.

After a production build, exercise the complete HTTP authentication lifecycle:

```sh
AUTH_TEST_APP_PORT=3010 npm run test:auth
```

This starts a temporary production Next.js process on the explicitly selected
loopback port and uses a controlled local auth/Data API fixture. It exercises OTP
delivery/verification, cookie security, user-scoped reads, Origin rejection,
nonce propagation and logout. The fixture is not a managed backend: it does not
prove hosted OTP delivery, JWT verification or deployed RLS. Real PostgreSQL
authorization/transaction tests and this HTTP suite cover different boundaries.

## Deployment

Install the committed lockfile with `npm ci --ignore-scripts --include=optional`
and run `npm run build:amplify`. The build uses the locally installed
`@aws-amplifygen3/adapter-nextjs` binary, with its dependency tree pinned by
`package-lock.json`; it does not resolve an adapter through `npx`. The adapter
runs the normal `next build` and writes `.amplify/deployment-manifest.json` plus
the static, application-compute and middleware-compute artifacts.

`amplify.jsonc` configures Amplify Gen 3 with email OTP as the only enabled
sign-in method; password sign-up/sign-in is explicitly disabled. The auth schema
supports the email-OTP plugin independently of password authentication. Hosted
verification must confirm OTP works and direct password endpoints are refused.
The file intentionally uses the strict JSON subset of JSONC, so the configuration
test can parse it without a separate JSONC dependency.

The one-day backup retention is a preview default, not an approved production
recovery policy. Before real wallets enter production, explicitly review the
plan's supported retention, set an `env.production.backend.database` override,
and verify a recovery procedure. Do not deploy production with the preview
retention merely because the production override is currently empty.

Continuous deployment uses [GitHub Actions with AWS OIDC](docs/11-preview-ci.md),
not an Amplify GitHub App connection. Validation jobs receive no AWS role; a
separate, disabled-by-default job uploads reviewed `main` to preview using a
short-lived, preview-scoped role. Production deployments and fork deployment
jobs are not enabled. The empty `env` objects do not configure CI triggers.
Provision the managed backend separately before enabling the workflow.

AWS CLI is a provisioning/operations client, not an application runtime service.
It can run in an authorized workstation, CloudShell or CI job; no continuously
running VM is required. GitHub Actions uploads this repository's source, and
Amplify builds that upload without GitHub account access. Configure
`CITYLORE_APP_ORIGIN` from the actual preview URL
reported by AWS, never from arbitrary request headers or a guessed URL. Before
public exposure, verify hosted auth/Data API/RLS, cookie attributes and OTP abuse
controls; a synthetic peer or frontend access gate does not prove those controls.

## Server-only admission

`public.begin_ai_operation(subject, action, idempotency_key, fingerprint)` is
executable only by `service_role`, not browser roles. It returns the operation ID,
stored status, current balance, and a replay flag. Fresh admissions atomically
create the pending operation, deterministic ledger debit, and wallet update.
Matching replays never charge again; changed actions or fingerprints are rejected.

The future calling route must authenticate the session, authorize all referenced
inputs, and compute the fingerprint from resolved immutable inputs before calling.
This legacy database helper does not establish caller identity or bound provider
spend by itself. The [chat route](docs/14-grounded-chat.md) uses the newer atomic
`admit_chat_turn` wrapper, which includes provider-budget reservation, attempted-
operation limiting and the runtime kill switch. Do not call this bare helper
as a substitute for the complete chat admission path.

## Server-only refunds

`public.refund_ai_operation(operation_id uuid)` is executable only by `service_role`.
It returns `{operation_id, status, balance, refunded}`; `refunded` means **this call**
performed compensation, not merely that the stored status is `refunded`. The balance
is the current locked wallet balance. No HTTP refund endpoint is exposed.

Only `pending` and `failed` operations transition to `refunded`. The function reads
the original owner and charge from the operation, verifies its deterministic debit,
inserts `REFUND#<operation_id>`, restores that charge and updates status in one
transaction. Current action prices and the caller's JWT subject cannot redirect or
reprice compensation. Successful operations and valid repeated refunds are no-ops.

Lock order is subject advisory lock (seed 42), wallet row, then operation row. The
initial unlocked owner lookup is rechecked after locking. Refunds remain allowed
while an account drains; they do not bootstrap missing profiles or admit new work.
Future terminal writers must preserve this lock order whenever they also acquire
subject/wallet locks and must condition success on the operation still being pending.

Null IDs raise `INVALID_ARGUMENTS`; absent operations, including deletion during
lock acquisition, raise `OPERATION_NOT_FOUND`. Invalid recorded charges, missing or
mismatched original debits, and invalid terminal refund entries raise
`REFUND_INTEGRITY_ERROR` (all SQLSTATE `P0001`). An unexpected existing deterministic
refund on a non-refunded operation fails with `23505`; it is an integrity fault,
not a retry to suppress. Failed writes roll back all compensation effects.

This helper does not schedule stale-operation recovery, finalize output, refund
provider-side spend, or implement the account-deletion workflow. Hosted service-role
RPC/Data API behavior still requires separate integration verification.

## Conversation-bound result persistence

`public.begin_ai_conversation_operation(subject, action, key, fingerprint, conversation_id)`
is the service-only admission entry point for `chat_message` and `photo_id` results.
It validates the conversation owner and atomically binds a fresh operation to that
conversation alongside the existing debit. A replay into a different conversation
raises `OPERATION_CONTEXT_MISMATCH`, even if it has the same owner. Legacy unbound
operations are not retroactively attached. The old admission RPC remains available
for other future workflows; it does not create a finalizable conversation binding.
An unbound legacy operation cannot even transition to `failed` through this
finalizer, because context validation precedes the failure branch. Its implemented
compensation path is `refund_ai_operation`. The chat route additionally expires
its own pending operations during owner recovery/admission; a background sweep
for abandoned or legacy operations remains future work.

`public.finalize_ai_operation(operation_id, new_status, result_msg)` is service-only
and returns `{operation_id, status, result_message_id, replay}`. `new_status` is
`succeeded` or `failed`; failure requires a SQL NULL result. Success accepts exactly
`{conversation_id: <UUID string>, content: <nonblank string up to 32000 characters>}`.
For content, nonblank means neither empty nor composed solely of ASCII whitespace:
space, horizontal tab (HT), line feed (LF), vertical tab (VT), form feed (FF), and
carriage return (CR). Other Unicode whitespace is not rejected by this blankness
check. Accepted content is persisted unchanged, without trimming or normalization.
This slice persists text only: structured POI/photo/audio output and narration
finalization are deferred; their canonical message columns remain reserved/null.

The finalizer takes the subject advisory lock, wallet, operation, then conversation
row. On a pending success it inserts the assistant message, advances the conversation
timestamp without moving it backward and stores the operation's unique result pointer
and success state in the same transaction. Failure writes no output and leaves the
charge eligible for refund. Existing terminal states are returned with `replay=true`;
valid replays never replace content or timestamps. A success replay validates that its
stored message still has the correct owner, operation, conversation and assistant role.
Always inspect the returned status: a late success request can return `refunded`.

The tombstone is checked under the subject lock, including on replay. Deletion winning
prevents late output; success winning commits a visible result before deletion acquires
the lock. Refund winning leaves no durable result; success winning prevents compensation.
These outcomes are tested using the real finalizer on independent PostgreSQL sessions,
with both commit and rollback interleavings.

Conversations/messages have owner-only reads and no browser mutation grants. Creation
and transcript-management HTTP/RPC workflows, user-message persistence, UI integration,
provider execution/budget reservation, stale sweeping and account deletion remain future
work. Tests provision conversations as explicit synthetic fixtures, not a shipped
conversation-creation endpoint. The future privileged route must validate sessions,
authorize inputs, compute immutable fingerprints and reserve provider spend first.

Invalid finalizer input raises `INVALID_ARGUMENTS`; missing work raises
`OPERATION_NOT_FOUND`; wrong/unbound conversation context raises
`OPERATION_CONTEXT_MISMATCH`; inconsistent persisted result links raise
`FINALIZATION_INTEGRITY_ERROR`; missing/foreign conversations raise
`CONVERSATION_NOT_FOUND`; tombstoned subjects raise `ACCOUNT_DELETING` (SQLSTATE `P0001`).
The conversation-admission wrapper additionally raises `UNSUPPORTED_ACTION` for
null or non-chat/photo actions; it inherits the original admission validation and
credit errors. Errors roll back the statement's writes. Hosted service-role/Data
API behavior is not established by these local PostgreSQL tests.

## Grounded chat

See [the implemented chat contract](docs/14-grounded-chat.md) for API shapes,
stream/recovery behavior, bounded history, spend controls and separate activation
gates. The feature is tested locally with real PostgreSQL and synthetic providers;
no real Bedrock invocation or hosted end-to-end verification is claimed.

## Later roadmap: moderated community stories

After the working map/text-chat flow, CityLore may grow into a moderated platform
for residents' personal stories, local facts and practical insights, with explicit
attribution, correction and publication/AI-use permissions. Optional author
encounters require separate mutual consent and safety gates; credits never buy
approval or private contact details. Approved reading stays outside AI charging.

This is future work, not part of the current demo or implemented scope. Worldwide
coverage, additional languages, long-term scale and a sustainable operating model
remain goals to validate. The detailed [community stories plan](docs/12-community-stories-plan.md),
[vision and sustainability plan](docs/12-community-stories-plan.md#vision-leadership-and-sustainability)
and [roadmap](docs/09-roadmap.md) preserve that direction without displacing the
runnable Amplify tour-guide work.

## Design

See [the design documentation](docs/README.md) for product scope and architecture,
and the [architecture diagram](docs/architecture.html) for the system overview.

## License

[AGPL-3.0](LICENSE). Test fixtures are synthetic; real catalog content and user data
are not included.
