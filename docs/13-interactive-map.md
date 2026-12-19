# Interactive map slice

`/map` uses the authenticated same-origin `/api/map` and `/api/map/place`
endpoints. The browser never receives a backend token. Reads are private/no-store
and never write session cookies. SQL RPCs are invoker-only and available only to
`authenticated`; published POIs also require an active city, including direct
reads and the existing nearby RPC. There is no production seed content.

## Browse and privacy

Choose a city, pan/zoom the canvas, then select a numbered marker or the equivalent
keyboard-accessible list entry. The selected card shows the curated story and
validated HTTPS source links, and links to `/chat?poi=<id>`. Text is rendered as
text, not HTML/Markdown. Source URLs are navigation links only, never fetched by
the server. Drafts, photo keys and arbitrary upstream fields are not forwarded.

Catalog requests accept a city identifier only, with no coordinate inputs. Each
request returns at most 20 active cities and 100 published POIs for one city;
the list states that bound. Detail requests accept exactly one UUID. Unknown,
duplicate and oversized query inputs are rejected. Transport and client deadlines
are bounded. Superseded loads/details are aborted and late responses cannot
replace the current selection. Account changes use a new empty in-memory store.

Location is optional: only **Use my location** invokes one bounded browser
`getCurrentPosition` request. It changes the local camera, without sending,
persisting or watching coordinates. The selected-city catalog stays unchanged.
Denied/unavailable GPS leaves manual browse available.

## Tile-provider approval gate

**No tile provider is selected or enabled by this change.** The resource allowlist
in `src/lib/map-renderer.ts` is intentionally empty, and `connect-src`/`img-src`
remain self-only. The live MapLibre canvas displays POI markers on the Quiet
background without a basemap. The UI says tiles are disabled; it does not invent
map data. Arbitrary endpoints/style URLs from environment, query or catalog data
are never accepted.

Enabling tiles requires a separate approved provider decision covering exact
resource templates/origins, attribution, authorization, costs and location/data
transmission. Add only those exact resources, a bounded built-in style and the
corresponding narrow CSP entries together. Do not enable deployment or default
to public third-party tiles as part of that work. This branch does **not** claim
live basemap integration acceptance.

## Build integration

`maplibre-gl@6.22.0` is declared directly in the frozen lockfile. Both `dev` and
`build` explicitly run `node scripts/copy-map-worker.mjs`; adapter packaging calls
that same build script. Generated `public/maplibre/` is ignored in Git but included
in hosting output. The copy step checks package name/version, copies the worker
without executing it, and includes its license before packaging.

MapLibre **6.22.0** ships `dist/maplibre-gl.mjs` and
`dist/maplibre-gl-worker.mjs`, not the older `maplibre-gl-csp.js` or
`maplibre-gl-csp-worker.js` files. The lazy standard ESM import is used with
`setWorkerUrl('/maplibre/maplibre-gl-worker-6.22.0.mjs')` before creating a map.
`worker-src 'self'` allows the separately hosted module worker without `blob:`,
`unsafe-eval`, inline scripts or a weakened style policy. Navigation controls use
44px targets and CSS text icons instead of requiring data-image CSP permission.
Verify the worker is served with a JavaScript MIME type in the final host.

## Acceptance lanes

Focused Node behavior tests cover API contracts, managed identity boundary,
geometry/projection/source validation, stale requests, timeout, location consent,
renderer lifecycle through an injected MapLibre boundary, rendered accessible
list/detail UI, and worker artifact bytes/license. Database tests run actual
canonical migrations and restricted-role RPC/RLS reads. The committed smoke includes
map RPC pristine guards, exact cleanup before table/role cleanup, and final absence
readbacks for `public.map_cities()`, `public.map_pois(text)`, and
`public.map_poi_detail(uuid)`. Cluster-global roles are verified as restricted and
reused when present; only roles created by the suite are removed.

Before release, additionally exercise real WebGL/module-worker behavior, CSP
reports, keyboard pan/zoom/markers, denied GPS, sign-out during pending requests,
chat deep-link integration and 320px/phone/desktop layouts in a browser. Mocked
renderer and server-rendered component tests do not establish these browser or
hosted behaviors. No live tiles or cloud/inference calls are part of deterministic
tests.
