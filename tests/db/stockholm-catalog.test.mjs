import test from 'node:test';
import assert from 'node:assert/strict';
import { databaseSuite } from '../helpers/database.mjs';

const withDatabase = databaseSuite();
const expected = new Map([
  ['Stockholm City Hall', ['landmark', 59.3274942, 18.0542148, 'stadshuset.stockholm', 'relation/29368']],
  ['Vasa Museum', ['museum', 59.3281453, 18.0913682, 'vasamuseet.se', 'way/27288534']],
  ['The Royal Palace', ['landmark', 59.3269277, 18.0701645, 'kungligaslotten.se', 'relation/34394']],
  ['Fotografiska', ['museum', 59.3180039, 18.0847007, 'fotografiska.com', 'node/868261113']],
  ['Monteliusvägen', ['street', 59.3207312, 18.0604556, 'visitstockholm.com', 'way/144024295']],
  ['Skansen', ['museum', 59.3266228, 18.1052823, 'skansen.se', 'way/377977591']],
]);

function close(actual, wanted) {
  assert.ok(Math.abs(actual - wanted) < 0.000001, `${actual} should be near ${wanted}`);
}

test('Stockholm has six published, source-backed places available to authenticated map readers', async () => withDatabase(async client => {
  const raw = await client.query(`SELECT name, category, hook, story, facts, sources, status, story_draft,
    extensions.ST_X(location::extensions.geometry) AS longitude,
    extensions.ST_Y(location::extensions.geometry) AS latitude
    FROM public.pois WHERE city_id = 'stockholm' ORDER BY name`);
  assert.equal(raw.rowCount, 6);
  for (const place of raw.rows) {
    const [category, latitude, longitude, officialHost, osmId] = expected.get(place.name) ?? [];
    assert.ok(category, `unexpected place ${place.name}`);
    assert.equal(place.category, category);
    assert.equal(place.status, 'published');
    assert.equal(place.story_draft, null);
    assert.ok(place.hook.trim().length >= 20);
    assert.ok(place.story.trim().length >= 200);
    close(place.latitude, latitude);
    close(place.longitude, longitude);
    assert.ok(Array.isArray(place.facts) && place.facts.length > 0);
    assert.ok(Array.isArray(place.sources) && place.sources.length >= 2);
    assert.ok(place.sources.some(source => source.url.includes(officialHost)));
    assert.ok(place.sources.some(source => source.url === `https://www.openstreetmap.org/${osmId}`));
    for (const source of place.sources) assert.match(source.url, /^https:\/\//);
  }

  await client.query('SET ROLE authenticated');
  const city = (await client.query('SELECT * FROM public.map_cities()')).rows.find(row => row.id === 'stockholm');
  assert.ok(city);
  assert.equal(city.name, 'Stockholm');
  assert.equal(city.default_zoom, 13);
  close(city.latitude, 59.3293);
  close(city.longitude, 18.0686);

  const places = (await client.query('SELECT * FROM public.map_pois($1)', ['stockholm'])).rows;
  assert.deepEqual(new Set(places.map(place => place.name)), new Set(expected.keys()));
  for (const place of places) {
    const detail = (await client.query('SELECT * FROM public.map_poi_detail($1)', [place.id])).rows[0];
    assert.equal(detail.name, place.name);
    assert.ok(detail.story.trim().length >= 200);
    assert.ok(detail.sources.some(source => source.url.startsWith('https://')));
  }
  assert.equal((await client.query("SELECT count(*)::int AS count FROM public.pois WHERE city_id = 'stockholm'")).rows[0].count, 6);
}));

test('Stockholm published map catalog is available to anonymous readers', async () => withDatabase(async client => {
  await client.query('SET ROLE anon');
  assert.ok((await client.query('SELECT * FROM public.map_cities()')).rows.some(city=>city.id==='stockholm'));
  assert.equal((await client.query("SELECT * FROM public.map_pois('stockholm')")).rowCount,6);
}));
