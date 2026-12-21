import test from 'node:test';
import assert from 'node:assert/strict';

const base = process.env.APP_BASE_URL;
assert.ok(base, 'APP_BASE_URL must explicitly identify a disposable preview');

test('shell consumes Tailwind layout utilities from its generated stylesheet', async () => {
  const response = await fetch(new URL('/', base));
  assert.equal(response.status, 200);
  const html = await response.text();
  const navigation = html.match(/<nav\b([^>]*)aria-label="Main navigation"[^>]*>/)?.[0];

  assert.ok(navigation?.match(/class="[^"]*\bflex\b/), 'navigation must consume Tailwind flex');
  assert.match(html, /<section\b[^>]*class="[^"]*\bflex\b/);

  const cssPaths = [
    ...html.matchAll(/<link\b(?=[^>]*rel="stylesheet")(?=[^>]*href="([^"]+)")[^>]*>/g),
  ].map(match => match[1]);
  assert.ok(cssPaths.length, 'production stylesheet must be linked');

  const stylesheets = await Promise.all(cssPaths.map(async path => {
    const css = await fetch(new URL(path, base));
    assert.equal(css.status, 200);
    return css.text();
  }));
  const css = stylesheets.join('\n');
  assert.match(css, /\.flex\s*\{[^}]*display:\s*flex/);
});

test('landing matches the selected Quiet design', async () => {
  const response = await fetch(new URL('/', base));
  assert.equal(response.status, 200);
  const html = await response.text();

  assert.match(html, /<h1[^>]*>\s*Look\s*<br\s*\/?>(?:\s*)closer\.\s*<\/h1>/s);
  assert.match(html, /<img\b[^>]*src="\/illustrations\/walking-guide-poster\.png"/);
  assert.match(html, /<img\b[^>]*src="\/brand\/mark\.svg"/);
  assert.match(html, /href="\/map"[^>]*>\s*Explore\s*</);
  for (const icon of ['map', 'chat', 'profile']) {
    assert.ok(html.includes(`/icons.svg#${icon}`), `${icon} uses the approved SVG`);
  }
});

const routes = [
  ['/', 'Look closer.', 'Application preview'],
  ['/map', 'Explore', 'Map connection pending'],
  ['/chat', 'Your city guide', 'Storytelling is not connected'],
  ['/profile', 'Your CityLore.', 'No account connected'],
  ['/login', 'Sign in', 'Sign-in is not connected'],
];

for (const [path, title, state] of routes) {
  test(`preview ${path} renders its heading and honest connection state`, async () => {
    const response = await fetch(new URL(path, base));
    assert.equal(response.status, 200);
    const html = await response.text();

    const heading = html.match(/<h1[^>]*>(.*?)<\/h1>/s)?.[1]
      .replace(/<br\s*\/?>/g, ' ').replace(/\s+/g, ' ').trim();
    assert.equal(heading, title);
    if (path === '/') assert.ok(html.includes(state));
    else assert.equal(html.match(/<h2[^>]*>(.*?)<\/h2>/s)?.[1], state);
    assert.match(html, /<main[\s>]/);

    const navigation = html.match(/<nav\b[^>]*aria-label="Main navigation"[^>]*>(.*?)<\/nav>/s)?.[1];
    assert.ok(navigation, 'Main navigation must be rendered semantically');
    for (const route of ['/map', '/chat', '/profile']) {
      assert.ok(navigation.includes(`href="${route}"`));
    }
    if (path === '/chat') {
      assert.doesNotMatch(html, /<form\b|<textarea\b/, 'unconfigured chat must not offer an active composer');
      const chat = html.match(/<main\b[^>]*>(.*?)<\/main>/s)?.[1];
      assert.ok(chat, 'chat content must be inside main');
      assert.doesNotMatch(chat, /Sample conversation|Sign in|20 starter credits|href="\/login/,
        'unconfigured chat must not offer the configured guest sample, sign-in or starter-credit promise');
    }
  });
}
test('immersive surfaces reserve safe-area space above compact fixed navigation',async()=>{
 const html=await(await fetch(new URL('/map',base))).text();
 const main=html.match(/<main[^>]*>/)?.[0];
 assert.ok(main?.includes('compact:has-[[data-immersive]]:pb-[calc(92px+env(safe-area-inset-bottom))]'));
});
