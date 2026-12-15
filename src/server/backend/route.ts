import { backendRequest } from './api.ts';
import type { BackendAction } from './api.ts';

export function backendRoute(action: BackendAction) {
  return (request: Request): Promise<Response> => backendRequest(request, action);
}
