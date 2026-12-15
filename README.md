# CityLore AI

A personal AI tour guide: discover nearby landmarks and explore their stories.

## Status

The backend foundation includes the published POI catalog, nearby search,
input validation, transactional profile bootstrap with an idempotent signup grant,
and server-only credit admission with idempotent operation replay.
A runnable Next.js + Tailwind application shell includes landing, Map, Chat, Profile
and sign-in entry screens. These are explicitly unconnected preview states: no
sessions, map tiles, user data, balances or provider calls are simulated. Hosted
authentication/data integration, AI storytelling, and deployment remain in development.
Catalog reads require authentication; anonymous browsing remains out of scope.

The shell uses Tailwind utilities for layout, typography, responsive behavior and
interaction states. `globals.css` contains theme tokens, the shared `compact`
variant (up to and including 700px), and small base/accessibility rules—not a
second component stylesheet.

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

These assert rendered shell routes and honest connection states, not browser
hydration, managed authentication, real map data or provider integration.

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
