import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const root = new URL('../../artifacts/component-tests/account/', import.meta.url);
async function compile(source, target) {
  const output = new URL(target, root);
  await mkdir(new URL('.', output), { recursive: true });
  const input = await readFile(new URL(`../../src/${source}`, import.meta.url), 'utf8');
  const result = ts.transpileModule(input, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } });
  await writeFile(output, result.outputText);
  return output;
}
await mkdir(root, { recursive: true });
await writeFile(new URL('package.json', root), '{"type":"commonjs"}');
await compile('lib/hooks/use-account.tsx', 'lib/hooks/use-account.js');
await compile('lib/sign-in-intent.ts', 'lib/sign-in-intent.js');
const hook = require(fileURLToPath(new URL('lib/hooks/use-account.js', root)));

for (const name of ['login-form', 'account-panel', 'catalog-panel', 'account-control']) {
  await compile(`components/${name}.tsx`, `components/${name}.js`);
}
const { LoginForm } = require(fileURLToPath(new URL('components/login-form.js', root)));
const { AccountPanel } = require(fileURLToPath(new URL('components/account-panel.js', root)));
const { CatalogPanel } = require(fileURLToPath(new URL('components/catalog-panel.js', root)));
const { AccountControl } = require(fileURLToPath(new URL('components/account-control.js', root)));
const { AppRouterContext } = require('next/dist/shared/lib/app-router-context.shared-runtime');
function render(Component, value) {
  return renderToStaticMarkup(createElement(AppRouterContext.Provider, { value: { replace() {} } },
    createElement(hook.AccountContext.Provider, { value }, createElement(Component))));
}

test('first-time signed-out visitors are not told that a prior session expired', async () => {
  const store = hook.createAccountStore(true, async () => reply({ error: { code: 'UNAUTHENTICATED' } }, 401));
  store.setActive(true);
  await store.refresh();
  assert.equal(store.getSnapshot().status, 'signed-out');
  assert.doesNotMatch(store.getSnapshot().error ?? '', /session ended/i);
});

test('header credits come only from a verified profile snapshot', () => {
  const store = hook.createAccountStore(true);
  const value = { ...store.getSnapshot(), ...store };
  assert.match(render(AccountControl, value), /Sign in/);
  const setup = render(AccountControl, { ...value, status: 'signed-in', account: session });
  assert.match(setup, /Account/);
  assert.doesNotMatch(setup, /0 credits/);
  const signedIn = render(AccountControl, { ...value, status: 'signed-in',
    account: { ...session, profile: { id: 'u1', credit_balance: 20 } } });
  assert.match(signedIn, /20 credits/);
  assert.match(signedIn, /href="\/profile"/);
});

test('login has a labeled email form and announces request state', () => {
  const store = hook.createAccountStore(true);
  const html = render(LoginForm, { ...store.getSnapshot(), ...store, status: 'signed-out' });
  assert.match(html, /type="email"/);
  assert.match(html, /autoComplete="email"/i);
  assert.match(html, /maxLength="254"/i);
  assert.match(html, /<label[^>]*for="[^"]+"[^>]*>Email/);
  assert.match(html, /Send code/);
  assert.match(html, /aria-live="polite"/);
  assert.doesNotMatch(html, /type="password"|magic link/i);
});

test('account setup does not invent a balance and real ledger labels are readable', () => {
  const store = hook.createAccountStore(true);
  const value = { ...store.getSnapshot(), ...store, status: 'signed-in', account: session };
  const setup = render(AccountPanel, value);
  assert.match(setup, /Setup needed/);
  assert.match(setup, /Retry setup/);
  assert.doesNotMatch(setup, /0 credits/);
  const html = render(AccountPanel, { ...value, account: { ...session,
    profile: { credit_balance: 7, display_name: 'A Person', language: 'en', role: 'user' },
    ledger: [{ id: 'l1', delta: 7, reason: 'welcome_grant', created_at: '2026-01-01' }] } });
  assert.match(html, /7 credits/);
  assert.match(html, /Welcome grant/);
  assert.match(html, /Sign out/);
  assert.doesNotMatch(html, /Top up|Delete account/);
});

