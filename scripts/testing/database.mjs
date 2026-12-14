// Test-only driver. This is not the production application data adapter.
import pg from 'pg';
import { testConnectionString } from './config.mjs';

export function testDatabase() {
  return new pg.Client({
    connectionString: testConnectionString(),
    connectionTimeoutMillis: 5000,
    statement_timeout: 10000,
    lock_timeout: 3000,
  });
}
