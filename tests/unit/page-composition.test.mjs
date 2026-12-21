import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = path => readFile(new URL(`../../src/${path}`, import.meta.url), 'utf8');

for (const route of ['page', 'profile/page', 'login/page', 'not-found']) {
  test(`${route} centers its readable desktop content without centering text`, async () => {
    const page = await source(`app/${route}.tsx`);
    const section = page.match(/<section\s+className="([^"]+)"/s)?.[1];
    assert.ok(section, 'route owns its composition rather than narrowing the global shell');
    assert.match(section, /\bmx-auto\b/);
    assert.match(section, /\bw-full\b/);
    assert.match(section, /max-w-\[/);
    assert.doesNotMatch(section, /text-center/);
    assert.match(section, /compact:mx-0/, 'preserve the existing compact left edge');
  });
}

test('desktop landing has an editorial composition and an honest guide introduction', async () => {
  const page = await source('app/page.tsx');
  assert.match(page, /grid-cols-2/);
  assert.match(page, /compact:flex/);
  assert.match(page, /Your personal city guide/);
  assert.match(page, /compact:hidden/);
  assert.match(page, /<WalkingGuide\s*\/>/);
  const illustration = await source('components/walking-guide.tsx');
  assert.match(illustration, /width=\{960\}/);
  assert.match(illustration, /height=\{480\}/);
  assert.match(illustration, /max-w-\[320px\]/);
});

test('shell footer does not make stale blanket service availability claims', async () => {
  const layout = await source('app/layout.tsx');
  const footer = layout.match(/<footer[\s\S]*?<\/footer>/)?.[0];
  assert.ok(footer);
  assert.doesNotMatch(footer, /services not connected/);
});

test('immersive routes retain their unrestricted workspace', async () => {
  for (const route of ['map', 'chat']) {
    const page = await source(`app/${route}/page.tsx`);
    const classes = page.match(/data-immersive="[^"]+" className="([^"]+)"/)?.[1];
    assert.ok(classes);
    const liveWorkspace = classes.split(/\s+/)
      .filter(name => route === 'map' || !name.startsWith('has-[[data-guest-chat]]:'))
      .join(' ');
    assert.doesNotMatch(liveWorkspace, /max-w|mx-auto/,
      'only the static guest preview may be bounded; live chat and map stay immersive');
  }
});