test('profile display names wrap even when one long unbroken word', () => {
  const store = hook.createAccountStore(true);
  const html = render(AccountPanel, { ...store.getSnapshot(), ...store, status: 'signed-in',
    account: { ...session, profile: { credit_balance: 7, display_name: 'A'.repeat(180), language: 'en' } } });
  assert.match(html, /<h2 class="[^"]*break-words/);
});

test('catalog renders canonical data and honest pending-map and empty states', () => {
  const store = hook.createAccountStore(true);
  const value = { ...store.getSnapshot(), ...store, status: 'signed-in', account: session, catalogStatus: 'ready',
    catalog: { cities: [{ id: 'c1', name: 'Tashkent', default_zoom: 12 }], pois: [{ id: 'p1', city_id: 'c1', name: 'A published place', name_local: null, category: 'history', hook: 'A real story.' }] } };
  const html = render(CatalogPanel, value);
  assert.match(html, /Tashkent/);
  assert.match(html, /A published place/);
  assert.match(html, /A real story/);
  assert.match(html, /Map connection pending/);
  assert.match(render(CatalogPanel, { ...value, catalog: { cities: [], pois: [] } }), /No published cities/);
  assert.doesNotMatch(render(CatalogPanel, { ...value, status: 'signed-out', account: null }), /A published place/);
});

const session = { user: { id: 'u1', email: 'person@example.test' }, profile: null, ledger: [] };
const reply = (data, status = 200) => new Response(JSON.stringify(data), { status });

test('session, OTP, bootstrap and catalog use checked same-origin requests', async () => {
  const requests = [];
  let currentSession = { ...session };
  const store = hook.createAccountStore(true, async (url, options) => {
    requests.push([url, options]);
    if (url === '/api/session') return reply(currentSession);
    if (url === '/api/auth/otp') return reply({ sent: true });
    if (url === '/api/auth/verify') return reply({ authenticated: true });
    if (url === '/api/account/bootstrap') {
      const profile = { id: 'u1', email: 'person@example.test', display_name: null, language: 'en', role: 'user', credit_balance: 7, created_at: '2026-01-01', updated_at: '2026-01-01' };
      currentSession = { ...session, profile };
      return reply({ profile });
    }
    return reply({ cities: [{ id: 'c1', name: 'Tashkent', default_zoom: 12 }], pois: [] });
  });
  store.setActive(true);
  await store.refresh();
  assert.equal(store.getSnapshot().status, 'signed-in');
  assert.equal(store.getSnapshot().account.profile, null);
  await store.requestCode('person@example.test');
  await store.verifyCode('person@example.test', '123456');
  await store.bootstrap();
  assert.equal(store.getSnapshot().account.profile.credit_balance, 7);
  await store.loadCatalog();
  assert.equal(store.getSnapshot().catalog.cities[0].name, 'Tashkent');
  for (const [url, options] of requests) {
    assert.ok(url.startsWith('/api/'));
    assert.equal(options.credentials, 'same-origin');
    assert.equal(options.cache, 'no-store');
    assert.ok(options.signal);
    if (options.method === 'POST') assert.equal(options.headers['Content-Type'], 'application/json');
  }
});

test('finishing bootstrap reloads the authoritative ledger, not just the balance', async () => {
  let prepared = false;
  const profile = { id: 'u1', email: 'person@example.test', display_name: null, language: 'en', role: 'user', credit_balance: 20, created_at: '2026-01-01', updated_at: '2026-01-01' };
  const store = hook.createAccountStore(true, async url => {
    if (url === '/api/account/bootstrap') { prepared = true; return reply({ profile }); }
    return reply({ ...session, profile: prepared ? profile : null,
      ledger: prepared ? [{ id: 'SIGNUP#u1', owner_id: 'u1', delta: 20, reason: 'signup_grant', created_at: '2026-01-01' }] : [] });
  });
  store.setActive(true);
  await store.refresh();
  assert.equal(await store.bootstrap(), true);
  assert.equal(store.getSnapshot().account.ledger.length, 1);
  assert.equal(store.getSnapshot().account.profile.credit_balance, 20);
});

