import test from 'node:test';
import assert from 'node:assert/strict';
const feature = await import('../../src/lib/map-store.ts').catch(error => {
  if (error.code === 'ERR_MODULE_NOT_FOUND') return {};
  throw error;
});
const city = { id: 'test-city', name: 'Synthetic city', longitude: 69.24, latitude: 41.3, default_zoom: 13 };
const poi = { id: '00000000-0000-4000-8000-000000000001', city_id: city.id, name: 'Synthetic', name_local: null, category: 'other', hook: '', longitude: 69.24, latitude: 41.3 };
const catalog = { cities: [city], pois: [poi] };

test('map loads only same-origin bounded city/POI requests and discards data after sign out', async () => {
  assert.equal(typeof feature.createMapStore, 'function', 'map store must exist');
  const calls = [];
  const store = feature.createMapStore(async (url, init) => {
    calls.push([url, init]); return Response.json(url.includes('/place') ? { place: { ...poi, story: 'Synthetic story', sources: [] } } : catalog);
  });
  await store.load();
  assert.deepEqual(store.getSnapshot().catalog, catalog);
  await store.select(poi.id);
  assert.equal(store.getSnapshot().detail.story, 'Synthetic story');
  assert.deepEqual(calls.map(c => c[0]), ['/api/map', '/api/map/place?poi=' + poi.id]);
  assert.ok(calls.every(c => c[1].credentials === 'same-origin' && c[1].cache === 'no-store'));
  store.clear();
  assert.equal(store.getSnapshot().catalog, null);
  assert.equal(store.getSnapshot().detail, null);
});
test('selecting another marker aborts the old detail and never renders stale answers', async () => {
  const pending = [];
  const second = { ...poi, id: '00000000-0000-4000-8000-000000000002' };
  const store = feature.createMapStore(async (url, init) => {
    if (!url.includes('/place')) return Response.json({ cities: [city], pois: [poi, second] });
    return new Promise(resolve => pending.push({ resolve, signal: init.signal }));
  });
  await store.load();
  const firstRequest = store.select(poi.id);
  const secondRequest = store.select(second.id);
  assert.equal(pending[0].signal.aborted, true, 'superseded detail must be aborted');
  pending[1].resolve(Response.json({ place: { ...second, story: 'Second', sources: [] } }));
  await secondRequest;
  pending[0].resolve(Response.json({ place: { ...poi, story: 'Stale first', sources: [] } }));
  await firstRequest;
  assert.equal(store.getSnapshot().detail.id, second.id);
  store.clear();
  assert.equal(store.getSnapshot().detail, null);
});
test('map network requests have a bounded deadline', async () => {
  let signal;
  const store = feature.createMapStore(async (_url, init) => {
    signal = init.signal;
    return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(new Error('Timeout'))));
  }, 5);
  const request = store.load();
  await new Promise(resolve => setTimeout(resolve, 30));
  assert.equal(signal.aborted, true, 'request must not remain open indefinitely');
  await request;
  assert.equal(store.getSnapshot().status, 'error');
});
test('map selection agrees with the preferred Tashkent catalog default',async()=>{
 const store=feature.createMapStore(async()=>Response.json({cities:[{...city,id:'stockholm'},{...city,id:'tashkent'}],pois:[]}));
 await store.load();assert.equal(store.getSnapshot().city,'tashkent');
 await store.load('stockholm');assert.equal(store.getSnapshot().city,'stockholm');
});
