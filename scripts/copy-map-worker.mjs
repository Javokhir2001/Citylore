import { mkdir, readFile, copyFile } from 'node:fs/promises';

// This build step never downloads or executes the dependency. It publishes only
// the separately bundled CSP worker from the installed, reviewed exact version.
const root = new URL('../', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('node_modules/maplibre-gl/package.json', root), 'utf8'));
if (manifest.name !== 'maplibre-gl' || manifest.version !== '6.22.0') throw new Error('Unexpected MapLibre package; expected maplibre-gl@6.22.0');
await mkdir(new URL('public/maplibre/', root), { recursive: true });
await copyFile(new URL('node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs', root),
  new URL('public/maplibre/maplibre-gl-worker-6.22.0.mjs', root));
await copyFile(new URL('node_modules/maplibre-gl/LICENSE.txt', root), new URL('public/maplibre/LICENSE.txt', root));
console.log('Copied self-hosted MapLibre 6.22.0 module worker and license.');