for (const mutation of ['otp', 'verify', 'bootstrap']) {
  test(`automatic refresh does not abort an accepted but undelivered ${mutation} response`, async () => {
    const accepted = Promise.withResolvers();
    const delivery = Promise.withResolvers();
    const profile = { id: 'u1', credit_balance: 20 };
    let signal;
    let sessionReads = 0;
    const path = mutation === 'bootstrap' ? '/api/account/bootstrap' : `/api/auth/${mutation}`;
    const store = hook.createAccountStore(true, async (url, options) => {
      if (url === path) {
        signal = options.signal;
        accepted.resolve(); // Upstream has consumed the OTP; the cookie response is still pending.
        return delivery.promise;
      }
      assert.equal(url, '/api/session');
      sessionReads++;
      return reply({ ...session, profile });
    });
    store.setActive(true);
    if (mutation === 'bootstrap') await store.refresh();
    const before = sessionReads;
    const operation = mutation === 'otp' ? store.requestCode('person@example.test')
      : mutation === 'verify' ? store.verifyCode('person@example.test', '123456') : store.bootstrap();
    await accepted.promise;
    // The provider uses this same automatic path for focus and visibility events.
    await store.refresh({ automatic: true });
    await store.refresh({ automatic: true });
    const aborted = signal.aborted;
    const automaticReads = sessionReads - before;
    delivery.resolve(reply(mutation === 'otp' ? { sent: true }
      : mutation === 'verify' ? { authenticated: true } : { profile }));
    const succeeded = await operation;
    assert.equal(aborted, false, 'automatic refresh must not abort the response carrying the session cookie');
    assert.equal(automaticReads, 0);
    assert.equal(succeeded, true);
    assert.equal(sessionReads - before, mutation === 'otp' ? 0 : 1,
      'verify and bootstrap must still perform their explicit authoritative refresh');
    if (mutation !== 'otp') assert.equal(store.getSnapshot().account.profile.credit_balance, 20);
  });
}

test('deletion bootstrap clears local private state without a background logout', async () => {
  const delivery = Promise.withResolvers();
  const calls = [];
  const store = hook.createAccountStore(true, async url => {
    calls.push(url);
    if (url === '/api/account/bootstrap') return delivery.promise;
    if (url === '/api/catalog') return reply({ cities: [], pois: [] });
    assert.equal(url, '/api/session', 'deletion must not trigger a cookie-mutating logout');
    return reply(session);
  });
  store.setActive(true);
  await store.refresh();
  await store.loadCatalog();
  const bootstrap = store.bootstrap();
  const before = calls.length;
  delivery.resolve(reply({ error: { code: 'ACCOUNT_DELETING' } }, 409));
  assert.equal(await bootstrap, false);
  assert.equal(store.getSnapshot().account, null);
  assert.equal(store.getSnapshot().catalog, null);
  assert.equal(store.getSnapshot().status, 'signed-out');
  assert.match(store.getSnapshot().error, /being deleted/i);
  assert.equal(calls.length, before);
  // Unlike explicit logout, this local clearing must not suppress discovery of a newer login.
  assert.equal(await store.refresh({ automatic: true }), true);
});

test('logout clears private state immediately and ignores late session responses', async () => {
  let finish;
  let logout;
  const store = hook.createAccountStore(true, async url => {
    if (url === '/api/auth/logout') return new Promise(resolve => { logout = resolve; });
    return new Promise(resolve => { finish = resolve; });
  });
  store.setActive(true);
  const refresh = store.refresh();
  const signingOut = store.signOut();
  assert.equal(store.getSnapshot().account, null);
  assert.equal(store.getSnapshot().status, 'signed-out');
  finish(reply(session));
  logout(reply({ signedOut: true, revoked: false }));
  await Promise.all([refresh, signingOut]);
  assert.equal(store.getSnapshot().account, null);
  assert.match(store.getSnapshot().error, /this browser only/i);
});

