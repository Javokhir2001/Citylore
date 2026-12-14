# CityLore AI

A personal AI tour guide: discover nearby landmarks and explore their stories.

## Status

The backend foundation includes the published POI catalog, nearby search,
input validation, and transactional profile bootstrap with an idempotent signup grant.
The frontend, hosted authentication integration, AI storytelling, and deployment are in development.
Catalog reads require authentication; anonymous browsing remains out of scope.

## Development

Requirements:
- Node.js 22.18 or later.
- A disposable PostgreSQL 17 database with PostGIS and pgvector available.

Install the locked development dependencies:

```sh
npm ci --ignore-scripts --omit=optional
```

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
committed migration behavior. Database tests use explicit managed-auth fixtures;
they do not validate hosted JWT/session handling or replace Data API integration tests.

Generated test reports go to `artifacts/test-results/` and are excluded from Git.
Connection strings and local environment files must not be committed.

## Design

See [the design documentation](docs/README.md) for product scope and architecture,
and the [architecture diagram](docs/architecture.html) for the system overview.

## License

[AGPL-3.0](LICENSE). Test fixtures are synthetic; real catalog content and user data
are not included.
