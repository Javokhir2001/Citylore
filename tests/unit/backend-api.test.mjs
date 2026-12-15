import test from 'node:test';
import assert from 'node:assert/strict';
import { backendRequest } from '../../src/server/backend/api.ts';

test('unconfigured API fails closed without fabricating a session', async () => {
  const response = await backendRequest(new Request('https://app.example.test/api/session'), 'session', null);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { error: { code: 'NOT_CONFIGURED' } });
  assert.match(response.headers.get('cache-control'), /no-store/);
});
import { backendFixture } from '../helpers/backend-fixture.mjs';

test('anonymous session requests never reach the managed backend or data API', async () => {
  const f = await backendFixture();
  try {
    const response = await backendRequest(new Request('https://app.example.test/api/session'), 'session', f.config);
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: { code: 'UNAUTHENTICATED' } });
    assert.equal(f.requests.length, 0);
  } finally { await f.close(); }
});
test('validated native sessions read the current profile and ledger through a user JWT', async () => {
  const f = await backendFixture();
  try {
    const response = await backendRequest(new Request('https://app.example.test/api/session', {
      headers: { cookie: f.cookie },
    }), 'session', f.config);
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.user.id, 'fixture-a');
    assert.deepEqual(data.profile, f.profiles['fixture-a']);
    assert.equal(data.ledger[0].owner_id, 'fixture-a');
    assert.ok(!JSON.stringify(data).includes('access_token'));
    const reads = f.requests.filter(x => x.path.startsWith('/rest/'));
    assert.equal(reads.length, 2);
    assert.ok(reads.every(x => x.headers.authorization?.startsWith('Bearer ')));
    assert.equal(reads.find(x => x.path === '/rest/profiles').query.get('id'), 'eq.fixture-a');
    assert.equal(reads.find(x => x.path === '/rest/credit_entries').query.get('owner_id'), 'eq.fixture-a');
  } finally { await f.close(); }
});

test('a foreign profile returned by the data service is never disclosed', async () => {
  const f = await backendFixture({ wrongProfile: true });
  try {
    const response = await backendRequest(new Request('https://app.example.test/api/session', {
      headers: { cookie: f.cookie },
    }), 'session', f.config);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: { code: 'DATA_UNAVAILABLE' } });
  } finally { await f.close(); }
});


test('a foreign ledger row returned by the data service is never disclosed', async () => {
  const f = await backendFixture({ wrongLedger: true });
  try {
    const response = await backendRequest(new Request('https://app.example.test/api/session', {
      headers: { cookie: f.cookie },
    }), 'session', f.config);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: { code: 'DATA_UNAVAILABLE' } });
  } finally { await f.close(); }
});


test('same-origin OTP delivery uses managed auth without exposing provider data', async () => {
  const f = await backendFixture();
  try {
    const request = new Request('https://app.example.test/api/auth/otp', { method: 'POST',
      headers: { origin: f.config.appOrigin, 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'a@example.test' }) });
    const response = await backendRequest(request, 'otp', f.config);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { sent: true });
    const sent = f.requests.find(x => x.path === '/auth/email-otp/send-verification-otp');
    assert.equal(sent.headers.origin, new URL(f.config.url).origin);
    assert.equal(sent.headers.apikey, 'hpk_v1.local');
    assert.deepEqual(JSON.parse(sent.body), { email: 'a@example.test', type: 'sign-in' });
  } finally { await f.close(); }
});


test('cross-origin OTP requests cannot use the trusted backend origin as a deputy', async () => {
  const f = await backendFixture();
  try {
    const response = await backendRequest(new Request('https://app.example.test/api/auth/otp', {
      method: 'POST', headers: { origin: 'https://attacker.example.test', 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'a@example.test' }),
    }), 'otp', f.config);
    assert.equal(response.status, 403);
    assert.equal(f.requests.length, 0);
  } finally { await f.close(); }
});


