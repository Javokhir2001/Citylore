# Linen & Sage OSM vector basemap

Review-only, **disabled by default**. No hosted setting, deployment, paid service,
account, API key, database, geocoder, routing or AI integration is added. There is
no automatic switch to ArcGIS or another provider.

## Provider activation is a separate owner decision

`CITYLORE_MAP_PROVIDER` is a server runtime enum used for both document CSP and
`/map` rendering:

- unset, `disabled`, or any unrecognized value: no basemap requests, self-only CSP;
- `osm-standard`: the existing OSM standard raster integration remains unchanged;
- `linen-vector`: the local Linen & Sage style uses OpenFreeMap's public vectors.

After separate activation approval, setting `linen-vector` requires the host's
normal runtime restart/configuration rollout and a fresh page/tab reload, not a
new dependency or intrinsically a rebuild. To disable, set `disabled`, restart,
and reload. Already open tabs retain their previous map and document CSP; this
is not an instantaneous global kill switch. Do not change hosted variables as
part of PR review. Published markers, selection, city browsing, place previews,
keyboard focus, optional location and account boundaries remain independent.
A provider outage preserves the catalog/list, not a usable street basemap.

## Cartography and provenance

`src/lib/linen-map-style.ts` authors an original, local MapLibre v8 style object,
bundled with the application rather than loading executable code or a remote
style. It uses actual OpenMapTiles vector geometry globally, not fixed study
coordinates, screenshots or a frozen 1 km crop. City coordinates and zoom still
come from the selected catalog city, including Tashkent and Stockholm.

The approved colors are land `#F5F2EA`, buildings `#DED7C9`, parks `#D9E0C8`,
park outlines `#BFC9AE`, water `#C4D8D2`, roads `#FCFCFA`, road edges `#C8C4B8`,
paths `#B5BFA4`, labels `#575A4F`. Road classes retain hierarchy, tunnel/surface/
bridge ordering, minor streets, service roads and dashed paths. Building fills
start at zoom 13; road names start at zoom 12 with ordinary collision handling,
not suppressed street labels. Local names are preferred with Latin/English
fallbacks. Coverage, available names and collisions depend on source data/zoom.
No Natural Earth raster/shading, 3D building extrusion or sprite is needed.
Existing CityLore landmark artwork is unchanged.

The OpenFreeMap Positron metadata was inspected as a schema/service reference,
not vendored or recolored as a derivative style. The service's TileJSON reported
OpenMapTiles schema version `3.16.0`, source zoom 0–14, world bounds, and dataset
`20261214_190122_pt` at implementation review. The application resolves `/planet`
so weekly dataset rotation works within the approved timestamp path format;
MapLibre overzooms source data through the existing map maximum zoom 19.
Provider format changes fail closed and require a reviewed allowlist update.
MapLibre remains the installed `6.22.0` with its same-origin module worker and
copied license; no new packages or downloaded JS are used.

### Attribution and licenses

A permanent, non-collapsing map overlay links **OpenFreeMap**, **© OpenMapTiles**,
and **© OpenStreetMap contributors**. OpenMapTiles and OSM credit are required;
OpenFreeMap credit is optional but included. Map-issue and approved support
links remain available. The vector support link uses a short label on phones;
its approved mailto target is unchanged.

OSM data is ODbL; OpenMapTiles code is BSD-3-Clause and its cartographic design
CC BY 4.0. OpenFreeMap infrastructure is MIT. The hosted Noto Sans glyphs are
SIL OFL 1.1; they are not bundled as app UI fonts or copied into this repository.
OpenFreeMap's upstream Positron style separately credits CartoDB/Stamen/Paul
Norman (CC BY 3.0), with BSD-3-Clause code and CC BY 4.0 design. No upstream style
or sprite files are redistributed here. This integration does not change the
licensing or provenance of the independently curated place stories.

## Narrow network and privacy boundary

Only `https://tiles.openfreemap.org` is added to **connect-src**, only in
`linen-vector` mode, consistently across app documents so client navigation
works. Scripts, workers, images and UI fonts retain their existing self-only
origin boundaries and nonce policy. No wildcard, blob, data, eval, external
worker or extra script origin is introduced.

The renderer validates canonical raw URLs before parsing/normalization:

- exact `https://tiles.openfreemap.org/planet` TileJSON;
- `/planet/YYYYMMDD_HHMMSS_pt/{z}/{x}/{y}.pbf`, integer z 0–14 and bounded x/y;
- `/fonts/Noto%20Sans%20Regular/{start}-{end}.pbf`, aligned 256-codepoint
  ranges in 0–1114111, only the one used font stack. MapLibre passes the
  fontstack with literal spaces before URL encoding; accept only that exact
  canonical template and its encoded equivalent, not arbitrary whitespace.

Styles, sprites, relief, other font stacks, alternate hosts/ports, credentials,
queries, fragments, unapproved whitespace, traversal and noncanonical coordinates are
rejected. No arbitrary URL setting is accepted. The allowlist checks initial
requests; browser CSP also restricts redirects. There is no server tile proxy.
`credentials: same-origin` omits application cookies/auth for the fixed external
origin; no catalog, story, account, conversation or location fields are appended.
Browser HTTP cache defaults are retained, without prefetch, no-cache headers,
cache busting, bulk downloads, offline storage or service-worker tile caching.

The browser communicates directly with OpenFreeMap/its CDN, exposing IP address,
requested map area, glyph ranges, browser headers and the app's **origin-only**
Referer under `strict-origin-when-cross-origin`. The provider's privacy policy
also describes Cloudflare/Hetzner processing and error/security logs. Do not
promise anonymous/offline maps or that no third party receives location-related
information: optional Locate me changes the requested area even without sending
a separate latitude/longitude field. The UI discloses this before the map and
links the actual provider's privacy policy. Location remains opt-in and is not
sent to the catalog.

## Free public-service terms, not guaranteed capacity

OpenFreeMap says commercial use is allowed, without registration, keys or per-map
billing on its free public instance. It is provided as-is, with **no SLA or
availability guarantee**, and can be discontinued. Free hosting is distinct
from open-data licensing. Recheck the current terms before activation. The
2026-12-19 terms prohibit automated collection except specifically bounded,
user-initiated offline downloads; CityLore implements no offline download path.
Do not run automated live map browsing, pan/zoom, screenshot bots or bulk tile
collection. A future paid/custom offering needs a new explicit owner decision.

## Verification and human acceptance

Use existing installed/locked dependencies in an isolated runner. Unit tests
cover the provider enum, palette/source/label invariants, actual installed style
specification, bounded URL rejection, credential mode, CSP, attribution and
privacy. Run the full unit suite, strict typecheck and production build.

Production HTTP checks (no tile requests):

- `APP_BASE_URL=<unconfigured-disabled-preview> npm run test:web`
- `APP_BASE_URL=<vector-preview> MAP_EXPECT_PROVIDER=linen-vector node --test tests/web/osm-policy.test.mjs`
- `APP_BASE_URL=<raster-preview> OSM_EXPECT_ENABLED=true node --test tests/web/osm-policy.test.mjs`
- `APP_BASE_URL=<configured-disabled-preview> node --test tests/web/osm-policy.test.mjs`

Automated browser QA must intercept **before navigation**, fulfill TileJSON,
vector and glyph requests with independently generated synthetic fixtures, and
reject unexpected external requests. No sprite is configured or fetched. Label
these fixtures and catalog rows test-only. Verify real WebGL/module worker,
visible rendered road labels, all required attribution, privacy, zoom controls,
marker Enter/Space selection, popup dismissal/focus return, city changes,
location denial and graceful provider failure. Inspect screenshots and overflow
at 320, 390, 699, 701, 1440px and a short phone, including focused overlays.
Synthetic tests establish rendering/security behavior, **not live map coverage**.

Before activation, a human owner must check live Tashkent and Stockholm streets,
buildings, local glyphs, label density and correctness at useful zoom levels;
review actual request headers, worker MIME/CSP, TLS/CDN delivery/cache behavior
without disabling cache; verify attribution and location consent; and exercise
disable/restart/reload. This human live-service acceptance remains unverified by
automation. No hosted deployment or provider availability is implied by a PR.

## Official references reviewed

- [OpenFreeMap home, free/commercial use, attribution and SLA](https://openfreemap.org/)
- [Custom-style and MapLibre quick start](https://openfreemap.org/quick_start/)
- [Terms of service](https://openfreemap.org/tos/)
- [Privacy policy](https://openfreemap.org/privacy/)
- [TileJSON/schema metadata](https://tiles.openfreemap.org/planet)
- [Upstream component/style/font licenses](https://github.com/hyperknot/openfreemap/blob/main/LICENSE.md)
- [OSM copyright and ODbL](https://www.openstreetmap.org/copyright)
- [Existing standard-raster policy](15-osm-basemap.md)
