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
    await client.query(await readFile(new URL('../fixtures/catalog.sql', import.meta.url), 'utf8'));
    await run(client);
  } finally {
    try { await client.query('ROLLBACK'); } finally { await client.end(); }
  }
}

test('catalog schema preserves the approved city, content, status and version model', async () => {
  await withCatalog(async (client) => {
    const columns = (await client.query(`SELECT column_name FROM information_schema.columns
      WHERE table_schema='public' AND table_name='pois' ORDER BY column_name`)).rows.map((row) => row.column_name);
    assert.deepEqual(columns, ['id','city_id','name','name_local','category','location','hook','story',
      'story_draft','facts','sources','story_only','hero_photo_key','status','version','created_at','updated_at'].sort());
    const relation = await client.query(`SELECT confrelid::regclass::text AS referenced_table
      FROM pg_constraint WHERE conrelid='public.pois'::regclass AND contype='f'`);
    assert.ok(relation.rows.some((row) => row.referenced_table === 'cities'));
    assert.equal((await client.query("SELECT to_regclass('public.poi_photos') IS NOT NULL AS present")).rows[0].present, true);
  });
});

test('anonymous access is deferred: catalog SELECT and nearby RPC are denied', async () => {
  await withCatalog(async (client) => {
    const privileges = await client.query(`SELECT
      has_any_column_privilege('anon','public.pois','SELECT') AS catalog_read,
      has_function_privilege('anon','public.nearby_pois(double precision,double precision,integer,integer)','EXECUTE') AS nearby_execute`);
    assert.deepEqual(privileges.rows[0], { catalog_read: false, nearby_execute: false });
    await client.query('SET LOCAL ROLE anon');
    await assert.rejects(client.query('SELECT id FROM public.pois'), (error) => error.code === '42501');
  });
});

test('anonymous callers cannot execute the nearby RPC', async () => {
  await withCatalog(async (client) => {
    await client.query('SET LOCAL ROLE anon');
    await assert.rejects(client.query('SELECT * FROM public.nearby_pois(41.3,69.24,1000,20)'),
      (error) => error.code === '42501');
  });
});

test('authenticated readers see only published POIs and active cities', async () => {
  await withCatalog(async (client) => {
    await client.query('SET LOCAL ROLE authenticated');
    assert.deepEqual((await client.query('SELECT name FROM public.pois ORDER BY name')).rows,
      [{ name: 'Center' }, { name: 'Far' }, { name: 'Nearby' }]);
    assert.deepEqual((await client.query('SELECT id FROM public.cities ORDER BY id')).rows, [{ id: 'test-city' }]);
  });
});

for (const sql of ['SELECT story_draft FROM public.pois', 'SELECT * FROM public.pois',
  'SELECT id FROM public.poi_photos']) {
  test(`traveler cannot read private content: ${sql}`, async () => {
    await withCatalog(async (client) => {
      await client.query('SET LOCAL ROLE authenticated');
      await assert.rejects(client.query(sql), (error) => error.code === '42501');
    });
  });
}

test('nearby lookup preserves published-only RLS, geographic order and limit', async () => {
  await withCatalog(async (client) => {
    await client.query('SET LOCAL ROLE authenticated');
    const result = await client.query('SELECT * FROM public.nearby_pois($1,$2,$3,$4)', [41.3,69.24,1000,20]);
    assert.deepEqual(result.rows.map((row) => row.name), ['Center','Nearby']);
    assert.equal(result.rows[0].city_id, 'test-city');
    assert.equal(result.rows[0].distance_m, 0);
    assert.ok(result.rows[1].distance_m > 50 && result.rows[1].distance_m < 100);
    assert.ok(result.rows.every((row) => !Object.hasOwn(row, 'story_draft')));
    const limited = await client.query('SELECT * FROM public.nearby_pois($1,$2,$3,$4)', [41.3,69.24,1000,1]);
    assert.deepEqual(limited.rows.map((row) => row.name), ['Center']);
  });
});

test('equal-distance results use UUID tie breaking and SQL defaults', async () => {
  await withCatalog(async (client) => {
    await client.query(`INSERT INTO public.pois (id,city_id,name,category,location,hook,story,status)
      VALUES ('00000000-0000-4000-8000-000000000009','test-city','Tied','other',
        public.ST_GeogFromText('SRID=4326;POINT(69.24 41.3)'),'Synthetic','Synthetic','published')`);
    await client.query('SET LOCAL ROLE authenticated');
    const result = await client.query('SELECT name FROM public.nearby_pois(41.3,69.24)');
    assert.deepEqual(result.rows.map((row) => row.name), ['Center','Tied','Nearby']);
  });
});

for (const args of [[91,69.24,1000,20],[41.3,181,1000,20],['NaN',69.24,1000,20],
  [41.3,'Infinity',1000,20],[null,69.24,1000,20],[41.3,69.24,null,20],
  [41.3,69.24,0,20],[41.3,69.24,5001,20],[41.3,69.24,1000,0],
  [41.3,69.24,1000,51],[41.3,69.24,1000,null]]) {
  test(`database RPC rejects invalid query ${JSON.stringify(args)}`, async () => {
    await withCatalog(async (client) => {
      await client.query('SET LOCAL ROLE authenticated');
      await assert.rejects(client.query('SELECT * FROM public.nearby_pois($1,$2,$3,$4)', args),
        (error) => error.code === '22023');
    });
  });
}