for (const payload of [{ email: 'not-email' }, { email: '' }, { email: 7 },
  { email: 'a@example.test', role: 'admin' }, { email: ' a@example.test' }]) {
  test(`invalid OTP input cannot send email: ${JSON.stringify(payload)}`, async () => {
    const f = await backendFixture();
    try {
      const response = await backendRequest(new Request('https://app.example.test/api/auth/otp', {
        method: 'POST', headers: { origin: f.config.appOrigin, 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      }), 'otp', f.config);
      assert.equal(response.status, 400);
      assert.equal(f.requests.length, 0);
    } finally { await f.close(); }
  });
}


test('OTP endpoint refuses unsafe HTTP method overrides', async () => {
  const f = await backendFixture();
  try {
    const response = await backendRequest(new Request('https://app.example.test/api/auth/otp'), 'otp', f.config);
    assert.equal(response.status, 405);
    assert.equal(f.requests.length, 0);
  } finally { await f.close(); }
});


test('managed email throttling stays a typed rate-limit response', async () => {
  const f = await backendFixture({ authError: 'over_request_rate_limit' });
  try {
    const response = await backendRequest(new Request('https://app.example.test/api/auth/otp', {
      method: 'POST', headers: { origin: f.config.appOrigin, 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'a@example.test' }),
    }), 'otp', f.config);
    assert.equal(response.status, 429);
    assert.deepEqual(await response.json(), { error: { code: 'RATE_LIMITED' } });
  } finally { await f.close(); }
});


test('OTP verification creates an HTTP-only session and bootstraps only its verified subject', async () => {
  const f = await backendFixture();
  try {
    const response = await backendRequest(new Request('https://app.example.test/api/auth/verify', {
      method: 'POST', headers: { origin: f.config.appOrigin, 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'a@example.test', code: '123456' }),
    }), 'verify', f.config);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { authenticated: true });
    const live = response.headers.getSetCookie().find(x => x.includes('Max-Age=604800'));
    assert.ok(live);
    assert.match(live, /HttpOnly/);
    assert.match(live, /SameSite=Lax/);
    assert.match(live, /Secure/);
    assert.ok(!/Domain=/i.test(live));
    const bootstrap = f.requests.find(x => x.path === '/rest/rpc/ensure_profile');
    assert.deepEqual(JSON.parse(bootstrap.body), {});
    assert.ok(bootstrap.headers.authorization.startsWith('Bearer '));
  } finally { await f.close(); }
});


test('bootstrap uses the validated session rather than caller-provided identity', async () => {
  const f = await backendFixture();
  try {
    const response = await backendRequest(new Request('https://app.example.test/api/account/bootstrap', {
      method: 'POST', headers: { cookie: f.cookie, origin: f.config.appOrigin, 'content-type': 'application/json' },
      body: '{}',
    }), 'bootstrap', f.config);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { profile: f.profiles['fixture-a'] });
    assert.deepEqual(JSON.parse(f.requests.find(x => x.path === '/rest/rpc/ensure_profile').body), {});
  } finally { await f.close(); }
});


test('delayed deletion bootstrap cannot expire another tab\'s newer login', async t => {
  const f = await backendFixture({ bootstrapFailure: 'ACCOUNT_DELETING' });
  const accepted = Promise.withResolvers();
  const delivery = Promise.withResolvers();
  const fetcher = globalThis.fetch;
  let held = false;
  const mock = t.mock.method(globalThis, 'fetch', async (input, init) => {
    const response = await fetcher(input, init);
    if (!held && String(input).includes('/rest/rpc/ensure_profile')) {
      held = true;
      accepted.resolve();
      await delivery.promise;
    }
    return response;
  });
  try {
    const oldBootstrap = backendRequest(new Request('https://app.example.test/api/account/bootstrap', {
      method: 'POST', headers: { cookie: f.cookie, origin: f.config.appOrigin, 'content-type': 'application/json' },
      body: '{}',
    }), 'bootstrap', f.config);
    await accepted.promise;
    f.options.bootstrapFailure = undefined;
    f.options.cookies = ['amplifygen3.session_token=fixture-b.new-login; Max-Age=604800; Path=/; HttpOnly'];
    const newerLogin = await backendRequest(new Request('https://app.example.test/api/auth/verify', {
      method: 'POST', headers: { origin: f.config.appOrigin, 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'b@example.test', code: '123456' }),
    }), 'verify', f.config);
    assert.equal(newerLogin.status, 200);
    assert.ok(newerLogin.headers.getSetCookie().some(cookie => cookie.includes('fixture-b.new-login')));
    delivery.resolve();
    const response = await oldBootstrap;
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), { error: { code: 'ACCOUNT_DELETING' } });
    assert.deepEqual(response.headers.getSetCookie(), [], 'stale bootstrap must not mutate the newer identity');
  } finally {
    delivery.resolve();
    mock.mock.restore();
    await f.close();
  }
});

