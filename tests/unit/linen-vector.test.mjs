import test from 'node:test';
import assert from 'node:assert/strict';
import { mapProvider } from '../../src/server/map-provider.ts';
import { mapResourceRequest, mountMap } from '../../src/lib/map-renderer.ts';
import { createDocumentPolicy } from '../../src/server/security-policy.ts';
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { linenMapStyle } from '../../src/lib/linen-map-style.ts';

test('Linen style satisfies the installed MapLibre style specification',()=>{
  assert.deepEqual(validateStyleMin(linenMapStyle()).map(error=>error.message),[]);
});

test('vector resources use only bounded canonical OpenFreeMap paths and isolated CSP', () => {
  for (const url of ['https://tiles.openfreemap.org/planet', 'https://tiles.openfreemap.org/planet/20261214_190122_pt/14/9300/6120.pbf', 'https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/0-255.pbf', 'https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/256-511.pbf', 'https://tiles.openfreemap.org/fonts/Noto%20Sans%20Regular/65536-65791.pbf']) {
    assert.deepEqual(mapResourceRequest(url, 'linen-vector'), {url,credentials:'same-origin'});
    assert.throws(()=>mapResourceRequest(url,'disabled'), /MAP_RESOURCE_NOT_APPROVED/);
    assert.throws(()=>mapResourceRequest(url,'osm-standard'), /MAP_RESOURCE_NOT_APPROVED/);
    for(const suffix of ['?key=x','#x','\n',' ']) assert.throws(()=>mapResourceRequest(url+suffix,'linen-vector'),/MAP_RESOURCE_NOT_APPROVED/);
  }
  for (const path of ['/styles/positron','/natural_earth/ne2sr/0/0/0.png','/planet/20261214_190122_pt/15/0/0.pbf','/planet/20261214_190122_pt/0/1/0.pbf','/planet/20261214_190122_pt/01/0/0.pbf','/planet/20261214_190122_pt/0/9999999999999999999999/0.pbf','/fonts/Noto%20Sans%20Bold/0-255.pbf','/fonts/Noto%20Sans%20Regular/1-256.pbf','/fonts/Noto%20Sans%20Regular/65536-65537.pbf','/fonts/Noto%20Sans%20Regular/1114112-1114367.pbf','/fonts/../0-255.pbf']) assert.throws(()=>mapResourceRequest('https://tiles.openfreemap.org'+path,'linen-vector'),/MAP_RESOURCE_NOT_APPROVED/,path);
  for(const origin of ['http://tiles.openfreemap.org','https://tiles.openfreemap.org:443','https://user@tiles.openfreemap.org','https://tiles.openfreemap.org.evil.test']) assert.throws(()=>mapResourceRequest(origin+'/planet','linen-vector'),/MAP_RESOURCE_NOT_APPROVED/);
  const csp=createDocumentPolicy(false,true,'linen-vector').contentSecurityPolicy;
  assert.match(csp,/connect-src 'self' https:\/\/tiles.openfreemap.org;/);
  assert.doesNotMatch(csp,/tile\.openstreetmap\.org/);
  assert.match(csp,/worker-src 'self';/);
  assert.match(csp,/img-src 'self';/);
});

test('Linen vector is an explicit reviewed provider; unknown values remain disabled', async () => {
  assert.equal(mapProvider('linen-vector'), 'linen-vector');
  for (const value of [undefined, 'LINEN-VECTOR', 'linen-vector ', 'https://tiles.openfreemap.org/styles/positron']) assert.equal(mapProvider(value), 'disabled');
  let options;
  const library = { setWorkerUrl() {}, Map: class { constructor(value) { options = value; } addControl() {} on() {} }, NavigationControl: class {} };
  await mountMap({container:{}, city:{longitude:69.24,latitude:41.3,default_zoom:13}, pois:[], provider:'linen-vector', onSelect(){}, onError(){}, loadLibrary:async()=>library});
  assert.equal(options.style.version,8);
  assert.equal(options.style.sources.openmaptiles.url,'https://tiles.openfreemap.org/planet');
  assert.equal(options.style.glyphs,'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf');
  assert.equal(options.style.layers.find(layer=>layer.type==='background').paint['background-color'],'#F5F2EA');
  assert.ok(options.style.layers.some(layer=>layer['source-layer']==='building'));
  assert.ok(options.style.layers.some(layer=>layer['source-layer']==='transportation_name' && layer.type==='symbol' && layer.minzoom<=13));
  assert.ok(options.style.layers.every(layer=>layer.type!=='raster'));
});