test('401 clears identity and catalog; raw backend errors never reach UI', async () => {
  let fail = false;
  const store = hook.createAccountStore(true, async url => {
    if (!fail) return reply(session);
    return reply({ error: { code: 'UNAUTHENTICATED', message: 'secret backend text' } }, 401);
  });
  store.setActive(true);
  await store.refresh();
  fail = true;
  await store.loadCatalog();
  assert.equal(store.getSnapshot().account, null);
  assert.equal(store.getSnapshot().catalog, null);
  assert.equal(store.getSnapshot().status, 'signed-out');
  assert.ok(!JSON.stringify(store.getSnapshot()).includes('secret backend text'));
});

test('duplicate OTP submissions share one request and failed verification is safe', async () => {
  let finish;
  let calls = 0;
  const store = hook.createAccountStore(true, async () => { calls++; return new Promise(resolve => { finish = resolve; }); });
  store.setActive(true);
  const first = store.requestCode('person@example.test');
  const second = store.requestCode('person@example.test');
  assert.equal(calls, 1);
  finish(reply({ error: { code: 'RATE_LIMITED' } }, 429));
  await Promise.all([first, second]);
  assert.match(store.getSnapshot().error, /wait/i);
});

test('local signout does not silently restore identity on a focus refresh', async () => {
  let calls = 0;
  const store = hook.createAccountStore(true, async url => {
    calls++;
    return url === '/api/auth/logout' ? reply({ signedOut: true, revoked: false }) : reply(session);
  });
  store.setActive(true);
  await store.refresh();
  await store.signOut();
  const before = calls;
  store.setActive(false);
  store.setActive(true);
  await store.refresh();
  assert.equal(store.getSnapshot().status, 'signed-out');
  assert.equal(calls, before);
});

test('profile-unavailable verification refreshes cookie session for setup retry', async () => {
  const store = hook.createAccountStore(true, async url => url === '/api/auth/verify'
    ? reply({ error: { code: 'PROFILE_UNAVAILABLE' } }, 503) : reply(session));
  store.setActive(true);
  assert.equal(await store.verifyCode('person@example.test', '123456'), false);
  assert.equal(store.getSnapshot().status, 'signed-in');
  assert.equal(store.getSnapshot().account.profile, null);
  assert.match(store.getSnapshot().error, /setup/i);
});

test('account switches clear the previous private snapshot before loading the next', async () => {
  let resolve;
  let first = true;
  const store = hook.createAccountStore(true, async () => {
    if (first) { first = false; return reply(session); }
    return new Promise(done => { resolve = done; });
  });
  store.setActive(true);
  await store.refresh();
  const next = store.refresh();
  assert.equal(store.getSnapshot().account, null);
  assert.equal(store.getSnapshot().catalog, null);
  resolve(reply({ ...session, user: { id: 'u2', email: null } }));
  await next;
  assert.equal(store.getSnapshot().account.user.id, 'u2');
});

test('unknown error payloads and invalid JSON expose only safe generic messages', async () => {
  for (const response of [reply({ error: { code: 'secret internal exception' } }, 503), new Response('not JSON')]) {
    const store = hook.createAccountStore(true, async () => response);
    store.setActive(true);
    assert.equal(await store.refresh(), false);
    assert.equal(store.getSnapshot().status, 'error');
    assert.match(store.getSnapshot().error, /could not load/i);
    assert.doesNotMatch(store.getSnapshot().error, /secret|not JSON/);
  }
});

test('unconfigured and inactive public routes make no requests', async () => {
  let calls = 0;
  const fetcher = async () => { calls++; throw new Error('must not fetch'); };
  const disabled = hook.createAccountStore(false, fetcher);
  disabled.setActive(true);
  await disabled.refresh();
  assert.equal(disabled.getSnapshot().status, 'unconfigured');
  const landing = hook.createAccountStore(true, fetcher);
  await landing.refresh();
  await landing.loadCatalog();
  assert.equal(calls, 0);
});
