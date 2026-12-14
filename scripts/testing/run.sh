#!/bin/sh
# Runs against the caller-provided disposable PostgreSQL test database.
set -eu
cd "$(dirname "$0")/../.."
mkdir -p artifacts/test-results
node node_modules/next/dist/bin/next typegen
node node_modules/typescript/bin/tsc --project tsconfig.json
node --test --test-concurrency=1 \
  --test-reporter=spec --test-reporter-destination=stdout \
  --test-reporter=junit --test-reporter-destination=artifacts/test-results/catalog.xml \
  tests/unit/*.test.mjs tests/db/*.test.mjs
# Run serially after all rollback-isolated database cases have finished.
node scripts/testing/committed-smoke.mjs
