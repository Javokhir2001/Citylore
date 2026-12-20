import test from 'node:test';
import assert from 'node:assert/strict';
import { mapResourceRequest } from '../../src/lib/map-renderer.ts';

test('runtime provider is a fail-closed reviewed enum, never an endpoint', async () => {
  const feature = await import('../../src/server/map-provider.ts').catch(() => ({}));
  assert.equal(typeof feature.mapProvider, 'function');
  assert.equal(feature.mapProvider('osm-standard'),'osm-standard');
  for (const value of [undefined,'disabled','','OSM','https://tile.openstreetmap.org/{z}/{x}/{y}.png']) assert.equal(feature.mapProvider(value),'disabled');
});

test('OSM permits only canonical bounded tile coordinates without credentials', () => {
  assert.deepEqual(mapResourceRequest('https://tile.openstreetmap.org/0/0/0.png', 'osm-standard'), {
    url: 'https://tile.openstreetmap.org/0/0/0.png', credentials: 'same-origin',
  });
  for (const url of [
    'https://tile.openstreetmap.org/0/0/0.png\n', 'https://tile.openstreetmap.org/0/0/0.png\r',
    'http://tile.openstreetmap.org/0/0/0.png', 'https://tile.openstreetmap.org.evil.test/0/0/0.png',
    'https://user@tile.openstreetmap.org/0/0/0.png', 'https://tile.openstreetmap.org:443/0/0/0.png',
    'https://tile.openstreetmap.org/20/0/0.png', 'https://tile.openstreetmap.org/0/1/0.png',
    'https://tile.openstreetmap.org/1/0/2.png', 'https://tile.openstreetmap.org/01/0/0.png',
    'https://tile.openstreetmap.org/1/-1/0.png', 'https://tile.openstreetmap.org/0/0/0.png?token=x',
    'https://tile.openstreetmap.org/0/0/0.png#x', 'https://tile.openstreetmap.org/a/../0/0/0.png',
  ]) assert.throws(() => mapResourceRequest(url, 'osm-standard'), /MAP_RESOURCE_NOT_APPROVED/, url);
  assert.throws(() => mapResourceRequest('https://tile.openstreetmap.org/0/0/0.png'), /MAP_RESOURCE_NOT_APPROVED/);
});
