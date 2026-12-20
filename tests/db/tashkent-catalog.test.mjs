import test from 'node:test';
import assert from 'node:assert/strict';
import {databaseSuite} from '../helpers/database.mjs';
const withDatabase=databaseSuite();
test('Tashkent starts with a published source-backed square without removing Stockholm',async()=>withDatabase(async c=>{
 await c.query('SET LOCAL ROLE authenticated');
 const cities=(await c.query('SELECT * FROM public.map_cities()')).rows;
 assert.ok(cities.some(city=>city.id==='tashkent'));assert.ok(cities.some(city=>city.id==='stockholm'));
 const pois=(await c.query("SELECT * FROM public.map_pois('tashkent')")).rows;
 assert.equal(pois.length,1);assert.equal(pois[0].name,'Amir Temur Square');
 assert.equal(pois[0].longitude,69.2795927);assert.equal(pois[0].latitude,41.3111391);
 const detail=(await c.query('SELECT * FROM public.map_poi_detail($1)',[pois[0].id])).rows[0];
 assert.match(detail.story,/four languages/);
 assert.ok(detail.sources.some(source=>source.url==='https://uzbekistan.travel/en/o/sqvare-of-amir-temur/'));
}));
