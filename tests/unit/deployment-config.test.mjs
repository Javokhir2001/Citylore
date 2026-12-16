import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const root = new URL('../..', import.meta.url);

test('cloud config provisions the named backend with email OTP and a pinned build adapter', () => {
  const config = JSON.parse(readFileSync(new URL('amplify.jsonc', root), 'utf8'));
  assert.equal(config.name, 'citylore-ai');
  const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
  const lock = JSON.parse(readFileSync(new URL('package-lock.json', root), 'utf8'));
  assert.equal(pkg.devDependencies['@aws-amplifygen3/adapter-nextjs'], '1.1.0');
  assert.equal(pkg.scripts['build:amplify'], 'adapter-nextjs');
  assert.deepEqual(lock.packages[''].devDependencies, pkg.devDependencies);
  assert.equal(lock.packages['node_modules/@aws-amplifygen3/adapter-nextjs'].version, '1.1.0');
  assert.deepEqual(config.deploy, {
    install: 'npm ci --ignore-scripts --include=optional',
    build: 'npm run build:amplify',
    output_directory: '.amplify',
  });
  assert.equal(config.backend.auth.appName, 'CityLore');
  assert.deepEqual(config.backend.auth.emailAndPassword, { enabled: false });
  assert.equal(config.backend.auth.plugins.emailOtp.enabled, true);
  assert.deepEqual(config.backend.auth.trustedOrigins, []);
  assert.deepEqual(config.backend.database, {
    maxBackendCapacityUnits: 1,
    backupRetentionDays: 1,
  });
  assert.deepEqual(config.env, { preview: {}, production: {} });
});

test('deployment excludes local credentials, caches and development-only sources', () => {
  const ignored = readFileSync(new URL('.amplifyignore', root), 'utf8').trim().split('\n');
  for (const pattern of ['.git/', 'node_modules/', '.next/', '.amplify/', 'artifacts/',
    '.env', '.env.*', '.secrets/', '*.pem', '*.key', 'amplify.local.json', 'tests/', 'docs/']) {
    assert.ok(ignored.includes(pattern), `${pattern} must not be uploaded`);
  }
  for (const required of ['migrations/', 'src/', 'public/', 'package-lock.json']) {
    assert.ok(!ignored.includes(required), `${required} must remain deployable`);
  }
  const gitignored = readFileSync(new URL('.gitignore', root), 'utf8').split('\n');
  assert.ok(gitignored.includes('.amplify/'));
  assert.ok(gitignored.includes('amplify.local.json'));
});
