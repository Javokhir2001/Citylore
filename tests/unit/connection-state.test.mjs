import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';

// Compile the actual local TSX component with the existing, pinned compiler.
// The emitted CommonJS file is an ignored test artifact, not a bundled app module.
const output = new URL('../../artifacts/component-tests/connection-state.cjs', import.meta.url);
await mkdir(new URL('.', output), { recursive: true });
const source = await readFile(new URL('../../src/components/connection-state.tsx', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX,
    esModuleInterop: true,
  },
});
await writeFile(output, compiled.outputText);
const { ConnectionState } = createRequire(import.meta.url)(fileURLToPath(output));

test('multiple connection panels have unique IDs and their own accessible names', () => {
  const titles = ['First connection', 'Second connection'];
  const html = renderToStaticMarkup(createElement(Fragment, null,
    ...titles.map(title => createElement(ConnectionState, { title, key: title }, 'Not connected.'))));
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]);
  assert.equal(new Set(ids).size, ids.length, 'repeated panels must not duplicate element IDs');

  const sections = [...html.matchAll(/<section\b([^>]*)>([\s\S]*?)<\/section>/g)];
  assert.equal(sections.length, titles.length);
  sections.forEach(([, attributes, content], index) => {
    const label = attributes.match(/aria-label="([^"]+)"/)?.[1];
    const labelledBy = attributes.match(/aria-labelledby="([^"]+)"/)?.[1];
    const headingId = content.match(/<h2[^>]*\bid="([^"]+)"/)?.[1];
    assert.ok(label === titles[index] || (labelledBy && labelledBy === headingId),
      'each panel needs its own accessible name');
    assert.ok(content.includes(titles[index]));
  });
});
