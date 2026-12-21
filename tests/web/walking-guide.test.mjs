import test from 'node:test';
import assert from 'node:assert/strict';

const base = process.env.APP_BASE_URL;
assert.ok(base, 'APP_BASE_URL must identify a disposable production server');

test('public home delivers a stable, same-origin walking poster and motion control before hydration', async () => {
  const response = await fetch(new URL('/', base));
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<img[^>]*src="\/illustrations\/walking-guide-poster.png"[^>]*width="960"[^>]*height="480"/);
  assert.match(html, /<button[^>]*>Play animation<\/button>/);
  assert.doesNotMatch(html, /<video[^>]*autoplay/i, 'server cannot know the visitor’s motion preference');
  assert.match(html, /href="\/map"[^>]*>\s*Explore/);
  for (const [path, type] of [['walking-guide.mp4', 'video/mp4'], ['walking-guide-poster.png', 'image/png']]) {
    const asset = await fetch(new URL(`/illustrations/${path}`, base));
    assert.equal(asset.status, 200);
    assert.ok(asset.headers.get('content-type')?.startsWith(type));
  }
});
