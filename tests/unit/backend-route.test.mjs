import test from 'node:test';
import assert from 'node:assert/strict';
import { backendRoute } from '../../src/server/backend/route.ts';

test('framework route adapter returns the backend security response unchanged', async () => {
  assert.equal(process.env.AMPLIFY_BACKEND_URL, undefined);
  const response = await backendRoute('session')(new Request('https://app.example.test/api/session'));
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: { code: 'NOT_CONFIGURED' } });
  assert.match(response.headers.get('cache-control'), /no-store/);
});
