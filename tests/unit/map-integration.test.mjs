import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
const require = createRequire(import.meta.url);
const root = new URL('../../artifacts/component-tests/map-integration/', import.meta.url);
await mkdir(root, { recursive: true });
await writeFile(new URL('package.json', root), '{"type":"commonjs"}');
const sources = ['lib/hooks/use-account.tsx', 'lib/hooks/use-map.tsx', 'lib/map-store.ts', 'lib/map-popup.ts', 'lib/default-city.ts', 'lib/map-contract.ts', 'lib/source-url.ts', 'components/map-explorer.tsx', 'components/map-explorer-view.tsx'];
let MapExplorer, AccountContext;
try {
  for (const name of sources) {
    const input = await readFile(new URL('../../src/' + name, import.meta.url), 'utf8');
    const output = new URL(name.replace(/\.tsx?$/, '.js'), root);
    await mkdir(new URL('.', output), { recursive: true });
    const code = ts.transpileModule(input, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
    await writeFile(output, code.replace(/require\("([^"]+)\.ts"\)/g, 'require("$1.js")'));
  }
  ({ MapExplorer } = require(new URL('components/map-explorer.js', root).pathname));
  ({ AccountContext } = require(new URL('lib/hooks/use-account.js', root).pathname));
} catch (error) { if (error.code !== 'ENOENT') throw error; }

test('map integration gates catalog and geolocation behind verified account state', () => {
  assert.equal(typeof MapExplorer, 'function', 'map explorer integration must exist');
  const render = status => renderToStaticMarkup(createElement(AccountContext.Provider, { value: { status, account: null } }, createElement(MapExplorer)));
  assert.match(render('signed-out'), /Sign in to browse published places/);
  assert.match(render('unconfigured'), /place catalog is not connected/);
  assert.doesNotMatch(render('signed-out'), /Use my location|<canvas/);
  assert.match(render('loading'), /Checking access/);
});