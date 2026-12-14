const message = 'Set TEST_DATABASE_URL to a PostgreSQL database whose name ends in _test';

/** Explicit opt-in and a test-name guard; never echo credentials on errors. */
export function testConnectionString(environment = process.env) {
  const value = environment.TEST_DATABASE_URL;
  try {
    if (typeof value !== 'string' || !value) throw new Error();
    const url = new URL(value);
    const database = decodeURIComponent(url.pathname.slice(1));
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname ||
        !database.endsWith('_test') || database.includes('/')) throw new Error();
    return value;
  } catch {
    throw new Error(message);
  }
}
