import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
const require = createRequire(import.meta.url);
let MapExplorerView;
try {
  const source = await readFile(new URL('../../src/components/map-explorer-view.tsx', import.meta.url), 'utf8');
  const output = new URL('../../artifacts/component-tests/map-view.cjs', import.meta.url);
  await mkdir(new URL('.', output), { recursive: true });
  await writeFile(output, ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX } }).outputText);
  ({ MapExplorerView } = require(output.pathname));
} catch (error) { if (error.code !== 'ENOENT') throw error; }
const city = { id: 'test-city', name: 'Synthetic city' };
const poi = { id: '00000000-0000-4000-8000-000000000001', city_id: city.id, name: '<Synthetic place>', name_local: null, category: 'other', hook: '<script>unsafe</script>' };
const state = { status: 'ready', city: city.id, catalog: { cities: [city], pois: [poi] }, selected: poi.id,
  detailStatus: 'ready', detail: { ...poi, story: '<Synthetic story>', sources: [{ title: 'Source', url: 'https://example.org/history' }] } };

test('enabled map discloses direct tile privacy before optional location', () => {
  const html = renderToStaticMarkup(createElement(MapExplorerView, { state, provider:'osm-standard', onCity(){},onSelect(){},onRetry(){},onLocate(){},locationStatus:'idle',map:null }));
  assert.match(html,/tiles go directly to OpenStreetMap/);
  assert.match(html,/IP address and viewed area/);
  assert.match(html,/Locate me shares the area around your location/);
  assert.match(html,/https:\/\/osmfoundation.org\/wiki\/Privacy_Policy/);
  assert.doesNotMatch(html,/stays on this page/);
});

test('vector privacy names the actual recipient and free no-SLA boundary', () => {
  const html = renderToStaticMarkup(createElement(MapExplorerView, {state,provider:'linen-vector',onCity(){},onSelect(){},onRetry(){},onLocate(){},locationStatus:'idle',map:null}));
  assert.match(html,/directly to OpenFreeMap/);
  assert.match(html,/IP address and viewed area/);
  assert.match(html,/Locate me shares the area around your location/);
  assert.match(html,/https:\/\/openfreemap.org\/privacy\//);
  assert.match(html,/free public service has no SLA/);
  assert.doesNotMatch(html,/Map tiles are disabled/);
});

test('accessible map list, city browse and curated detail expose a safe chat deep link', () => {
  assert.equal(typeof MapExplorerView, 'function', 'map explorer view must exist');
  const html = renderToStaticMarkup(createElement(MapExplorerView, { state, onCity() {}, onSelect() {}, onRetry() {}, onLocate() {}, locationStatus: 'idle', map: createElement('div', null, 'Canvas') }));
  assert.match(html, /id="map-selected-story"/);
  assert.match(html, new RegExp('data-poi="'+poi.id+'"'));
  assert.match(html, /tabindex="-1"/);
  assert.match(html, /<label[^>]*for="map-city"/);
  assert.match(html, /<span class="block break-words">&lt;Synthetic place&gt;<\/span>/);
  assert.match(html, /<ol/);
  assert.match(html, /aria-pressed="true"/);
  assert.match(html, /Ask about this place/);
  assert.match(html, new RegExp('href="/chat\\?poi=' + poi.id + '"'));
  assert.match(html, /Locate me/);
  assert.match(html, /Map availability and privacy/);
  assert.match(html, /<details/);
  assert.match(html, /<h1[^>]*>Explore/);
  assert.doesNotMatch(html, /<script>/);
  assert.match(html, /&lt;Synthetic story&gt;/);
  assert.match(html, /rel="noreferrer noopener"/);
});