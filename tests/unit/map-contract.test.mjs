import test from 'node:test';
import assert from 'node:assert/strict';
const feature = await import('../../src/lib/map-contract.ts').catch(error => {
  if (error.code === 'ERR_MODULE_NOT_FOUND') return {};
  throw error;
});

test('map catalog validates geometry and limits the published projection', () => {
  assert.equal(typeof feature.parseMapCatalog, 'function', 'map catalog parser must exist');
  const input = { cities: [{ id: 'test-city', name: 'Test city', longitude: 69.24, latitude: 41.3, default_zoom: 13 }],
    pois: [{ id: '00000000-0000-4000-8000-000000000001', city_id: 'test-city', name: 'Synthetic place', name_local: null,
      category: 'other', hook: 'Synthetic hook', longitude: 69.24, latitude: 41.3 }] };
  assert.deepEqual(feature.parseMapCatalog(input), input);
  assert.throws(() => feature.parseMapCatalog({ ...input, pois: [{ ...input.pois[0], latitude: 91 }] }));
  assert.throws(() => feature.parseMapCatalog({ ...input, pois: [{ ...input.pois[0], city_id: 'inactive' }] }));
  assert.throws(() => feature.parseMapCatalog({ ...input, pois: Array(101).fill(input.pois[0]) }));
});
test('curated detail projects story and only HTTPS public source links', () => {
  assert.equal(typeof feature.parseMapDetail, 'function', 'detail parser must exist');
  const poi = { id: '00000000-0000-4000-8000-000000000001', city_id: 'test-city', name: 'Synthetic', name_local: null,
    category: 'other', hook: '', longitude: 69.24, latitude: 41.3, story: 'Curated synthetic story',
    story_draft: 'DO NOT EXPOSE', sources: [{ title: 'Source', url: 'https://example.org/history' },
      { title: 'Unsafe', url: 'javascript:alert(1)' }, { title: 'Private', url: 'https://127.0.0.1/x' },
      { title: 'Credentials', url: 'https://user:password@example.org/' }, { title: 'Local', url: 'https://internal/' }] };
  const detail = feature.parseMapDetail(poi);
  assert.equal(detail.story, poi.story);
  assert.equal(Object.hasOwn(detail, 'story_draft'), false);
  assert.deepEqual(detail.sources, [{ title: 'Source', url: 'https://example.org/history' }]);
  assert.throws(() => feature.parseMapDetail({ ...poi, story: 'x'.repeat(50001) }));
});
