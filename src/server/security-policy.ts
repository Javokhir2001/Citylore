export const staticSecurityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(self), geolocation=(self), microphone=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000' },
];

export function shouldApplyDocumentPolicy(pathname: string, headers: Headers) {
  if (/^\/api(?:\/|$)/.test(pathname) || /^\/_next\/(?:static|image)(?:\/|$)/.test(pathname)) {
    return false;
  }

  // Never let a filename-looking application route or a prefetch hint bypass
  // document protection. Only known asset extensions on non-document requests
  // are skipped; arbitrary dotted slugs still receive a policy.
  const isDocument = headers.get('accept')?.toLowerCase().includes('text/html')
    || headers.get('sec-fetch-dest') === 'document'
    || headers.get('rsc') === '1';
  if (isDocument) return true;
  return !/\.(?:svg|ico|png|jpe?g|gif|webp|avif|css|m?js|woff2?|ttf|eot)$/i.test(pathname);
}

export function createDocumentHeaders(incoming: Headers, isDevelopment: boolean, isHttps = true, osmEnabled: boolean | import('../lib/map-renderer').MapProvider = false) {
  const { nonce, contentSecurityPolicy } = createDocumentPolicy(isDevelopment, isHttps, osmEnabled);
  const requestHeaders = new Headers(incoming);
  requestHeaders.set('x-nonce', nonce);
  // Next extracts this nonce before rendering framework scripts and styles.
  requestHeaders.set('Content-Security-Policy', contentSecurityPolicy);

  const responseHeaders = new Headers();
  for (const { key, value } of staticSecurityHeaders) responseHeaders.set(key, value);
  responseHeaders.set('Content-Security-Policy', contentSecurityPolicy);
  // A document and its nonce-bearing policy must never be cached separately.
  responseHeaders.set('Cache-Control', 'private, no-store');
  return { requestHeaders, responseHeaders };
}

export function createDocumentPolicy(isDevelopment: boolean, isHttps = true, osmEnabled: boolean | import('../lib/map-renderer').MapProvider = false) {
  // 256 bits from Web Crypto, never derived from client-controlled headers.
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64');
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDevelopment ? " 'unsafe-eval'" : ''}`,
    `style-src 'self' 'nonce-${nonce}'`,
    "worker-src 'self'",
    // Raster refresh uses fetch for cache metadata, not an external <img>.
    // Apply consistently across app documents: client navigation retains CSP.
    `connect-src 'self'${osmEnabled === 'linen-vector' ? ' https://tiles.openfreemap.org' : osmEnabled === true || osmEnabled === 'osm-standard' ? ' https://tile.openstreetmap.org' : ''}`,
    "img-src 'self'",
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(!isDevelopment && isHttps ? ['upgrade-insecure-requests'] : []),
  ];
  return { nonce, contentSecurityPolicy: `${directives.join('; ')};` };
}