test('catalog reads are user-scoped and never expose draft-only fields', async () => {
  const f = await backendFixture();
  try {
    const response = await backendRequest(new Request('https://app.example.test/api/catalog', {
      headers: { cookie: f.cookie },
    }), 'catalog', f.config);
    assert.equal(response.status, 200);
    const data = await response.json();
    assert.equal(data.cities[0].name, 'Fixture city');
    assert.equal(data.pois[0].name, 'Fixture place');
    assert.ok(!JSON.stringify(data).includes('story_draft'));
    const read = f.requests.find(x => x.path === '/rest/pois');
    assert.equal(read.query.get('status'), 'eq.published');
    assert.equal(read.query.get('limit'), '100');
    assert.ok(!read.query.get('select').includes('story_draft'));
  } finally { await f.close(); }
});


test('a draft returned by the catalog service fails closed', async () => {
  const f = await backendFixture({ draftPoi: true });
  try {
    const response = await backendRequest(new Request('https://app.example.test/api/catalog', {
      headers: { cookie: f.cookie },
    }), 'catalog', f.config);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: { code: 'DATA_UNAVAILABLE' } });
  } finally { await f.close(); }
});


test('managed auth receives only its native session cookie, not unrelated app cookies', async () => {
  const f = await backendFixture();
  try {
    const response = await backendRequest(new Request('https://app.example.test/api/session', {
      headers: { cookie: `${f.cookie}; harmless_preference=private-fixture` },
    }), 'session', f.config);
    assert.equal(response.status, 200);
    assert.ok(f.requests.filter(x => x.path.startsWith('/auth/')).every(x => !x.headers.cookie?.includes('harmless_preference')));
  } finally { await f.close(); }
});


test('logout revokes only the native session and expires every native cookie variant', async () => {
  const f = await backendFixture();
  try {
    const response = await backendRequest(new Request('https://app.example.test/api/auth/logout', {
      method: 'POST', headers: { origin: f.config.appOrigin, cookie: `${f.cookie}; harmless_preference=private-fixture`,
        'content-type': 'application/json' }, body: '{}',
    }), 'logout', f.config);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { signedOut: true, revoked: true });
    const expired = response.headers.getSetCookie();
    assert.equal(expired.length, 3);
    assert.ok(expired.every(x => x.includes('Max-Age=0') && x.includes('HttpOnly')));
    const calls = f.requests.filter(x => x.path === '/auth/sign-out');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].headers.cookie, f.cookie);
  } finally { await f.close(); }
});


test('oversized JSON is rejected before an OTP email can be sent', async () => {
  const f = await backendFixture();
  try {
    const response = await backendRequest(new Request('https://app.example.test/api/auth/otp', {
      method: 'POST', headers: { origin: f.config.appOrigin, 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'a@example.test' }) + ' '.repeat(10000),
    }), 'otp', f.config);
    assert.equal(response.status, 400);
    assert.equal(f.requests.length, 0);
  } finally { await f.close(); }
});


test('invalid verification input is rejected before any managed request', async () => {
  const f = await backendFixture();
  try {
    const response = await backendRequest(new Request('https://app.example.test/api/auth/verify', {
      method: 'POST', headers: { origin: f.config.appOrigin, 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'a@example.test', code: 'wrong-shape' }),
    }), 'verify', f.config);
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), { error: { code: 'INVALID_INPUT' } });
    assert.equal(f.requests.length, 0);
  } finally { await f.close(); }
});


test('bootstrap failure retains the validated cookie for a retry without reusing the OTP', async () => {
  const f = await backendFixture({ bootstrapFailure: 'TEMPORARY_FIXTURE_FAILURE' });
  try {
    const response = await backendRequest(new Request('https://app.example.test/api/auth/verify', {
      method: 'POST', headers: { origin: f.config.appOrigin, 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'a@example.test', code: '123456' }),
    }), 'verify', f.config);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: { code: 'PROFILE_UNAVAILABLE' } });
    assert.ok(response.headers.getSetCookie().some(x => x.includes('Max-Age=604800')));
  } finally { await f.close(); }
});


