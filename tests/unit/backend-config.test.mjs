import test from 'node:test';
import assert from 'node:assert/strict';
import { backendConfig } from '../../src/server/backend/config.ts';

test('missing backend configuration is explicitly disconnected', () => {
  assert.equal(backendConfig({}), null);
});

test('explicit backend and app origins configure a secure session boundary', () => {
  assert.deepEqual(backendConfig({
    AMPLIFY_BACKEND_URL: 'https://backend.example.com/',
    AMPLIFY_BACKEND_PUBLISHABLE_KEY: 'publishable-fixture',
    CITYLORE_APP_ORIGIN: 'https://citylore.example.com',
  }), {
    url: 'https://backend.example.com', publishableKey: 'publishable-fixture',
    appOrigin: 'https://citylore.example.com', secureCookies: true,
  });
});
const valid = { AMPLIFY_BACKEND_URL: 'https://backend.example.com',
  AMPLIFY_BACKEND_PUBLISHABLE_KEY: 'publishable-fixture', CITYLORE_APP_ORIGIN: 'https://citylore.example.com' };
for (const change of [
  { AMPLIFY_BACKEND_URL: 'http://backend.example.com' },
  { AMPLIFY_BACKEND_URL: 'not-a-url' },
  { AMPLIFY_BACKEND_URL: 'https://name:password@backend.example.com' },
  { AMPLIFY_BACKEND_URL: 'https://backend.example.com?token=x' },
  { CITYLORE_APP_ORIGIN: 'http://citylore.example.com' },
  { CITYLORE_APP_ORIGIN: 'https://citylore.example.com/nested' },
  { AMPLIFY_BACKEND_PUBLISHABLE_KEY: 'unsafe\nheader' },
]) {
  test(`rejects unsafe backend configuration: ${Object.keys(change)[0]} ${JSON.stringify(change)}`, () => {
    assert.equal(backendConfig({ ...valid, ...change }), null);
  });
}
test('explicit loopback backend permits an isolated HTTP app preview', () => {
  const result = backendConfig({ ...valid, AMPLIFY_BACKEND_URL: 'http://127.0.0.1:4567',
    AMPLIFY_BACKEND_PUBLISHABLE_KEY: 'hpk_v1.local', CITYLORE_APP_ORIGIN: 'http://runner:3002' });
  assert.ok(result);
  assert.equal(result.secureCookies, false);
});
