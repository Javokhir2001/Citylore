import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {databaseSuite} from '../helpers/database.mjs';
const withDatabase=databaseSuite();
const tower='8a9db2e0-2001-4a01-8a01-000000000002';
const square='8a9db2e0-2001-4a01-8a01-000000000001';
test('the additive tower seed exposes two sourced Tashkent landmarks to both read-only discovery roles',async()=>withDatabase(async c=>{
 const before=(await c.query('SELECT * FROM public.pois WHERE id=$1',[square])).rows;
 for(const role of ['anon','authenticated']){
  await c.query('SET LOCAL ROLE '+role);
  const pois=(await c.query("SELECT * FROM public.map_pois('tashkent')")).rows;
  assert.equal(pois.length,2);
  const point=pois.find(p=>p.id===tower);assert.ok(point);assert.equal(point.name,'Tashkent TV Tower');
  assert.equal(point.longitude,69.284603);assert.equal(point.latitude,41.345569);
  const detail=(await c.query('SELECT * FROM public.map_poi_detail($1)',[tower])).rows[0];
  assert.match(detail.story,/375/);assert.match(detail.story,/1978/);assert.match(detail.story,/January 1985/);
  assert.ok(detail.sources.some(s=>s.url==='https://uzbekistan.travel/en/o/tashkent-tv-tower/'));
  assert.ok(detail.sources.some(s=>s.url==='https://www.google.com/maps?cid=6046155356754967463'));
  await c.query('RESET ROLE');
 }
 // Reapplying this seed must not rewrite either existing square or tower.
 const towerBefore=(await c.query('SELECT * FROM public.pois WHERE id=$1',[tower])).rows;
 await c.query(await readFile(new URL('../../migrations/20261221090000_seed_tashkent_tv_tower.sql',import.meta.url),'utf8'));
 assert.deepEqual((await c.query('SELECT * FROM public.pois WHERE id=$1',[square])).rows,before);
 assert.deepEqual((await c.query('SELECT * FROM public.pois WHERE id=$1',[tower])).rows,towerBefore);
}));
