import test from 'node:test';
import assert from 'node:assert/strict';
import {databaseSuite} from '../helpers/database.mjs';
const withDatabase=databaseSuite();
test('Tashkent starts with a published source-backed square without removing Stockholm',async()=>withDatabase(async c=>{
 await c.query('SET LOCAL ROLE authenticated');
 const cities=(await c.query('SELECT * FROM public.map_cities()')).rows;
 assert.ok(cities.some(city=>city.id==='tashkent'));assert.ok(cities.some(city=>city.id==='stockholm'));
 const pois=(await c.query("SELECT * FROM public.map_pois('tashkent')")).rows;
 assert.equal(pois.length,2);const square=pois.find(p=>p.id==='8a9db2e0-2001-4a01-8a01-000000000001');assert.equal(square.name,'Amir Temur Square');
 assert.equal(square.longitude,69.2795927);assert.equal(square.latitude,41.3111391);
 const detail=(await c.query('SELECT * FROM public.map_poi_detail($1)',[square.id])).rows[0];
 assert.match(detail.story,/four languages/);
 assert.ok(detail.sources.some(source=>source.url==='https://uzbekistan.travel/en/o/sqvare-of-amir-temur/'));
}));
