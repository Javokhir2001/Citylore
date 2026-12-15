import test from 'node:test';
import assert from 'node:assert/strict';

const base = process.env.APP_BASE_URL;
assert.ok(base, 'APP_BASE_URL must explicitly identify an unconfigured disposable preview');

test('session HTTP route fails closed when no backend is configured', async () => {
  const response = await fetch(new URL('/api/session', base));
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: { code: 'NOT_CONFIGURED' } });
  assert.match(response.headers.get('cache-control'), /no-store/);
});
