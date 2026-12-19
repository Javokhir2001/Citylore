/** Navigation links only, never server-fetched. Shared by every curated-source view. */
export function publicSourceUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    // Reject credentials, non-default ports, IPs (including decimal forms), and
    // private/special-use names. This is a navigation policy, not DNS validation.
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
        !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host) ||
        /(?:^|\.)(?:localhost|local|internal|test|invalid|example|onion)$/.test(host)) return null;
    return url.href;
  } catch { return null; }
}
