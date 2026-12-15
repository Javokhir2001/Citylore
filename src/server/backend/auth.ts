import { backendFetch } from './transport.ts';
import type { BackendConfig } from './config.ts';

/** Server-origin auth requests never accept a client-supplied backend URL or key. */
export async function authPost(config: BackendConfig,
  path: 'email-otp/send-verification-otp' | 'sign-in/email-otp' | 'sign-out',
  body: Record<string, unknown>, cookie?: string) {
  const headers: Record<string, string> = { apikey: config.publishableKey,
    origin: new URL(config.url).origin, 'content-type': 'application/json' };
  if (cookie) headers.cookie = cookie;
  return backendFetch(`${config.url}/auth/${path}`, { method: 'POST', headers,
    body: JSON.stringify(body), cache: 'no-store', redirect: 'error' });
}

export function sendCode(config: BackendConfig, email: unknown) {
  return authPost(config, 'email-otp/send-verification-otp', { email, type: 'sign-in' });
}

export const sessionCookieNames = [
  '__Host-amplifygen3.session_token', '__Secure-amplifygen3.session_token', 'amplifygen3.session_token',
] as const;

/** Always expire all supported native names when identity changes or signs out. */
export function expireSessionCookies(headers: Headers, secure: boolean) {
  for (const name of sessionCookieNames) {
    headers.append('set-cookie', `${name}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure || name.startsWith('__') ? '; Secure' : ''}`);
  }
}

/** Strip unrelated app cookies and reject ambiguous duplicate native names. */
export function nativeCookieHeader(request: Request): string {
  const found = new Map<string, string>();
  for (const part of (request.headers.get('cookie') ?? '').split(';')) {
    const pair = part.trim();
    const name = pair.slice(0, pair.indexOf('='));
    if (!sessionCookieNames.some(x => x === name)) continue;
    if (found.has(name)) return '';
    found.set(name, pair);
  }
  return [...found.values()].join('; ');
}

/** Ignore stale clearing headers; keep exactly one live native session cookie. */
export function liveSessionCookie(answer: Response, secure: boolean): string | null {
  const live = [];
  for (const line of answer.headers.getSetCookie()) {
    const [pair = '', ...attributes] = line.split(';');
    const split = pair.indexOf('=');
    const name = pair.slice(0, split).trim();
    const value = pair.slice(split + 1);
    if (!sessionCookieNames.some(x => x === name) || !value) continue;
    if ((!secure && name.startsWith('__')) || value.length > 4096 || !/^[A-Za-z0-9%._~+/=-]+$/.test(value)) return null;
    const age = attributes.find(x => x.trim().toLowerCase().startsWith('max-age='))?.split('=')[1]?.trim();
    if (!age || !/^\d+$/.test(age)) return null;
    const maxAge = Number(age);
    if (!Number.isSafeInteger(maxAge) || maxAge <= 0) continue;
    live.push(`${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.min(maxAge, 7 * 24 * 60 * 60)}${secure ? '; Secure' : ''}`);
  }
  return live.length === 1 ? live[0]! : null;
}
