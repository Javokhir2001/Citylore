import test from 'node:test';
import assert from 'node:assert/strict';

const policyModule = () => import('../../src/server/security-policy.ts');

test('enabled OSM adds exactly one connect origin and no worker or image widening', async () => {
  const { createDocumentHeaders } = await policyModule();
  const headers = createDocumentHeaders(new Headers(),false,true,true).responseHeaders;
  const csp = directives(headers.get('Content-Security-Policy'));
  assert.deepEqual(csp['connect-src'],["'self'",'https://tile.openstreetmap.org']);
  assert.deepEqual(csp['img-src'],["'self'"]);
  assert.deepEqual(csp['worker-src'],["'self'"]);
  assert.equal(headers.get('Referrer-Policy'),'strict-origin-when-cross-origin');
});

test('request and response headers share a fresh policy and replace forged nonce headers', async () => {
  const { createDocumentHeaders, staticSecurityHeaders } = await policyModule();
  assert.deepEqual(Object.fromEntries(staticSecurityHeaders.map(({ key, value }) => [key, value])), {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(self), geolocation=(self), microphone=()',
    'Strict-Transport-Security': 'max-age=31536000',
  });
  const original = new Headers({ 'x-nonce': 'forged', 'Content-Security-Policy': "script-src *", cookie: 'opaque=fixture' });
  const { requestHeaders, responseHeaders } = createDocumentHeaders(original, false);
  assert.notEqual(requestHeaders.get('x-nonce'), 'forged');
  assert.equal(requestHeaders.get('cookie'), 'opaque=fixture');
  assert.equal(original.get('x-nonce'), 'forged');
  assert.equal(responseHeaders.get('Content-Security-Policy'), requestHeaders.get('Content-Security-Policy'));
  assert.ok(requestHeaders.get('Content-Security-Policy').includes(`'nonce-${requestHeaders.get('x-nonce')}'`));
  assert.equal(responseHeaders.get('Cache-Control'), 'private, no-store');
  for (const { key, value } of staticSecurityHeaders) assert.equal(responseHeaders.get(key), value);
});

test('HTTP previews do not upgrade their resources to an unavailable HTTPS origin', async () => {
  const { createDocumentHeaders } = await policyModule();
  const { responseHeaders } = createDocumentHeaders(new Headers(), false, false);
  assert.ok(!responseHeaders.get('content-security-policy').includes('upgrade-insecure-requests'));
});

test('development permits eval only, without weakening production style or origin boundaries', async () => {
  const { createDocumentPolicy } = await policyModule();
  const csp = directives(createDocumentPolicy(true).contentSecurityPolicy);
  assert.ok(csp['script-src'].includes("'unsafe-eval'"));
  assert.ok(!('upgrade-insecure-requests' in csp));
  assert.deepEqual(csp['connect-src'], ["'self'"]);
  assert.ok(!csp['style-src'].includes("'unsafe-inline'"));
});

test('static headers cover every route without installing a fixed nonce CSP', async () => {
  const { default: config } = await import('../../next.config.ts');
  const { staticSecurityHeaders } = await policyModule();
  assert.equal(config.poweredByHeader, false);
  assert.deepEqual(await config.headers(), [{ source: '/:path*', headers: staticSecurityHeaders }]);
});

test('document coverage excludes only reserved endpoints and known non-document assets', async () => {
  const { shouldApplyDocumentPolicy } = await policyModule();
  for (const pathname of ['/', '/login', '/apiary', '/profile/jane.doe', '/stories/place.json', '/stories/place.html', '/_next/other']) {
    assert.equal(shouldApplyDocumentPolicy(pathname, new Headers()), true, pathname);
  }
  for (const pathname of ['/api', '/api/account', '/_next/static/chunk.js', '/_next/image', '/icons.svg', '/favicon.ico', '/brand/house.png', '/styles.css', '/font.woff2']) {
    assert.equal(shouldApplyDocumentPolicy(pathname, new Headers()), false, pathname);
  }
  for (const hint of [
    { accept: 'text/html' },
    { 'sec-fetch-dest': 'document' },
    { accept: 'text/html', purpose: 'prefetch' },
    { accept: 'text/html', 'next-router-prefetch': '1' },
  ]) {
    assert.equal(shouldApplyDocumentPolicy('/stories/place.svg', new Headers(hint)), true);
    assert.equal(shouldApplyDocumentPolicy('/login', new Headers(hint)), true);
  }
  // RSC prefetches stay in the same policy path; client-supplied hints cannot bypass it.
  assert.equal(shouldApplyDocumentPolicy('/account', new Headers({ rsc: '1', 'next-router-prefetch': '1' })), true);
});

function directives(value) {
  return Object.fromEntries(value.split(';').map(part => part.trim()).filter(Boolean)
    .map(part => {
      const [name, ...sources] = part.split(/\s+/);
      return [name, sources];
    }));
}

test('each production document gets an unpredictable nonce and strict CSP', async () => {
  const { createDocumentPolicy } = await policyModule();
  const policies = Array.from({ length: 64 }, () => createDocumentPolicy(false));
  assert.equal(new Set(policies.map(policy => policy.nonce)).size, policies.length);
  for (const { nonce, contentSecurityPolicy } of policies) {
    assert.match(nonce, /^[A-Za-z0-9+/]{43}=$/);
    assert.equal(Buffer.from(nonce, 'base64').length, 32);
    const csp = directives(contentSecurityPolicy);
    assert.deepEqual(csp, {
      'default-src': ["'self'"],
      'script-src': ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'"],
      'style-src': ["'self'", `'nonce-${nonce}'`],
      'worker-src': ["'self'"],
      'connect-src': ["'self'"],
      'img-src': ["'self'"],
      'font-src': ["'self'"],
      'object-src': ["'none'"],
      'base-uri': ["'self'"],
      'form-action': ["'self'"],
      'frame-ancestors': ["'none'"],
      'upgrade-insecure-requests': [],
    });
    assert.doesNotMatch(contentSecurityPolicy, /unsafe-inline|unsafe-eval|\*|https:|data:|blob:|[\r\n]/);
  }
});
