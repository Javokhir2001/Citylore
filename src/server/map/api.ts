import { backendConfig } from '../backend/config.ts';
import type { BackendConfig } from '../backend/config.ts';
import { readSession } from '../backend/session.ts';
import { mapResponse, mapDetailResponse } from './service.ts';

export async function mapRequest(request: Request, detail = false, config: BackendConfig | null = backendConfig()) {
  const headers = { 'cache-control': 'private, no-store', vary: 'Cookie' };
  if (!config) return Response.json({ error: { code: 'NOT_CONFIGURED' } }, { status: 503, headers });
  return (detail ? mapDetailResponse : mapResponse)(request, () => readSession(request, config));
}
