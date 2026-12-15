import { createClient, parseBearerToken } from '@aws-amplifygen3/backend-client-js';
import { createServerAuth, getSessionCookie } from '@aws-amplifygen3/auth-js/server';

import { backendFetch } from './transport.ts';
import type { BackendConfig } from './config.ts';

/** Cookie presence is only a fast rejection; both reads below contact managed auth. */
export async function readSession(request: Request, config: BackendConfig) {
  const options = { baseUrl: `${config.url}/auth`, publishableKey: config.publishableKey,
    headers: request.headers, secureCookies: config.secureCookies, fetch: backendFetch };
  if (!getSessionCookie(request.headers, options)) return null;
  const auth = createServerAuth(options);
  const [{ data: sessionData, error: sessionError }, { data: userData, error: userError }] =
    await Promise.all([auth.getSession(), auth.getUser()]);
  if ([sessionError, userError].some(error => error && ![400, 401, 403].includes(error.status ?? 0))) {
    throw new Error('BACKEND_UNAVAILABLE');
  }
  const session = sessionData.session;
  const user = userData.user;
  if (sessionError || userError || !session || !user || session.user.id !== user.id) return null;
  // Consistency only, not signature validation: the token came from managed auth.
  if (parseBearerToken(session.access_token).claims.sub !== user.id) return null;
  const client = createClient(config.url, config.publishableKey, {
    webTokenProvider: () => session.access_token,
    global: { fetch: backendFetch }, db: { timeout: 8000, retry: false },
  });
  return { user: { id: user.id, email: user.email ?? null }, client };
}
