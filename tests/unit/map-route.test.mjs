import test from 'node:test';
import assert from 'node:assert/strict';
import { backendFixture } from '../helpers/backend-fixture.mjs';
const feature = await import('../../src/server/map/api.ts').catch(error => {
  if (error.code === 'ERR_MODULE_NOT_FOUND') return {};
  throw error;
});
test('public map uses publishable anonymous SDK without forwarding identity or writing cookies', async () => {
  assert.equal(typeof feature.mapRequest, 'function', 'map route adapter must exist');
  const f = await backendFixture({ refreshCookie: true });
  try {
    const request = new Request('https://app.example.test/api/map', { headers: { cookie: f.cookie } });
    assert.equal((await feature.mapRequest(request, false, null)).status, 503);
    assert.equal((await feature.mapRequest(new Request(request.url), false, f.config)).status, 503, 'anonymous request reaches unavailable fixture RPC rather than login wall');
    const answer = await feature.mapRequest(request, false, f.config);
    assert.equal(answer.status, 503, 'fixture intentionally lacks map RPCs; fail closed');
    assert.equal(answer.headers.has('set-cookie'), false);
    const rpc = f.requests.find(r => r.path === '/rest/rpc/map_cities');
    assert.ok(rpc, 'validated identity must reach only map projection RPC');
    assert.equal(rpc.headers.authorization, undefined);
    assert.equal(rpc.headers.cookie, undefined);
    assert.ok(f.requests.every(r => !r.path.startsWith('/auth')));
    assert.deepEqual(JSON.parse(rpc.body), {});
  } finally { await f.close(); }
});
