import { backendConfig } from '../backend/config.ts';
import type { BackendConfig } from '../backend/config.ts';
import { createClient } from '@aws-amplifygen3/backend-client-js';
import { backendFetch } from '../backend/transport.ts';
import { mapResponse, mapDetailResponse } from './service.ts';

export async function mapRequest(request: Request, detail = false, config: BackendConfig | null = backendConfig()) {
  const headers = { 'cache-control': 'private, no-store', vary: 'Cookie' };
  if (!config) return Response.json({ error: { code: 'NOT_CONFIGURED' } }, { status: 503, headers });
  // Deliberately independent of browser identity: publishable key only,
  // no user JWT, cookie forwarding, AWS credentials or service-role fallback.
  const client = createClient(config.url, config.publishableKey, {
    auth: { authMode: 'token', sessionStore: 'memory', crossTabSync: false },
    global: { fetch: backendFetch }, db: { timeout: 8000, retry: false },
  });
  return (detail ? mapDetailResponse : mapResponse)(request, async () => ({ client }));
}
