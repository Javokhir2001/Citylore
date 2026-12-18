# CityLore AI

CityLore helps visitors experience a city's spirit through residents' stories,
local knowledge and AI-assisted exploration beyond the usual tourist landmarks.

## Planned direction: an open contribution platform

CityLore is intended to grow beyond an admin-authored catalog. Any eligible
signed-in person should be able to submit a story about a place that matters to
them, with author attribution and moderation before publication. Stories can carry
practical insights, local customs and facts that help explain everyday life, not
only personal memories. Personal recollections, oral accounts and sourced factual
claims will retain their context, attribution and correction paths.
Travelers and residents could discover those places and stories; authors could
also explicitly opt into the possibility of meeting visitors. Publishing a story
will not imply consent to contact or expose private details, and any encounter
will require mutual agreement and appropriate safety controls.

The existing usage-credit model stays: AI inference and infrastructure maintenance
have real costs. Approved browsing/reading should not consume AI credits; credits
will not buy moderation approval or access to an author's private contact details.
These are application usage credits, not a cryptocurrency. Content licensing,
contributor permissions and any AI use of stories need explicit decisions; open
source code does not automatically license every submitted story or photograph.

**This direction is planned, not implemented.** The current content workflow is
admin-curated. Community submissions, moderation tools and optional encounters
will be separate reviewed work after the basic map/chat path. See the
[community stories plan](docs/12-community-stories-plan.md) and
[roadmap](docs/09-roadmap.md) for delivery order, safety gates and open decisions.

The intended audience is worldwide: independent travelers seeking more than major
attractions, curious residents and local contributors. Tashkent is the first pilot,
not a permanent geographic restriction. The long-term ambition is to serve millions
of people with active local contributor communities; this is a vision, not a claim
of current users, tested capacity or a fellowship-year delivery guarantee. Planned
language goals are Uzbek, English, Spanish, French and German, subject to actual
translation, content availability and quality evaluation; these are not shipped
language capabilities.

The project should sustain useful public resources rather than depend indefinitely
on grants or unpaid work. Metered AI credits are intended to support inference,
infrastructure, moderation and maintenance. Optional hosted services or institutional
support are possibilities to validate, not existing revenue or partnerships. The
code remains open source; contribution rights and content licensing remain explicit
and separate. Pricing, willingness to pay and full operating costs must be tested
before claiming the project is self-sustaining. See the
[sustainability and leadership plan](docs/12-community-stories-plan.md#vision-leadership-and-sustainability).

## Status

The backend foundation includes the published POI catalog, nearby search,
input validation, transactional profile bootstrap with an idempotent signup grant,
and server-only credit admission with idempotent operation replay.
A runnable Next.js + Tailwind application includes landing, Map, Chat, Profile
and email-OTP sign-in screens. When a backend is configured, same-origin server
routes validate managed sessions, bootstrap the signed-in user's profile and read
their ledger and the published catalog through a user JWT. Without configuration,
the application stays an explicitly disconnected preview; it never substitutes
fake users, balances or places. Live map tiles, AI storytelling, deployment and
verification against a hosted Amplify backend remain in development.
Catalog reads require authentication; anonymous browsing remains out of scope.

The shell uses Tailwind utilities for layout, typography, responsive behavior and
interaction states. `globals.css` contains theme tokens, the shared `compact`
variant (up to and including 700px), and small base/accessibility rules—not a
second component stylesheet. The selected Quiet style uses original SVG branding,
system sans fonts and softly colored house illustrations.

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
- Node.js 22.18 or later.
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
This database helper does not establish caller identity by itself. Provider
execution, result persistence, refunds, stale-operation recovery, and the public
operation-status endpoint are not implemented by this slice. Provider-budget
reservation (`app.reserve_provider_units`, [cost controls §3](docs/08-cost-ops.md#3-cost-controls-priority-order))
is also not implemented: the future route must reserve units before provider calls;
credit admission alone does not bound provider spend.

## Design

See [the design documentation](docs/README.md) for product scope and architecture,
and the [architecture diagram](docs/architecture.html) for the system overview.

## License

[AGPL-3.0](LICENSE). Test fixtures are synthetic; real catalog content and user data
are not included.
