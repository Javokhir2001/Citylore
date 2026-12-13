// Serial, test-only committed migration smoke. Refuses non-pristine app state.
// Never use this script against an app/production database.
import assert from 'node:assert/strict';
import { readdir, readFile, mkdir, writeFile } from 'node:fs/promises';
import { testDatabase } from './database.mjs';

const roles = ['anon', 'authenticated'];
const admin = testDatabase();
let cleanupAllowed = false;
const createdRoles = [];
let originalExtensions = new Set();
let evidence;
try {
  await admin.connect();
  assert.equal((await admin.query("SELECT pg_try_advisory_lock(hashtext('citylore_committed_smoke')) AS locked")).rows[0].locked, true,
    'another committed smoke is running');
  assert.equal((await admin.query("SELECT to_regclass('public.pois') IS NULL AS pristine")).rows[0].pristine, true,
    'refusing to overwrite an existing application table');
  assert.equal((await admin.query("SELECT to_regprocedure('public.nearby_pois(double precision,double precision,integer,integer)') IS NULL AS pristine")).rows[0].pristine, true);
  assert.equal((await admin.query('SELECT 1 FROM pg_roles WHERE rolname = ANY($1)', [roles])).rowCount, 0,
    'this smoke requires its synthetic platform roles to be absent');
  originalExtensions = new Set((await admin.query('SELECT extname FROM pg_extension')).rows.map((r) => r.extname));
  cleanupAllowed = true;
  for (const role of roles) {
    await admin.query(`CREATE ROLE ${role} NOLOGIN NOSUPERUSER NOBYPASSRLS`);
    createdRoles.push(role);
  }
  const directory = new URL('../../migrations/', import.meta.url);
  const names = (await readdir(directory)).filter((name) => name.endsWith('.sql')).sort();
  assert.ok(names.length);
  for (const name of names) {
    assert.match(name, /^\d{14}_[a-z0-9_]+\.sql$/);
    await admin.query('BEGIN');
    try {
      await admin.query(await readFile(new URL(name, directory), 'utf8'));
      await admin.query('COMMIT');
    } catch (error) {
      await admin.query('ROLLBACK');
      throw error;
    }
  }
  await admin.query(`INSERT INTO public.pois (slug,name,city_slug,location,published_at)
    VALUES ('committed-fixture','Synthetic committed fixture','tashkent',
      public.ST_GeogFromText('SRID=4326;POINT(69.24 41.3)'), '2000-01-01')`);
  const reader = testDatabase();
  try {
    await reader.connect();
    await reader.query('SET ROLE anon');
    const result = await reader.query('SELECT slug FROM public.nearby_pois(41.3,69.24,1000,20)');
    assert.deepEqual(result.rows, [{ slug: 'committed-fixture' }]);
  } finally {
    await reader.end();
  }
  evidence = { committedMigrationSmoke: 'passed', appliedInSeparateTransactions: names,
    freshConnectionRestrictedRoleRead: 'passed' };
} finally {
  try {
    if (cleanupAllowed) {
      await admin.query('BEGIN');
      try {
        // Exact objects only; no schema/database DROP CASCADE or global resets.
        await admin.query('DROP FUNCTION IF EXISTS public.nearby_pois(double precision,double precision,integer,integer)');
        await admin.query('DROP TABLE IF EXISTS public.pois');
        for (const extension of ['vector', 'postgis']) {
          if (!originalExtensions.has(extension)) await admin.query(`DROP EXTENSION IF EXISTS ${extension}`);
        }
        for (const role of createdRoles) {
          await admin.query(`REVOKE USAGE ON SCHEMA public FROM ${role}`);
          await admin.query(`DROP ROLE ${role}`);
        }
        await admin.query('COMMIT');
      } catch (error) {
        await admin.query('ROLLBACK');
        throw error;
      }
    }
  } finally {
    await admin.end();
  }
}
const report = JSON.stringify({ ...evidence, cleanup: 'passed' }, null, 2);
await mkdir(new URL('../../artifacts/test-results/', import.meta.url), { recursive: true });
await writeFile(new URL('../../artifacts/test-results/committed-migrations.json', import.meta.url), report + '\n');
console.log(report);
