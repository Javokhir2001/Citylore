import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { backendFixture } from '../helpers/backend-fixture.mjs';

// The app is real production Next.js. Only the managed auth/Data API peer is a
// controlled local fixture. Hosted authentication and RLS require a separate smoke.
test('production HTTP sign-in, scoped reads, renewal and sign-out form one lifecycle', { timeout: 45000 }, async () => {
  const rawPort = process.env.AUTH_TEST_APP_PORT;
  assert.ok(rawPort && /^\d+$/.test(rawPort), 'AUTH_TEST_APP_PORT must explicitly select a disposable local port');
  const port = Number(rawPort);
  assert.ok(port > 1024 && port <= 65535);
  const base = `http://127.0.0.1:${port}`;
  const fixture = await backendFixture();
  const home = new URL('../../artifacts/auth-test-home/', import.meta.url);
  await mkdir(home, { recursive: true });
  let output = '';
  const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '--hostname', '127.0.0.1', '--port', rawPort], {
    cwd: new URL('../..', import.meta.url),
    env: {
      PATH: process.env.PATH, HOME: home.pathname, TMPDIR: process.env.TMPDIR ?? home.pathname,
      NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1', AWS_EC2_METADATA_DISABLED: 'true',
      AMPLIFY_BACKEND_URL: fixture.config.url,
      AMPLIFY_BACKEND_PUBLISHABLE_KEY: fixture.config.publishableKey,
      CITYLORE_APP_ORIGIN: base,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', chunk => { output += chunk; });
  child.stderr.on('data', chunk => { output += chunk; });
  try {
    let ready = false;
    for (let i = 0; i < 100; i++) {
      if (child.exitCode !== null) assert.fail(`Production server exited: ${output}`);
      try { if ((await fetch(base)).ok) { ready = true; break; } } catch { /* bounded readiness wait */ }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.ok(ready, `Production server did not start: ${output}`);
    assert.equal(fixture.requests.length, 0, 'public server-rendered landing must not query the backend');

    const anonymous = await fetch(`${base}/api/session`);
    assert.equal(anonymous.status, 401);
    assert.equal(fixture.requests.length, 0);
    assert.match(anonymous.headers.get('cache-control'), /no-store/);

    const page = await fetch(base);
    const csp = page.headers.get('content-security-policy');
    assert.ok(csp, 'production HTML must enforce CSP');
    const nonce = csp.match(/'nonce-([^']+)'/)?.[1];
    assert.ok(nonce);
    const html = await page.text();
    const scripts = [...html.matchAll(/<script\b([^>]*)>/g)];
    assert.ok(scripts.length);
    assert.ok(scripts.every(([, attributes]) => attributes.includes(`nonce="${nonce}"`)));
    const nextPage = await fetch(base);
    assert.notEqual(nextPage.headers.get('content-security-policy'), csp, 'each document gets a fresh nonce');

    const post = (path, data, cookie, origin = base) => fetch(`${base}${path}`, {
      method: 'POST', headers: { origin, 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
      body: JSON.stringify(data),
    });
    const deniedBefore = fixture.requests.length;
    const denied = await post('/api/auth/otp', { email: 'a@example.test' }, undefined, 'https://attacker.example.test');
    assert.equal(denied.status, 403);
    assert.equal(fixture.requests.length, deniedBefore);

    const sent = await post('/api/auth/otp', { email: 'a@example.test' });
    assert.equal(sent.status, 200);
    assert.deepEqual(await sent.json(), { sent: true });
    const invalid = await post('/api/auth/verify', { email: 'a@example.test', code: '000000' });
    assert.equal(invalid.status, 400);
    assert.equal(invalid.headers.getSetCookie().length, 0);

    const signedIn = await post('/api/auth/verify', { email: 'a@example.test', code: '123456' });
    assert.equal(signedIn.status, 200);
    assert.deepEqual(await signedIn.json(), { authenticated: true });
    const live = signedIn.headers.getSetCookie().find(value => /Max-Age=604800/.test(value));
    assert.ok(live);
    assert.match(live, /HttpOnly/);
    assert.match(live, /SameSite=Lax/);
    const cookie = live.split(';')[0];
    const snapshot = await fetch(`${base}/api/session?owner_id=fixture-b`, { headers: { cookie } });
    assert.equal(snapshot.status, 200);
    const account = await snapshot.json();
    assert.equal(account.user.id, 'fixture-a');
    assert.equal(account.profile.id, 'fixture-a');
    assert.equal(account.profile.credit_balance, 20);
    assert.ok(account.ledger.every(row => row.owner_id === 'fixture-a'));
    assert.ok(!JSON.stringify(account).includes('access_token'));
    const catalog = await fetch(`${base}/api/catalog`, { headers: { cookie } });
    assert.equal(catalog.status, 200);
    const places = await catalog.json();
    assert.equal(places.pois[0].name, 'Fixture place');
    assert.ok(!JSON.stringify(places).includes('story_draft'));

    fixture.options.refreshCookie = true;
    const renewed = await fetch(`${base}/api/session`, { headers: { cookie } });
    assert.equal(renewed.status, 200);
    assert.equal(renewed.headers.getSetCookie().length, 0, 'background reads cannot overwrite a newer identity');
    fixture.options.refreshCookie = false;
    const logout = await post('/api/auth/logout', {}, cookie);
    assert.equal(logout.status, 200);
    assert.deepEqual(await logout.json(), { signedOut: true, revoked: true });
    assert.equal(logout.headers.getSetCookie().length, 3);
    const ended = await fetch(`${base}/api/session`, { headers: { cookie } });
    assert.equal(ended.status, 401);
    assert.equal(ended.headers.getSetCookie().length, 0);
  } finally {
    if (child.exitCode === null) {
      const exited = new Promise(resolve => child.once('exit', resolve));
      child.kill('SIGTERM');
      await exited;
    }
    await fixture.close();
  }
});
