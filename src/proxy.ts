import { mapProvider } from './server/map-provider.ts';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { createDocumentHeaders, shouldApplyDocumentPolicy } from './server/security-policy.ts';

export function proxy(request: NextRequest) {
  if (!shouldApplyDocumentPolicy(request.nextUrl.pathname, request.headers)) {
    return NextResponse.next();
  }

  const { requestHeaders, responseHeaders } = createDocumentHeaders(
    request.headers,
    process.env.NODE_ENV === 'development',
    request.nextUrl.protocol === 'https:',
    mapProvider(process.env.CITYLORE_MAP_PROVIDER) === 'osm-standard',
  );
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  for (const [key, value] of responseHeaders) response.headers.set(key, value);
  return response;
}

export const config = {
  // Keep extension filtering inside the proxy so HTML paths ending in an
  // asset-like extension cannot bypass CSP. Prefetch headers are not trusted
  // exclusion signals, and RSC navigation receives the same policy treatment.
  matcher: ['/((?!api(?:/|$)|_next/static(?:/|$)|_next/image(?:/|$)).*)'],
};
