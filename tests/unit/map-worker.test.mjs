import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createDocumentPolicy } from '../../src/server/security-policy.ts';

test('map worker is explicitly copied from pinned package and permitted only from self', async () => {
  const path = new URL('../../scripts/copy-map-worker.mjs', import.meta.url);
  assert.ok(await stat(path).catch(() => null), 'map worker copy build step must exist');
  await promisify(execFile)(process.execPath, [path.pathname]);
  const source = await readFile(new URL('../../node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url));
  const copied = await readFile(new URL('../../public/maplibre/maplibre-gl-worker-6.22.0.mjs', import.meta.url));
  assert.ok(source.equals(copied));
  const license = await readFile(new URL('../../node_modules/maplibre-gl/LICENSE.txt', import.meta.url));
  const publishedLicense = await readFile(new URL('../../public/maplibre/LICENSE.txt', import.meta.url)).catch(() => null);
  assert.ok(publishedLicense && license.equals(publishedLicense), 'self-hosted worker must include its license');
  const policy = createDocumentPolicy(false).contentSecurityPolicy;
  assert.match(policy, /(?:^|; )worker-src 'self';/);
  assert.doesNotMatch(policy, /blob:|unsafe-eval|https:\/\/.*tile/);
});
test('Quiet zoom icon overrides outrank the installed library selectors without data image CSP',async()=>{
 const css=await readFile(new URL('../../src/app/map/map.css',import.meta.url),'utf8');
 for(const action of ['in','out'])assert.ok(css.includes(`.citylore-map .maplibregl-ctrl button.maplibregl-ctrl-zoom-${action} .maplibregl-ctrl-icon`));
 assert.match(css,/background-image: none/);
});
