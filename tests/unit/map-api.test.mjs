import test from 'node:test';
import assert from 'node:assert/strict';
const feature = await import('../../src/server/map/service.ts').catch(error => {
  if (error.code === 'ERR_MODULE_NOT_FOUND') return {};
  throw error;
});
const city = { id: 'test-city', name: 'Synthetic city', longitude: 69.24, latitude: 41.3, default_zoom: 13 };
const poi = { id: '00000000-0000-4000-8000-000000000001', city_id: 'test-city', name: 'Synthetic', name_local: null,
  category: 'other', hook: '', longitude: 69.24, latitude: 41.3 };

test('map API authenticates, rejects coordinates, and projects bounded catalog RPC data', async () => {
  assert.equal(typeof feature.mapResponse, 'function', 'map service must exist');
  const calls = [];
  const session = { client: { rpc: async (name, args) => { calls.push([name, args]); return { data: name === 'map_cities' ? [city] : [poi], error: null }; } } };
  const request = path => new Request('https://app.example.test/api/map' + path);
  assert.equal((await feature.mapResponse(request(''), async () => null)).status, 401);
  assert.equal(calls.length, 0);
  assert.equal((await feature.mapResponse(request('?latitude=41&longitude=69'), async () => session)).status, 400);
  assert.equal(calls.length, 0);
  const result = await feature.mapResponse(request('?city=test-city'), async () => session);
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { cities: [city], pois: [poi] });
  assert.deepEqual(calls, [['map_cities', {}], ['map_pois', { p_city_id: 'test-city' }]]);
  assert.equal(result.headers.get('cache-control'), 'private, no-store');
  assert.equal(result.headers.has('set-cookie'), false);
});
test('map detail rejects forged identity/query inputs and validates returned POI identity', async () => {
  assert.equal(typeof feature.mapDetailResponse, 'function', 'map detail service must exist');
  const calls = [];
  let data = [{ ...poi, story: 'Synthetic story', sources: [], story_draft: 'private' }];
  const session = { client: { rpc: async (name, args) => { calls.push([name,args]); return { data, error: null }; } } };
  const request = query => new Request('https://app.example.test/api/map/place' + query);
  assert.equal((await feature.mapDetailResponse(request('?poi=' + poi.id), async () => null)).status, 401);
  assert.equal((await feature.mapDetailResponse(request('?poi=' + poi.id + '&owner=forged'), async () => session)).status, 400);
  assert.equal(calls.length, 0);
  const answer = await feature.mapDetailResponse(request('?poi=' + poi.id), async () => session);
  assert.equal(answer.status, 200);
  assert.equal((await answer.json()).place.story_draft, undefined);
  assert.deepEqual(calls, [['map_poi_detail', { p_poi_id: poi.id }]]);
  data = [{ ...data[0], id: '00000000-0000-4000-8000-000000000002' }];
  assert.equal((await feature.mapDetailResponse(request('?poi=' + poi.id), async () => session)).status, 503);
  data = [];
  assert.equal((await feature.mapDetailResponse(request('?poi=' + poi.id), async () => session)).status, 404);
});
test('map API refuses trailing line terminators and duplicate city parameters without calling RPC', async () => {
  for (const query of ['?city=test-city%0A', '?city=test-city&city=test-city']) {
    let called = false;
    const answer = await feature.mapResponse(new Request('https://app.example.test/api/map' + query), async () => {
      called = true; return null;
    });
    assert.equal(answer.status, 400);
    assert.equal(called, false);
  }
});
test('map prefers Tashkent explicitly regardless of catalog sort order',async()=>{
 const calls=[];const tashkent={...city,id:'tashkent',name:'Tashkent'};
 const session={client:{rpc:async(name,args)=>{calls.push([name,args]);return {data:name==='map_cities'?[{...city,id:'stockholm'},tashkent]:[],error:null};}}};
 const result=await feature.mapResponse(new Request('https://app.example.test/api/map'),async()=>session);
 assert.equal(result.status,200);assert.deepEqual(calls[1],['map_pois',{p_city_id:'tashkent'}]);
});
