// Real PostgreSQL regression for the managed extension ownership boundary.
// The platform installs extensions as a different owner; public app-table
// hardening must never include extension-owned relations. The sweep below is a
// test model, not a claim about the managed service's internal implementation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { testDatabase } from '../../scripts/testing/database.mjs';

test('catalog migrates without touching platform-owned PostGIS tables in public', async () => {
  const admin = testDatabase();
  await admin.connect();
  try {
    await admin.query('BEGIN');
    assert.equal((await admin.query("SELECT to_regclass('public.cities') IS NULL AS clean")).rows[0].clean, true);
    assert.equal((await admin.query("SELECT count(*)::int AS n FROM pg_extension WHERE extname IN ('postgis','vector')")).rows[0].n, 0);
    for (const role of ['catalog_migration_fixture','anon','authenticated','service_role']) {
      // Roles are cluster-wide: another isolated test database can legitimately
      // have created them. Verify their security properties, not their absence.
      const existing=await admin.query('SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname=$1',[role]);
      if(existing.rowCount)assert.deepEqual(existing.rows[0],{rolsuper:false,rolbypassrls:false});
      else await admin.query(`CREATE ROLE ${role} NOLOGIN NOSUPERUSER NOBYPASSRLS`);
    }
    await admin.query('CREATE SCHEMA IF NOT EXISTS extensions');
    await admin.query('GRANT USAGE ON SCHEMA extensions TO catalog_migration_fixture,anon,authenticated,service_role');
    await admin.query('GRANT USAGE,CREATE ON SCHEMA public TO catalog_migration_fixture');
    const dbGrant = (await admin.query("SELECT format('GRANT CREATE ON DATABASE %I TO catalog_migration_fixture', current_database()) AS sql")).rows[0].sql;
    await admin.query(dbGrant);
    const catalog = await readFile(new URL('../../migrations/20261213173644_create_poi_catalog.sql', import.meta.url), 'utf8');
    // Model delegated extension installation: extension objects belong to the
    // platform owner, never to the application migration role.
    for (const name of ['postgis','vector']) {
      const match = catalog.match(new RegExp(`CREATE EXTENSION IF NOT EXISTS "${name}" WITH SCHEMA (public|extensions) CASCADE;`));
      assert.ok(match, `explicit supported namespace required for ${name}`);
      await admin.query(`CREATE EXTENSION "${name}" WITH SCHEMA ${match[1]} CASCADE`);
    }
    await admin.query('SET LOCAL ROLE catalog_migration_fixture');
    await admin.query(catalog);
    await admin.query(await readFile(new URL('../../migrations/20261213174029_nearby_poi_lookup.sql', import.meta.url), 'utf8'));
    // Mirror the ownership requirement for any public schema RLS hardening.
    await admin.query(`DO $$ DECLARE relation record; BEGIN
      FOR relation IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='public' AND c.relkind='r' ORDER BY c.relname LOOP
        EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', relation.relname);
      END LOOP;
    END $$`);
    const owner = await admin.query(`SELECT n.nspname, pg_get_userbyid(c.relowner) AS owner
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE c.relname='spatial_ref_sys'`);
    assert.deepEqual(owner.rows.map(r => r.nspname), ['extensions']);
    assert.notEqual(owner.rows[0].owner, 'catalog_migration_fixture');
    await admin.query("INSERT INTO public.cities(id,name,center) VALUES('fixture','Synthetic',extensions.ST_GeogFromText('SRID=4326;POINT(69.24 41.3)'))");
    const nearby = await admin.query('SELECT * FROM public.nearby_pois(41.3,69.24)');
    assert.equal(nearby.rowCount, 0);
  } finally {
    await admin.query('ROLLBACK');
    await admin.end();
  }
});
