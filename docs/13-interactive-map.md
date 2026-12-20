# Interactive map slice

`/map` uses the public, read-only same-origin `/api/map` and `/api/map/place`
endpoints. The BFF uses only the publishable key with a fresh anonymous SDK client,
never a service-role proxy or a browser identity. Reads are private/no-store and
never write session cookies. The three bounded map SQL RPCs are invoker-only and
available to `anon` and `authenticated`. Both roles see only published POIs in
active cities; the existing nearby RPC remains authenticated-only. Public column
grants exclude drafts and operational/private content. See [public discovery](17-public-discovery.md). Stockholm's six-place launch catalog is
defined in `migrations/20261219180000_seed_stockholm_catalog.sql`.

## Browse and privacy

Choose a city, pan/zoom the canvas, then select a numbered marker or the equivalent
keyboard-accessible list entry. Selection opens a small, non-modal preview anchored
above the selected marker. Its title and short overview come immediately from the
current catalog, while the full story loads separately. **Read more** reveals and
focuses the matching full-story section (including the independently scrolling
desktop detail panel), respecting reduced motion. A pending read is cancelled by
another selection, a city/account change, or dismissing the preview. The close
control and Escape return focus to the marker; all preview controls have at least
44px targets. The selected marker remains visibly distinct. Popup bounds account
for permanent attribution and map edges, including viewport resizing.

**Chat about building** links to `/chat?poi=<id>` using the selected catalog UUID;
chat still validates active/published context through its existing backend path.
The full story retains curated source links and its own chat action. Text is rendered as
text, not HTML/Markdown. Source URLs are navigation links only, never fetched by
the server. Drafts, photo keys and arbitrary upstream fields are not forwarded.

Catalog requests accept a city identifier only, with no coordinate inputs. Each
request returns at most 20 active cities and 100 published POIs for one city;
the list states that bound. Detail requests accept exactly one UUID. Unknown,
duplicate and oversized query inputs are rejected. Transport and client deadlines
are bounded. Superseded loads/details are aborted and late responses cannot
replace the current selection. Account changes use a new empty in-memory store.

Location is optional: only **Locate me** invokes one bounded browser
`getCurrentPosition` request. It changes the camera without persisting or watching
coordinates or sending them to the catalog. When the OSM basemap is enabled,
centering changes the tile area requested directly from OSM, revealing that area
and the visitor's IP address to the tile service. The selected-city catalog stays unchanged.
Denied/unavailable GPS leaves manual browse available.

## Stockholm launch catalog

The additive seed introduces one active city and six published places: City Hall,
Vasa Museum, the Royal Palace, Fotografiska, Monteliusvägen and Skansen. Story
copy is original, short visitor-facing writing grounded in official attraction
sources; every row also links to its official source in the place detail.
Coordinates are the reviewed OpenStreetMap objects recorded in the migration,
attributed as **Data © OpenStreetMap contributors, ODbL 1.0** with links to the
individual objects. Both the city and all six places must be present before
authors can rely on the catalog; `ON CONFLICT` makes rerunning the seed harmless.

| Place | Category | Factual anchor |
| --- | --- | --- |
| Stockholm City Hall | landmark | Waterfront civic building with official guided tours and a tower |
| Vasa Museum | museum | Ship sank on its maiden voyage in 1628, was salvaged in 1961, and opened to public exhibition in 1962 |
| The Royal Palace | landmark | The King’s official residence, designed in baroque style by Nicodemus Tessin |
| Fotografiska | museum | Photography, art and culture at Stadsgårdshamnen 22 |
| Monteliusvägen | street | Approximately 500 metres of ridge-top walking on Södermalm |
| Skansen | museum | Artur Hazelius founded the open-air museum in 1891 |

The public map additionally requires the preview's backend runtime configuration
and a signed-in visitor. This seed does not approve map tiles, add photos,
enable AI, or verify hosted auth/Data API/RLS behavior.

## Tile-provider approval gate

Tiles remain disabled by default. A reviewed `osm-standard` provider now supplies
the fixed standard OSM raster template, strict coordinate allowlist, persistent
credit and privacy notice. The server runtime enum `CITYLORE_MAP_PROVIDER` controls
selection; arbitrary endpoint/style URLs from environment, query or catalog data
are never accepted. When enabled only `connect-src` gains the exact tile origin;
image and worker permissions remain self-only. Disabled maps still show catalog
markers on the Quiet background. See [OSM basemap policy and human acceptance](15-osm-basemap.md)
for required/recommended policy items, activation/disable semantics and fixture-only
automation. Implementation is not deployment approval or live delivery acceptance.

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