test('a tombstoned account cannot complete bootstrap or retain the new browser session', async () => {
  const f = await backendFixture({ bootstrapFailure: 'ACCOUNT_DELETING' });
  try {
    const response = await backendRequest(new Request('https://app.example.test/api/auth/verify', {
      method: 'POST', headers: { origin: f.config.appOrigin, 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'a@example.test', code: '123456' }),
    }), 'verify', f.config);
    assert.equal(response.status, 409);
    assert.deepEqual(await response.json(), { error: { code: 'ACCOUNT_DELETING' } });
    assert.ok(response.headers.getSetCookie().every(x => x.includes('Max-Age=0')));
  } finally { await f.close(); }
});


test('expired GET sessions cannot erase a newer browser sign-in', async () => {
  const f = await backendFixture({ expired: true });
  try {
    const response = await backendRequest(new Request('https://app.example.test/api/session', {
      headers: { cookie: f.cookie },
    }), 'session', f.config);
    assert.equal(response.status, 401);
    assert.equal(response.headers.getSetCookie().length, 0);
    assert.equal(f.requests.filter(x => x.path.startsWith('/rest/')).length, 0);
  } finally { await f.close(); }
});


test('managed auth outages are retryable service errors, not signed-out sessions', async () => {
  const f = await backendFixture({ sessionFailure: true });
  try {
    const response = await backendRequest(new Request('https://app.example.test/api/session', {
      headers: { cookie: f.cookie },
    }), 'session', f.config);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: { code: 'BACKEND_UNAVAILABLE' } });
    assert.equal(response.headers.getSetCookie().length, 0);
    assert.equal(f.requests.filter(x => x.path.startsWith('/rest/')).length, 0);
  } finally { await f.close(); }
});


test('transport failure during logout still removes local browser credentials', async () => {
  const f = await backendFixture();
  const config = f.config;
  await f.close();
  const response = await backendRequest(new Request('https://app.example.test/api/auth/logout', {
    method: 'POST', headers: { origin: config.appOrigin, cookie: f.cookie,
      'content-type': 'application/json' }, body: '{}',
  }), 'logout', config);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { signedOut: true, revoked: false });
  assert.equal(response.headers.getSetCookie().length, 3);
});


for (const [status, expected, code] of [[429, 429, 'RATE_LIMITED'], [500, 503, 'BACKEND_UNAVAILABLE']]) {
  test(`verification service status ${status} is not misreported as an invalid code`, async () => {
    const f = await backendFixture({ verifyStatus: status });
    try {
      const response = await backendRequest(new Request('https://app.example.test/api/auth/verify', {
        method: 'POST', headers: { origin: f.config.appOrigin, 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'a@example.test', code: '123456' }),
      }), 'verify', f.config);
      assert.equal(response.status, expected);
      assert.deepEqual(await response.json(), { error: { code } });
      assert.equal(response.headers.getSetCookie().length, 0);
    } finally { await f.close(); }
  });
}


test('unconfigured logout still clears browser credentials with a same-origin check', async () => {
  const response = await backendRequest(new Request('https://app.example.test/api/auth/logout', {
    method: 'POST', headers: { origin: 'https://app.example.test', 'content-type': 'application/json' }, body: '{}',
  }), 'logout', null);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { signedOut: true, revoked: false });
  assert.equal(response.headers.getSetCookie().length, 3);
});


test('native-cookie renewal on a stale GET cannot restore a previous browser identity', async () => {
  const f = await backendFixture({ refreshCookie: true });
  try {
    const response = await backendRequest(new Request('https://app.example.test/api/session', {
      headers: { cookie: f.cookie },
    }), 'session', f.config);
    assert.equal(response.status, 200);
    assert.equal(response.headers.getSetCookie().length, 0);
    assert.equal((await response.json()).user.id, 'fixture-a');
  } finally { await f.close(); }
});

// Next boundary case.

test('a mismatched managed user and session cannot query user-scoped data', async () => {
  const f = await backendFixture({ userMismatch: true });
  try {
    const response = await backendRequest(new Request('https://app.example.test/api/session', {
      headers: { cookie: f.cookie },
    }), 'session', f.config);
    assert.equal(response.status, 401);
    assert.equal(f.requests.filter(x => x.path.startsWith('/rest/')).length, 0);
  } finally { await f.close(); }
});
