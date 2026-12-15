// Explicit local stand-in for managed auth/Data API; never evidence of hosted RLS.
import { createServer } from 'node:http';
import { createHmac } from 'node:crypto';

export async function backendFixture(options = {}) {
  const requests = [];
  const signingMaterial = 'fixture-only-signing-material';
  const stamp = '2026-01-01T00:00:00.000Z';
  const profiles = Object.fromEntries(['a', 'b'].map(letter => {
    const id = `fixture-${letter}`;
    return [id, { id, email: `${letter}@example.test`, display_name: null, language: 'en',
      role: 'user', credit_balance: 20, created_at: stamp, updated_at: stamp }];
  }));
  let base;
  let issued = 0;
  const revoked = new Set();
  const jwt = id => {
    const head = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
    const body = Buffer.from(JSON.stringify({ sub: id, sid: `session-${id}`, role: 'authenticated',
      email: profiles[id].email, email_verified: true, name: id,
      iss: `${base}/auth`, aud: base, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 900 })).toString('base64url');
    return `${head}.${body}.${createHmac('sha256', signingMaterial).update(`${head}.${body}`).digest('base64url')}`;
  };
  const server = createServer(async (request, response) => {
    let body = '';
    for await (const part of request) body += part;
    const path = new URL(request.url, base);
    requests.push({ path: path.pathname, query: path.searchParams, headers: request.headers, body, method: request.method });
    response.setHeader('content-type', 'application/json');
    const send = (data, status = 200) => { response.statusCode = status; response.end(JSON.stringify(data)); };
    const cookie = request.headers.cookie ?? '';
    const match = /(?:^|;\s*)(?:__Host-|__Secure-)?amplifygen3\.session_token=([^;]+)/.exec(cookie);
    const value = match ? decodeURIComponent(match[1]) : null;
    const id = revoked.has(value) ? null : value?.startsWith('fixture-a') ? 'fixture-a' : value?.startsWith('fixture-b') ? 'fixture-b' : null;
    if (path.pathname === '/auth/email-otp/send-verification-otp') {
      return send(options.authError ? { code: options.authError } : { success: true }, options.authError ? 429 : 200);
    }
    if (path.pathname === '/auth/sign-in/email-otp') {
      if (options.verifyStatus) return send({ code: 'FIXTURE_VERIFICATION_ERROR' }, options.verifyStatus);
      const input = JSON.parse(body);
      if (input.otp !== '123456') return send({ code: 'INVALID_OTP' }, 400);
      response.setHeader('set-cookie', options.cookies ?? [
        '__Host-amplifygen3.session_token=; Max-Age=0; Path=/; Secure',
        `amplifygen3.session_token=fixture-a.issued${++issued}; Max-Age=604800; Path=/; HttpOnly; SameSite=Lax`,
      ]);
      return send({ user: { id: 'fixture-a' }, token: 'fixture-body-must-not-leak' });
    }
    if (path.pathname === '/auth/sign-out') {
      if (!options.signoutFailure && value) revoked.add(value);
      return send(options.signoutFailure ? { code: 'DATABASE_UNAVAILABLE' } : { success: true }, options.signoutFailure ? 503 : 200);
    }
    if (options.sessionFailure && ['/auth/get-session', '/auth/token'].includes(path.pathname)) return send({ code: 'FIXTURE_UNAVAILABLE' }, 500);
    if (path.pathname === '/auth/get-session') {
      if (!id || options.expired) return send(null);
      if (options.refreshCookie) response.setHeader('set-cookie', ['amplifygen3.session_token=fixture-a.renewed; Max-Age=600; Path=/; HttpOnly']);
      const actual = options.userMismatch ? 'fixture-b' : id;
      return send({ user: { id: actual, email: profiles[actual].email, emailVerified: true, createdAt: stamp },
        session: { id: `session-${actual}`, token: value, userId: actual, expiresAt: new Date(Date.now() + 86400000).toISOString() } });
    }
    if (path.pathname === '/auth/token') {
      return id && !options.expired ? send({ token: jwt(id) }) : send({ code: 'UNAUTHORIZED' }, 401);
    }
    const bearer = request.headers.authorization?.replace(/^Bearer /, '');
    let subject;
    try {
      const [h, p, s] = bearer.split('.');
      if (createHmac('sha256', signingMaterial).update(`${h}.${p}`).digest('base64url') === s) {
        subject = JSON.parse(Buffer.from(p, 'base64url').toString()).sub;
      }
    } catch { /* malformed fixture bearer is unauthenticated */ }
    if (!profiles[subject]) return send({ code: 'invalid_credential' }, 401);
    if (path.pathname === '/rest/rpc/ensure_profile') {
      if (options.bootstrapFailure) return send({ code: 'P0001', message: options.bootstrapFailure }, 400);
      return send(profiles[subject]);
    }
    if (path.pathname === '/rest/profiles') {
      if (path.searchParams.get('id') !== `eq.${subject}`) return send([]);
      return send(options.missingProfile ? [] : [profiles[options.wrongProfile ? 'fixture-b' : subject]]);
    }
    if (path.pathname === '/rest/credit_entries') {
      if (options.missingProfile) return send([]);
      if (path.searchParams.get('owner_id') !== `eq.${subject}`) return send([]);
      return send([{ id: `SIGNUP#${subject}`, owner_id: options.wrongLedger ? 'fixture-b' : subject,
        delta: 20, reason: 'signup_grant', created_at: stamp }]);
    }
    if (path.pathname === '/rest/cities') return send([{ id: 'fixture-city', name: 'Fixture city', default_zoom: 13, status: 'active' }]);
    if (path.pathname === '/rest/pois') return send([{ id: '11111111-1111-4111-8111-111111111111', city_id: 'fixture-city',
      name: 'Fixture place', name_local: null, category: 'landmark', hook: 'Synthetic catalog fixture.',
      status: options.draftPoi ? 'draft' : 'published', story_draft: 'Must never reach a traveler response' }]);
    return send({ code: 'UNEXPECTED_FIXTURE_ROUTE', path: path.pathname }, 500);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  return { requests, profiles, options, cookie: ['amplifygen3.session_token', 'fixture-a.sig'].join('='), config: { url: base, publishableKey: 'hpk_v1.local',
    appOrigin: 'https://app.example.test', secureCookies: true },
    close: () => new Promise(resolve => server.close(resolve)) };
}
