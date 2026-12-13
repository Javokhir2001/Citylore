#!/bin/sh
# Runs against the caller-provided disposable PostgreSQL test database.
set -eu
cd "$(dirname "$0")/../.."
mkdir -p artifacts/test-results
node node_modules/typescript/bin/tsc \
  --strict --noEmit --target es2022 --module nodenext \
  --noUncheckedIndexedAccess --exactOptionalPropertyTypes \
  src/server/core/catalog.ts
node --test \
  --test-reporter=spec --test-reporter-destination=stdout \
  --test-reporter=junit --test-reporter-destination=artifacts/test-results/catalog.xml \
  tests/unit/*.test.mjs tests/db/*.test.mjs
# Run serially after all rollback-isolated database cases have finished.
node scripts/testing/committed-smoke.mjs
