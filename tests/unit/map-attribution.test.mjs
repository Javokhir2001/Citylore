import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ts from 'typescript';

test('OSM attribution is a persistent copyright link, not a compact disclosure', async () => {
  let Attribution;
  try {
    const source = await readFile(new URL('../../src/components/map-attribution.tsx',import.meta.url),'utf8');
    const output = new URL('../../artifacts/component-tests/map-attribution.cjs',import.meta.url);
    await mkdir(new URL('.',output),{recursive:true});
    await writeFile(output,ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText);
    Attribution = createRequire(import.meta.url)(output.pathname).MapAttribution;
  } catch(error) {if(error.code!=='ENOENT')throw error;}
  assert.equal(typeof Attribution,'function');
  const html=renderToStaticMarkup(createElement(Attribution));
  assert.match(html,/href="https:\/\/www.openstreetmap.org\/copyright"/);
  assert.match(html,/© OpenStreetMap contributors/);
  assert.match(html,/href="https:\/\/www.openstreetmap.org\/fixthemap"/);
  assert.match(html,/<a\b[^>]*class="[^"]*min-h-11[^"]*"[^>]*href="mailto:javokhirshoyusupov@gmail\.com"[^>]*>Map support: javokhirshoyusupov@gmail\.com<\/a>/);
  assert.doesNotMatch(html,/<details|hidden|compact|target=/);
  const vector=renderToStaticMarkup(createElement(Attribution,{provider:'linen-vector'}));
  assert.match(vector,/href="https:\/\/openmaptiles.org\/"/);
  assert.match(vector,/© OpenMapTiles/);
  assert.match(vector,/href="https:\/\/openfreemap.org\/"/);
  assert.match(vector,/© OpenStreetMap contributors/);
});
