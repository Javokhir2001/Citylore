import test from 'node:test';
import assert from 'node:assert/strict';
import { databaseSuite } from '../helpers/database.mjs';
const withCatalog = databaseSuite({ seedCatalog: true });

test('map RPCs are invoker-only, bounded, authenticated and active-city published only', async () => {
  await withCatalog(async client => {
    const functions = (await client.query(`SELECT proname, prosecdef FROM pg_proc JOIN pg_namespace n ON n.oid=pronamespace
      WHERE n.nspname='public' AND proname IN ('map_cities','map_pois','map_poi_detail') ORDER BY proname`)).rows;
    assert.equal(functions.length, 3, 'map catalog/detail RPCs must exist');
    assert.ok(functions.every(f => f.prosecdef === false));
    await client.query(`INSERT INTO public.cities(id,name,center,status) VALUES ('inactive','Synthetic inactive',
      extensions.ST_GeogFromText('SRID=4326;POINT(69.24 41.3)'),'inactive')`);
    await client.query(`UPDATE public.pois SET city_id='inactive' WHERE name='Far'`);
    await client.query('SET LOCAL ROLE authenticated');
    assert.deepEqual((await client.query("SELECT id FROM public.map_cities() WHERE id IN ('test-city','inactive','inactive-city')")).rows,
      [{ id: 'test-city' }]);
    const pois = (await client.query("SELECT * FROM public.map_pois('test-city')")).rows;
    assert.deepEqual(pois.map(p => p.name), ['Center', 'Nearby']);
    assert.equal(pois[0].longitude, 69.24);
    assert.equal(pois[0].latitude, 41.3);
    assert.ok(pois.every(p => !Object.hasOwn(p, 'story_draft')));
    assert.equal((await client.query("SELECT * FROM public.map_pois('inactive')")).rows.length, 0);
    assert.equal((await client.query("SELECT id FROM public.pois WHERE name='Far'")).rows.length, 0,
      'direct reads and nearby must also obey active city publication');
    assert.equal((await client.query('SELECT * FROM public.map_poi_detail($1)', [pois[0].id])).rows.length, 1);
    assert.equal((await client.query("SELECT * FROM public.map_poi_detail('00000000-0000-4000-8000-000000000004')")).rows.length, 0);
    await client.query('RESET ROLE');
    for (const name of ['map_cities()', 'map_pois(text)', 'map_poi_detail(uuid)']) {
      assert.equal((await client.query('SELECT has_function_privilege($1,$2,$3) AS allowed', ['anon', 'public.' + name, 'EXECUTE'])).rows[0].allowed, false);
    }
  });
});
