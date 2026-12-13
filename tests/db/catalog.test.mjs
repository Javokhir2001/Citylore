import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { testDatabase } from '../../scripts/testing/database.mjs';

// Installing thousands of extension objects per rollback case generates large
// WAL volumes. Share extension fixtures; the separate committed smoke proves
// that the canonical chain itself creates them from a pristine app state.
const fixtureExtensions = [];
before(async () => {
  const client = testDatabase();
  try {
    await client.connect();
    const existing = new Set((await client.query('SELECT extname FROM pg_extension')).rows.map((row) => row.extname));
    for (const extension of ['postgis', 'vector']) {
      if (!existing.has(extension)) {
        await client.query(`CREATE EXTENSION ${extension} WITH SCHEMA public CASCADE`);
        fixtureExtensions.push(extension);
      }
    }
  } finally { await client.end(); }
});
after(async () => {
  const client = testDatabase();
  try {
    await client.connect();
    for (const extension of [...fixtureExtensions].reverse()) {
      await client.query(`DROP EXTENSION ${extension}`);
    }
    await client.query('CHECKPOINT');
  } finally { await client.end(); }
});

async function withCatalog(run) {
  const client = testDatabase();
  try {
    await client.connect();
    await client.query('BEGIN');
    // Synthetic platform roles only. This does not test Amplify auth/JWT mapping.
    for (const role of ['anon', 'authenticated']) {
      const existing = await client.query('SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = $1', [role]);
      if (!existing.rowCount) await client.query(`CREATE ROLE ${role} NOLOGIN NOSUPERUSER NOBYPASSRLS`);
      else assert.deepEqual(existing.rows[0], { rolsuper: false, rolbypassrls: false });
    }
    const directory = new URL('../../migrations/', import.meta.url);
    let names = [];
    try { names = (await readdir(directory)).filter((name) => name.endsWith('.sql')).sort(); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
    assert.ok(names.length, 'canonical catalog migration must exist');
    for (const name of names) {
      assert.match(name, /^\d{14}_[a-z0-9_]+\.sql$/);
      await client.query(await readFile(new URL(name, directory), 'utf8'));
    }
    await run(client);
  } finally {
    try { await client.query('ROLLBACK'); } finally { await client.end(); }
  }
}

test('anonymous readers see published catalog items but not drafts', async () => {
  await withCatalog(async (client) => {
    await client.query(`INSERT INTO public.pois (slug, name, city_slug, location, published_at)
      VALUES ('published-fixture', 'Synthetic published landmark', 'tashkent',
        public.ST_GeogFromText('SRID=4326;POINT(69.24 41.3)'), '2000-01-01'),
      ('draft-fixture', 'Synthetic private draft', 'tashkent',
        public.ST_GeogFromText('SRID=4326;POINT(69.24 41.3)'), NULL)`);
    await client.query('SET LOCAL ROLE anon');
    const role = await client.query('SELECT current_user AS role');
    assert.equal(role.rows[0].role, 'anon');
    assert.deepEqual((await client.query('SELECT slug FROM public.pois ORDER BY slug')).rows,
      [{ slug: 'published-fixture' }]);
  });
});

test('nearby lookup returns only published in-radius POIs, ordered by distance', async () => {
  await withCatalog(async (client) => {
    await client.query(`INSERT INTO public.pois (slug, name, city_slug, location, published_at)
      VALUES
      ('center', 'Synthetic center', 'tashkent', public.ST_GeogFromText('SRID=4326;POINT(69.240 41.300)'), '2000-01-01'),
      ('nearby', 'Synthetic nearby', 'tashkent', public.ST_GeogFromText('SRID=4326;POINT(69.241 41.300)'), '2000-01-01'),
      ('far', 'Synthetic distant', 'tashkent', public.ST_GeogFromText('SRID=4326;POINT(70.0 41.300)'), '2000-01-01'),
      ('hidden', 'Synthetic draft', 'tashkent', public.ST_GeogFromText('SRID=4326;POINT(69.240 41.300)'), NULL)`);
    await client.query('SET LOCAL ROLE anon');
    const result = await client.query('SELECT * FROM public.nearby_pois($1,$2,$3,$4)', [41.3, 69.24, 1000, 20]);
    assert.deepEqual(result.rows.map((row) => row.slug), ['center', 'nearby']);
    assert.equal(result.rows[0].distance_m, 0);
    assert.ok(result.rows[1].distance_m > 50 && result.rows[1].distance_m < 100);
    const limited = await client.query('SELECT * FROM public.nearby_pois($1,$2,$3,$4)', [41.3, 69.24, 1000, 1]);
    assert.deepEqual(limited.rows.map((row) => row.slug), ['center']);
  });
});

for (const args of [
  [91, 69.24, 1000, 20], [41.3, 181, 1000, 20],
  ['NaN', 69.24, 1000, 20], [41.3, 'Infinity', 1000, 20],
  [null, 69.24, 1000, 20], [41.3, 69.24, null, 20],
  [41.3, 69.24, 0, 20], [41.3, 69.24, 5001, 20],
  [41.3, 69.24, 1000, 0], [41.3, 69.24, 1000, 51],
  [41.3, 69.24, 1000, null],
]) {
  test(`database RPC rejects invalid query ${JSON.stringify(args)}`, async () => {
    await withCatalog(async (client) => {
      await client.query('SET LOCAL ROLE anon');
      await assert.rejects(
        client.query('SELECT * FROM public.nearby_pois($1,$2,$3,$4)', args),
        (error) => error.code === '22023',
      );
    });
  });
}

for (const role of ['anon', 'authenticated']) {
  test(`${role} cannot read scheduled/unpublished rows`, async () => {
    await withCatalog(async (client) => {
      await client.query(`INSERT INTO public.pois (slug, name, city_slug, location, published_at)
        VALUES ('scheduled', 'Synthetic future landmark', 'tashkent',
          public.ST_GeogFromText('SRID=4326;POINT(69.24 41.3)'), '9999-01-01')`);
      await client.query(`SET LOCAL ROLE ${role}`);
      assert.equal((await client.query('SELECT * FROM public.pois')).rowCount, 0);
    });
  });
  for (const sql of [
    "INSERT INTO public.pois (slug,name,city_slug,location) VALUES ('forged','Forged','tashkent',public.ST_GeogFromText('SRID=4326;POINT(69.24 41.3)'))",
    "UPDATE public.pois SET name = 'Forged'",
    'DELETE FROM public.pois',
  ]) {
    test(`${role} cannot ${sql.split(' ')[0]} catalog rows`, async () => {
      await withCatalog(async (client) => {
        await client.query(`SET LOCAL ROLE ${role}`);
        await assert.rejects(client.query(sql), (error) => error.code === '42501');
      });
    });
  }
}

test('nearby RPC preserves caller RLS and does not grant PUBLIC execution', async () => {
  await withCatalog(async (client) => {
    const metadata = await client.query(`SELECT prosecdef, proconfig
      FROM pg_proc WHERE oid = 'public.nearby_pois(double precision,double precision,integer,integer)'::regprocedure`);
    assert.equal(metadata.rows[0].prosecdef, false);
    assert.ok(metadata.rows[0].proconfig.includes('search_path=""'));
    await client.query('CREATE ROLE citylore_no_access NOLOGIN NOSUPERUSER NOBYPASSRLS');
    await client.query('GRANT USAGE ON SCHEMA public TO citylore_no_access');
    const privilege = await client.query(`SELECT has_function_privilege('citylore_no_access',
      'public.nearby_pois(double precision,double precision,integer,integer)', 'EXECUTE') AS allowed`);
    assert.equal(privilege.rows[0].allowed, false);
    await client.query('SET LOCAL ROLE citylore_no_access');
    await assert.rejects(client.query('SELECT * FROM public.nearby_pois(41.3,69.24,1000,20)'),
      (error) => error.code === '42501' && error.message.includes('function nearby_pois'));
  });
});
