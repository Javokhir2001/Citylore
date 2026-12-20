import test from 'node:test';
import assert from 'node:assert/strict';
import {databaseSuite} from '../helpers/database.mjs';
const withCatalog=databaseSuite({seedCatalog:true});
test('anonymous map reads only allowlisted published content in active cities',async()=>{
 await withCatalog(async client=>{
  const roles=(await client.query("SELECT rolsuper,rolbypassrls FROM pg_roles WHERE rolname='anon'")).rows;
  assert.deepEqual(roles,[{rolsuper:false,rolbypassrls:false}]);
  await client.query('SET LOCAL ROLE anon');
  assert.deepEqual((await client.query("SELECT name FROM public.map_pois('test-city')")).rows,[{name:'Center'},{name:'Nearby'},{name:'Far'}]);
  assert.deepEqual((await client.query("SELECT * FROM public.map_pois('inactive-city')")).rows,[]);
  assert.equal((await client.query("SELECT * FROM public.map_cities() WHERE id='inactive-city'")).rowCount,0);
  const detail=(await client.query("SELECT * FROM public.map_poi_detail('00000000-0000-4000-8000-000000000001')")).rows[0];
  assert.equal(detail.story,'Synthetic live story');
  assert.deepEqual(Object.keys(detail).sort(),['id','city_id','name','name_local','category','hook','longitude','latitude','story','sources'].sort());
  assert.equal((await client.query("SELECT id FROM public.pois WHERE status<>'published'")).rowCount,0);
 });
});
for (const sql of ['SELECT * FROM public.profiles','SELECT * FROM public.credit_entries',
 'SELECT * FROM public.conversations','SELECT * FROM public.messages','SELECT story_draft FROM public.pois',
 'SELECT facts FROM public.pois','SELECT * FROM public.poi_photos','SELECT * FROM app.ai_operations',
 'SELECT * FROM app.provider_budget','SELECT * FROM public.ensure_profile()',
 "UPDATE public.pois SET name='forged'",'DELETE FROM public.pois',
 "INSERT INTO public.profiles(id,email) VALUES ('forged','forged@example.test')"]) {
 test(`anonymous discovery denies private data and writes: ${sql}`,async()=>{
  await withCatalog(async client=>{
   await client.query('SET LOCAL ROLE anon');
   await assert.rejects(client.query(sql),e=>e.code==='42501');
  });
 });
}
test('anonymous map hides published POIs when their city is inactive',async()=>{
 await withCatalog(async client=>{
  await client.query("UPDATE public.pois SET city_id='inactive-city' WHERE name='Far'");
  await client.query('SET LOCAL ROLE anon');
  assert.equal((await client.query("SELECT id FROM public.pois WHERE name='Far'")).rowCount,0);
  assert.equal((await client.query("SELECT * FROM public.map_pois('inactive-city')")).rowCount,0);
  assert.equal((await client.query("SELECT * FROM public.map_poi_detail('00000000-0000-4000-8000-000000000003')")).rowCount,0);
  assert.equal((await client.query("SELECT * FROM public.map_poi_detail('00000000-0000-4000-8000-000000000004')")).rowCount,0);
 });
});
test('public map RPCs retain invoker-only execution and hard bounds',async()=>{
 await withCatalog(async client=>{
  const rows=(await client.query(`SELECT proname,prosecdef,proconfig,pg_get_functiondef(p.oid) AS body
   FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
   WHERE n.nspname='public' AND proname IN ('map_cities','map_pois','map_poi_detail')`)).rows;
  assert.equal(rows.length,3);
  for(const r of rows){assert.equal(r.prosecdef,false);assert.ok(r.proconfig.includes('search_path=""'));assert.match(r.body,/LIMIT (20|100|1);/);}
 });
});