for (const role of ['anon','authenticated']) {
  for (const sql of ["INSERT INTO public.cities (id,name,center) VALUES ('forged','Forged',public.ST_GeogFromText('SRID=4326;POINT(69.24 41.3)'))",
    "UPDATE public.pois SET name='Forged'", 'DELETE FROM public.pois']) {
    test(`${role} cannot ${sql.split(' ')[0]} catalog data`, async () => {
      await withCatalog(async (client) => {
        await client.query(`SET LOCAL ROLE ${role}`);
        await assert.rejects(client.query(sql), (error) => error.code === '42501');
      });
    });
  }
}

test('POIs require an existing city foreign key', async () => {
  await withCatalog(async (client) => {
    await assert.rejects(client.query("UPDATE public.pois SET city_id='missing-city'"),
      (error) => error.code === '23503');
  });
});

test('publication is draft/published, not timestamp scheduling', async () => {
  await withCatalog(async (client) => {
    await assert.rejects(client.query("UPDATE public.pois SET status='scheduled'"),
      (error) => error.code === '23514');
  });
});

test('a new POI defaults to draft and version one', async () => {
  await withCatalog(async (client) => {
    const result = await client.query(`INSERT INTO public.pois (city_id,name,category,location,hook,story)
      VALUES ('test-city','Synthetic new POI','other',public.ST_GeogFromText('SRID=4326;POINT(69.24 41.3)'),'', '')
      RETURNING status,version,facts,sources,story_only`);
    assert.deepEqual(result.rows[0], { status:'draft',version:1,facts:[],sources:[],story_only:false });
  });
});

test('version-qualified writes reject a stale version and touch updated_at', async () => {
  await withCatalog(async (client) => {
    const id = '00000000-0000-4000-8000-000000000001';
    const first = await client.query(`UPDATE public.pois SET version=version+1,updated_at='2000-01-01'
      WHERE id=$1 AND version=1 RETURNING version,updated_at`, [id]);
    assert.equal(first.rows[0].version, 2);
    assert.ok(first.rows[0].updated_at > new Date('2000-01-01'));
    assert.equal((await client.query('UPDATE public.pois SET version=version+1 WHERE id=$1 AND version=1', [id])).rowCount, 0);
  });
});

test('photo readiness requires an embedding and its model identity', async () => {
  await withCatalog(async (client) => {
    await assert.rejects(client.query(`INSERT INTO public.poi_photos (poi_id,s3_key,status)
      VALUES ('00000000-0000-4000-8000-000000000001','synthetic/reference.jpg','ready')`),
      (error) => error.code === '23514');
  });
});

test('photo references have the designed vector dimension and remain private', async () => {
  await withCatalog(async (client) => {
    const result = await client.query(`INSERT INTO public.poi_photos (poi_id,s3_key,embedding,embedding_model,status)
      VALUES ('00000000-0000-4000-8000-000000000001','synthetic/reference.jpg',
        array_fill(0::real,ARRAY[1024])::public.vector,'synthetic-model','ready')
      RETURNING public.vector_dims(embedding) AS dimensions`);
    assert.equal(result.rows[0].dimensions, 1024);
    const access = await client.query(`SELECT has_schema_privilege('authenticated','app','USAGE') AS private_schema,
      has_any_column_privilege('authenticated','public.poi_photos','SELECT') AS photos`);
    assert.deepEqual(access.rows[0], {private_schema:false, photos:false});
  });
});

test('nearby RPC is invoker-only and has no anonymous or PUBLIC execute grant', async () => {
  await withCatalog(async (client) => {
    const metadata = await client.query(`SELECT prosecdef,proconfig FROM pg_proc
      WHERE oid='public.nearby_pois(double precision,double precision,integer,integer)'::regprocedure`);
    assert.equal(metadata.rows[0].prosecdef, false);
    assert.ok(metadata.rows[0].proconfig.includes('search_path=""'));
    await client.query('CREATE ROLE citylore_no_access NOLOGIN NOSUPERUSER NOBYPASSRLS');
    await client.query('GRANT USAGE ON SCHEMA public TO citylore_no_access');
    for (const role of ['anon','citylore_no_access']) {
      const access = await client.query(`SELECT has_function_privilege($1,
        'public.nearby_pois(double precision,double precision,integer,integer)','EXECUTE') AS allowed`, [role]);
      assert.equal(access.rows[0].allowed, false);
    }
    await client.query('SET LOCAL ROLE citylore_no_access');
    await assert.rejects(client.query('SELECT * FROM public.nearby_pois(41.3,69.24,1000,20)'),
      (error) => error.code === '42501' && error.message.includes('function nearby_pois'));
  });
});
