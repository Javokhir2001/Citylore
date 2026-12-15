import { backendConfig } from './config.ts';
import type { BackendConfig } from './config.ts';
import { readInput } from './input.ts';
import { readSession } from './session.ts';
import { authPost, sendCode, liveSessionCookie, nativeCookieHeader, expireSessionCookies } from './auth.ts';

export type BackendAction = 'session' | 'catalog' | 'otp' | 'verify' | 'logout' | 'bootstrap';

async function configuredRequest(
  request: Request,
  action: BackendAction,
  config: BackendConfig | null = backendConfig(),
): Promise<Response> {
  const headers: Record<string, string> = { 'cache-control': 'private, no-store', vary: 'Cookie' };
  if (!config && action === 'logout' && request.method === 'POST' &&
      request.headers.get('origin') === new URL(request.url).origin && request.headers.get('sec-fetch-site') !== 'cross-site') {
    const expired = new Headers(headers);
    expireSessionCookies(expired, new URL(request.url).protocol === 'https:');
    return Response.json({ signedOut: true, revoked: false }, { headers: expired });
  }
  if (!config) return Response.json({ error: { code: 'NOT_CONFIGURED' } }, { status: 503, headers });
  const method = action === 'session' || action === 'catalog' ? 'GET' : 'POST';
  if (request.method !== method) {
    return Response.json({ error: { code: 'METHOD_NOT_ALLOWED' } }, { status: 405, headers: { ...headers, allow: method } });
  }
  if (request.method !== 'GET' && (request.headers.get('origin') !== config.appOrigin ||
      request.headers.get('sec-fetch-site') === 'cross-site')) {
    return Response.json({ error: { code: 'FORBIDDEN' } }, { status: 403, headers });
  }
  if (action === 'otp' || action === 'verify') {
    const input = await readInput(request);
    if (request.headers.get('content-type')?.split(';')[0]?.trim() !== 'application/json' ||
        !input || typeof input !== 'object' || Array.isArray(input) ||
        Object.keys(input).some(key => !['email', ...(action === 'verify' ? ['code'] : [])].includes(key)) ||
        (action === 'verify' && (typeof input.code !== 'string' || !/^\d{6}$/.test(input.code))) ||
        typeof input.email !== 'string' || input.email.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) {
      return Response.json({ error: { code: 'INVALID_INPUT' } }, { status: 400, headers });
    }
    if (action === 'verify') {
      const answer = await authPost(config, 'sign-in/email-otp', { email: input.email, otp: input.code });
      if (!answer.ok) {
        const status = answer.status === 429 ? 429 : [400, 401].includes(answer.status) ? 400 : 503;
        const code = status === 429 ? 'RATE_LIMITED' : status === 400 ? 'INVALID_CODE' : 'BACKEND_UNAVAILABLE';
        return Response.json({ error: { code } }, { status, headers });
      }
      const cookie = liveSessionCookie(answer, config.secureCookies);
      if (!cookie) return Response.json({ error: { code: 'BACKEND_UNAVAILABLE' } }, { status: 503, headers });
      const session = await readSession(new Request(request.url, { headers: { cookie: cookie.split(';')[0]! } }), config);
      if (!session) return Response.json({ error: { code: 'UNAUTHENTICATED' } }, { status: 401, headers });
      const sessionHeaders = new Headers(headers);
      expireSessionCookies(sessionHeaders, config.secureCookies);
      sessionHeaders.append('set-cookie', cookie);
      const profile = await session.client.rpc('ensure_profile', {});
      if (profile.error?.message === 'ACCOUNT_DELETING') {
        const denied = new Headers(headers);
        expireSessionCookies(denied, config.secureCookies);
        return Response.json({ error: { code: 'ACCOUNT_DELETING' } }, { status: 409, headers: denied });
      }
      if (profile.error || !profile.data || profile.data.id !== session.user.id) {
        return Response.json({ error: { code: 'PROFILE_UNAVAILABLE' } }, { status: 503, headers: sessionHeaders });
      }
      return Response.json({ authenticated: true }, { headers: sessionHeaders });
    }
    const answer = await sendCode(config, input.email);
    if (!answer.ok) return Response.json({ error: { code: answer.status === 429 ? 'RATE_LIMITED' : 'BACKEND_UNAVAILABLE' } },
      { status: answer.status === 429 ? 429 : 503, headers });
    return Response.json({ sent: true }, { headers });
  }
  if (action === 'logout') {
    const cookie = nativeCookieHeader(request);
    let revoked = !cookie;
    if (cookie) {
      try { revoked = (await authPost(config, 'sign-out', {}, cookie)).ok; } catch { revoked = false; }
    }
    const output = new Headers(headers);
    expireSessionCookies(output, config.secureCookies);
    return Response.json({ signedOut: true, revoked }, { headers: output });
  }
  const context = await readSession(request, config);
  if (!context) {
    return Response.json({ error: { code: 'UNAUTHENTICATED' } }, { status: 401, headers });
  }
  if (action === 'catalog') {
    const [cities, pois] = await Promise.all([
      context.client.from('cities').select('id,name,default_zoom,status').eq('status', 'active').order('id').limit(20),
      context.client.from('pois').select('id,city_id,name,name_local,category,hook,status')
        .eq('status', 'published').order('id').limit(100),
    ]);
    if (cities.error || pois.error || !Array.isArray(cities.data) || !Array.isArray(pois.data) ||
        cities.data.some((city: { status: string }) => !city || city.status !== 'active') ||
        pois.data.some((poi: { status: string }) => !poi || poi.status !== 'published')) {
      return Response.json({ error: { code: 'DATA_UNAVAILABLE' } }, { status: 503, headers });
    }
    return Response.json({
      cities: cities.data.map(({ id, name, default_zoom }) => ({ id, name, default_zoom })),
      pois: pois.data.map(({ id, city_id, name, name_local, category, hook }) => ({ id, city_id, name, name_local, category, hook })),
    }, { headers });
  }
  if (action === 'bootstrap') {
    const result = await context.client.rpc('ensure_profile', {});
    if (result.error?.message === 'ACCOUNT_DELETING') {
      return Response.json({ error: { code: 'ACCOUNT_DELETING' } }, { status: 409, headers });
    }
    if (result.error || !result.data || result.data.id !== context.user.id) {
      return Response.json({ error: { code: 'PROFILE_UNAVAILABLE' } }, { status: 503, headers });
    }
    return Response.json({ profile: result.data }, { headers });
  }
  if (action === 'session') {
    const [{ data: profile, error: profileError }, { data: ledger, error: ledgerError }] = await Promise.all([
      context.client.from('profiles').select('id,email,display_name,language,role,credit_balance,created_at,updated_at')
        .eq('id', context.user.id).maybeSingle(),
      context.client.from('credit_entries').select('id,owner_id,delta,reason,created_at')
        .eq('owner_id', context.user.id).order('created_at', { ascending: false }).order('id').limit(20),
    ]);
    if (profileError || ledgerError || (profile && profile.id !== context.user.id) ||
        !Array.isArray(ledger) || ledger.some((row: { owner_id: unknown }) => !row || row.owner_id !== context.user.id)) return Response.json({ error: { code: 'DATA_UNAVAILABLE' } }, { status: 503, headers });
    return Response.json({ user: context.user, profile, ledger }, { headers });
  }
  return Response.json({ error: { code: 'UNAUTHENTICATED' } }, { status: 401, headers });
}

/** Keep transport failures and unexpected upstream shapes out of API responses. */
export async function backendRequest(request: Request, action: BackendAction,
  config: BackendConfig | null = backendConfig()): Promise<Response> {
  try {
    const response = await configuredRequest(request, action, config);
    // Stale reads and setup retries must never erase a newer login or reinstall
    // the previous user's cookie. Only explicit sign-in/sign-out change identity.
    if (action !== 'verify' && action !== 'logout') response.headers.delete('set-cookie');
    return response;
  } catch {
    return Response.json({ error: { code: 'BACKEND_UNAVAILABLE' } }, {
      status: 503, headers: { 'cache-control': 'private, no-store' },
    });
  }
}
