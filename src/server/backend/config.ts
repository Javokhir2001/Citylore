export type BackendConfig = {
  url: string;
  publishableKey: string;
  appOrigin: string;
  secureCookies: boolean;
};

/** Missing configuration never falls back to a fake identity or backend. */
export function backendConfig(env: Record<string, string | undefined> = process.env): BackendConfig | null {
  const url = env.AMPLIFY_BACKEND_URL;
  const publishableKey = env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
  const appOrigin = env.CITYLORE_APP_ORIGIN;
  if (!url || !publishableKey || !appOrigin) return null;
  try {
    const backend = new URL(url);
    const app = new URL(appOrigin);
    const local = backend.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(backend.hostname);
    if ((!local && backend.protocol !== 'https:') ||
        (app.protocol !== 'https:' && !(local && app.protocol === 'http:')) ||
        backend.username || backend.password || backend.search || backend.hash ||
        app.username || app.password || app.search || app.hash || app.pathname !== '/' ||
        publishableKey !== publishableKey.trim() || /[\r\n]/.test(publishableKey) || publishableKey.length > 4096) return null;
    return { url: backend.href.replace(/\/$/, ''), publishableKey,
      appOrigin: app.origin, secureCookies: app.protocol === 'https:' };
  } catch {
    return null;
  }
}
