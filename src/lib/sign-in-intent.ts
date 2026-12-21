// Accept canonical application paths, not arbitrary same-origin or external URLs.
// Validate raw text before URL parsing can normalize controls or backslashes.
export function safeReturnPath(value: unknown): string {
  if (typeof value !== 'string' || value.length > 160) return '/map';
  if (value === '/map' || value === '/chat' || value === '/chat?new=1') return value;
  if (/^\/chat\?(?:poi|conversation)=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value) && !/[\r\n]/.test(value)) return value;
  return '/map';
}
export function signInHref(intent: string): string {
  return '/login?returnTo=' + encodeURIComponent(safeReturnPath(intent));
}
