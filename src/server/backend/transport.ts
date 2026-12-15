/** Authenticated backend requests must not be cached or forwarded by redirects. */
export function backendFetch(input: RequestInfo | URL, init?: RequestInit, deadlineMs = 8000): Promise<Response> {
  const original = init?.signal ?? (input instanceof Request ? input.signal : null);
  const timeout = AbortSignal.timeout(deadlineMs);
  const signal = original ? AbortSignal.any([original, timeout]) : timeout;
  return fetch(input, { ...init, signal, cache: 'no-store', redirect: 'error' });
}
