import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

const require = createRequire(import.meta.url);
const root = new URL('../../artifacts/component-tests/navigation/', import.meta.url);
await mkdir(root, { recursive: true });
await writeFile(new URL('package.json', root), '{"type":"commonjs"}');
for (const [source, target] of [
  ['components/icon.tsx', 'icon.js'],
  ['components/navigation-feedback.tsx', 'navigation-feedback.js'],
  ['components/navigation.tsx', 'navigation.js'],
  ['app/loading.tsx', 'loading.js'],
]) {
  const input = await readFile(new URL(`../../src/${source}`, import.meta.url), 'utf8');
  const result = ts.transpileModule(input, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true,
  } });
  await writeFile(new URL(target, root), result.outputText);
}
const { NavigationFeedback } = require(fileURLToPath(new URL('navigation-feedback.js', root)));
const { default: Loading } = require(fileURLToPath(new URL('loading.js', root)));
test('all public tab shells request full prefetch, including dynamic page content', () => {
  // Inspect the props handed to the framework; production-browser tests cover
  // Next's actual prefetch/cache behavior separately.
  const linkPath = require.resolve('next/link');
  require(linkPath);
  const saved = require.cache[linkPath].exports;
  const links = [];
  function Link({ href, prefetch, children, ...props }) {
    links.push({ href, prefetch });
    return createElement('a', { href, ...props }, children);
  }
  Link.useLinkStatus = () => ({ pending: false });
  require.cache[linkPath].exports = Link;
  try {
    const { Navigation } = require(fileURLToPath(new URL('navigation.js', root)));
    const { PathnameContext } = require('next/dist/shared/lib/hooks-client-context.shared-runtime');
    renderToStaticMarkup(createElement(PathnameContext.Provider, { value: '/map' }, createElement(Navigation)));
    assert.deepEqual(links, [
      { href: '/map', prefetch: true },
      { href: '/chat', prefetch: true },
      { href: '/profile', prefetch: true },
    ]);
  } finally {
    require.cache[linkPath].exports = saved;
  }
});
for (const [label, icon] of [['Map', 'map'], ['Chat', 'chat'], ['Profile', 'profile']]) {
  test(`pending ${label} navigation keeps its label and announces progress`, () => {
    const html = renderToStaticMarkup(createElement(NavigationFeedback, { label, icon, pending: true }));
    assert.match(html, new RegExp(`aria-busy="true">${label}</span>`));
    assert.match(html, new RegExp(`role="status"[^>]*>Opening ${label}…</span>`));
    assert.match(html, /motion-reduce:animate-none/);
    assert.doesNotMatch(html, /<svg/);
  });
}
test('settled navigation restores the destination icon without a stale announcement', () => {
  const html = renderToStaticMarkup(createElement(NavigationFeedback, { label: 'Map', icon: 'map', pending: false }));
  assert.match(html, /icons\.svg#map/);
  assert.doesNotMatch(html, /aria-busy|role="status"|Opening/);
});
test('route loading shell announces waiting without inventing account data', () => {
  const html = renderToStaticMarkup(createElement(Loading));
  assert.match(html, /role="status" aria-label="Opening page"/);
  assert.match(html, /Opening your next view/);
  assert.match(html, /aria-hidden="true"/);
  assert.match(html, /motion-reduce:animate-none/);
  assert.doesNotMatch(html, /credits|balance|signed in|type="email"/i);
});
