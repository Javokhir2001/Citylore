import test from 'node:test';
import assert from 'node:assert/strict';
const feature = await import('../../src/lib/map-renderer.ts').catch(error => {
  if (error.code === 'ERR_MODULE_NOT_FOUND') return {};
  throw error;
});

test('OSM enabled renderer uses only viewport raster tiles and maxzoom19', async () => {
  let options;
  const library = {setWorkerUrl(){}, Map: class {constructor(value){options=value;} addControl(){} on(){} remove(){}}, NavigationControl: class {}};
  await feature.mountMap({container:{},city:{longitude:0,latitude:0,default_zoom:13},pois:[],provider:'osm-standard',onSelect(){},onError(){},loadLibrary:async()=>library});
  assert.deepEqual(options.style.sources, {osm: {type:'raster',tiles:['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],tileSize:256,minzoom:0,maxzoom:19}});
  assert.equal(options.maxZoom,19);
  assert.equal(options.style.layers[1].source,'osm');
  assert.equal(options.refreshExpiredTiles,true);
  assert.equal(options.cancelPendingTileRequestsWhileZooming,true);
  assert.equal(options.transformRequest('https://tile.openstreetmap.org/0/0/0.png').credentials,'same-origin');
});

test('map initialization failure removes partial markers and the constructed map',async()=>{
 let mapsRemoved=0,markersRemoved=0,created=0;
 const library={setWorkerUrl(){},Map:class{addControl(){}on(){}remove(){mapsRemoved++;}},NavigationControl:class{},
 Marker:class{setLngLat(){return this;}addTo(){if(++created===2)throw Error('marker failure');return this;}remove(){markersRemoved++;}}};
 await assert.rejects(feature.mountMap({container:{},city:{longitude:0,latitude:0,default_zoom:13},pois:[{id:'a',name:'A',longitude:0,latitude:0},{id:'b',name:'B',longitude:0,latitude:0}],onSelect(){},onError(){},loadLibrary:async()=>library,createButton:()=>({ownerDocument:{createElement:()=>({})},append(){},setAttribute(){},addEventListener(){}})}),/marker failure/);
 assert.equal(mapsRemoved,1);assert.equal(markersRemoved,2);
});

test('map renderer lazily loads CSP worker, has no external style requests and keyboard markers select POIs', async () => {
  assert.equal(typeof feature.mountMap, 'function', 'interactive renderer must exist');
  let imported = 0, options, removed = 0;
  const events = {}, buttons = [], markers = [];
  const library = {
    setWorkerUrl(url) { assert.equal(url, '/maplibre/maplibre-gl-worker-6.22.0.mjs'); },
    Map: class { constructor(value) { options = value; } addControl() {} on(event, fn) { events[event] = fn; } remove() { removed++; } jumpTo() {} },
    NavigationControl: class {},
    Marker: class { constructor(value) { markers.push(value); } setLngLat(value) { assert.deepEqual(value, [69.24,41.3]); return this; } addTo() { return this; } remove() {} },
  };
  const selected = [];
  const map = await feature.mountMap({ container: {}, canvasColor: '', city: { longitude: 69.24, latitude: 41.3, default_zoom: 13 },
    pois: [{ id: 'poi-1', name: '<Unsafe markup>', longitude: 69.24, latitude: 41.3 }], onSelect: id => selected.push(id), onError() {},
    loadLibrary: async () => { imported++; return library; },
    createButton: () => { const button = { ownerDocument:{createElement:()=>({})},append() {}, setAttribute() {}, addEventListener(event, fn) { this[event] = fn; } }; buttons.push(button); return button; },
  });
  assert.equal(imported, 1);
  assert.deepEqual(options.style.sources, {});
  assert.equal(options.style.layers[0].paint['background-color'], 'transparent', 'missing surface token must remain a valid background color');
  assert.equal(options.collectResourceTiming, false);
  assert.throws(() => options.transformRequest('https://arbitrary.example.org/tile'));
  assert.equal(markers.length, 1);
  assert.equal(buttons[0].textContent, undefined);
  buttons[0].click();
  assert.deepEqual(selected, ['poi-1']);
  map.remove();
  assert.equal(removed, 1);
});
