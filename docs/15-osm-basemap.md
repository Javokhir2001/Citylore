# OpenStreetMap standard raster basemap

Review-only integration; default **disabled**. This is not deployment approval,
OSMF endorsement, or verification of live tile delivery. The signed-in catalog
and numbered markers remain independent of the optional basemap.

## Runtime selection and disable procedure

The server reads `CITYLORE_MAP_PROVIDER` for document policy and `/map` rendering:

- `osm-standard`: enables only `https://tile.openstreetmap.org/{z}/{x}/{y}.png`.
- `linen-vector`: the separately reviewed [Linen & Sage vector provider](19-linen-vector-basemap.md), using OpenFreeMap instead of this raster service.
- `disabled`, unset, or any other value: no tile source and self-only CSP.

This is a server runtime variable, not a `NEXT_PUBLIC_*` build variable. Changing
it requires the host's normal runtime restart/configuration rollout; a new build
is not intrinsically required. To disable, set `CITYLORE_MAP_PROVIDER=disabled`,
restart the runtime, and reload open app tabs. Verify a fresh document has no OSM
`connect-src` and the map makes no tile requests. Existing tabs retain their map
until reloaded: **this is not a real-time, instantaneous global kill switch**.
Do not change a hosted environment without separate authorization. The existing
preview configurator does not manage this setting.

Provider URLs cannot be supplied by users, queries, catalog rows or environment.
Alternatives require a reviewed enum, provider terms and scoped CSP change; there
is deliberately no arbitrary URL escape hatch or automatic fallback provider.

## Required usage-policy checklist

The operator must re-check the official policy before activation and periodically:

| Requirement | Implementation / remaining acceptance |
| --- | --- |
| Exact HTTPS standard tile URL | Built-in raster source, 256px tiles; canonical raw request match, integer z=0..19 and x/y within that zoom. No credentials in URLs, ports, alternate hosts, queries, fragments or normalized paths. |
| Visible licence credit | Persistent `© OpenStreetMap contributors` link to `/copyright` in the map's upper-left corner, including phones. Not MapLibre's collapsible attribution control. The copyright page supplies ODbL information. Do not cover/crop it in downstream screenshots. |
| Browser identification | Use the browser's genuine default User-Agent; never spoof or rotate it. `strict-origin-when-cross-origin` already sends the accurate app origin as Referer to HTTPS OSM without disclosing page paths/queries. No blanket `no-referrer`, `same-origin`, or `rel=noreferrer` on tile requests. |
| Honour cache headers | `refreshExpiredTiles=true` uses MapLibre's fetch path so Cache-Control/Expires/ETag are readable. Leave browser Request cache at `default`; no cache-busting URLs, reload/no-cache request headers, service-worker tile cache or proxy. Normal browser HTTP cache handles reuse/conditional requests. Do not enable DevTools “Disable cache” during human acceptance. |
| No bulk/offline/prefetch | Interactive viewport tiles only. No downloader, offline-save feature, tile warm-up, scheduled fetch, tile proxy, region scan or preloaded zoom stack. Do not run headless pan/zoom bots against live OSM, even for screenshots or testing. |
| Protect personal/confidential data | Tiles go directly from browser to OSMF/CDN, revealing IP address, browser metadata and viewed area. Origin-only cross-origin Referer; no catalog/chat/auth data or raw location parameters in tile URLs. `credentials: same-origin` omits credentials for this fixed cross-origin endpoint. Optional Locate me changes the viewed area and therefore the tiles shared with OSM; the UI discloses this before the map. |
| No copyright infringement | Do not import proprietary map data or imply OSM owns the independently curated story text. This integration does not change catalog content licensing. |

## Recommended policy items

- A visible “Report a map issue” link goes to
  <https://www.openstreetmap.org/fixthemap> in the same tab.
- Runtime enum selection permits disabling without source edits. Switching to a
  different provider still needs reviewed source and policy changes; arbitrary
  endpoints are intentionally not supported.
- OSM recommends publishing a contact email. The owner approved
  <mailto:javokhirshoyusupov@gmail.com> as the public operational contact; the map's
  persistent attribution/help row displays the exact address as a “Map support”
  mailto link. Project issues remain at
  <https://github.com/Javokhir2001/Citylore/issues>. This contact decision does not
  activate the provider or authorize deployment.
- Browsers negotiate HTTP/2 or HTTP/3 where the provider supports them; confirm
  the actual deployed connection during human acceptance.

## CSP and network boundary

Only `connect-src` gains the exact `https://tile.openstreetmap.org` origin, and
only when enabled. MapLibre 6.22.0 with `refreshExpiredTiles=true` fetches raster
images to read cache metadata; `img-src` remains self-only. Workers remain
self-only; no new blob/data/wildcard/script/style permissions are introduced.
The document policy is consistent across app routes because client-side App
Router navigation retains the original document CSP. Its existing cross-origin
referrer policy already emits origin only; other pages are not made to disclose
paths/queries.

`transformRequest` validates initial requests, not redirects. Browser CSP applies
to redirects too: arbitrary third-party destinations are not allowed. Existing
same-origin app access is retained. This is a browser boundary, not a server-side
URL-fetch/proxy feature. Keep the external-source allowlist and CSP together.

## Verification without live OSM traffic

- `npm run test:unit`: enum, exact tile boundary/invalid URLs, disabled source,
  raster settings, lifecycle, rendered credit/privacy and narrow CSP.
- `APP_BASE_URL=<disabled-disposable-origin> npm run test:web`: HTTP default
  policy and existing unconfigured route regressions.
- `APP_BASE_URL=<enabled-disposable-origin> OSM_EXPECT_ENABLED=true node --test tests/web/osm-policy.test.mjs`:
  enabled runtime headers on landing/map/chat without requesting tiles.
- Production build and strict typecheck use existing locked dependencies.
- Browser acceptance automation must intercept tile requests **before any enabled
  map loads**, fulfill them with an independently generated synthetic grid image,
  and fail unexpected external destinations. Never copy fetched OSM tiles into
  fixtures. Clearly label synthetic catalog/map content test-only. Verify real
  WebGL, same-origin module worker, marker/zoom targets, credit visibility and no
  overflow/CSP/errors at 320, 390, 699, 701 and 1440px plus a short phone. Inspect
  outgoing URL, origin-only Referer, genuine browser User-Agent, absent
  Cookie/Authorization/no-cache headers and Request cache=`default` against that
  fixture. Fixture fulfilment does **not** establish real OSM delivery, production
  caching, TLS/CDN behaviour, live protocol negotiation or hosted compliance.

## Human owner acceptance before production activation

Only after separate hosting/provider activation approval, in a normal visible
human-driven browser (not automation):

1. Confirm the current official policies below and that this usage remains modest
   normal interactive viewing; there is no guaranteed “free user” allowance.
2. Inspect an actual outgoing tile request: exact HTTPS host/path, browser UA,
   accurate app-origin Referer, no auth/cookies/private path/query, no no-cache
   default. Confirm the hosted CSP and worker MIME type, without weakening CSP.
3. Inspect real Cache-Control/Expires/ETag and a normal revisit's browser-cache or
   conditional-request behaviour. Do not bypass caches to force evidence.
4. Check attribution is legible and unobstructed on mobile/desktop and after
   ordinary human interaction. Confirm copyright, map-issue and privacy links.
5. Review the location disclosure before opting into location. Confirm geolocation
   is not automatic and list browsing still works after denial or tile failure.
6. Test disable/restart/reload and keep a provider migration plan. OSM can block
   without notice; community-funded tiles have no SLA or availability guarantee,
   including for paying customers. Do not promise unlimited/free production use.

## Official sources

- [Standard raster Tile Usage Policy](https://operations.osmfoundation.org/policies/tiles/)
- [Attribution Guidelines](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines)
- [Copyright and licence](https://www.openstreetmap.org/copyright)
- [OSMF Privacy Policy](https://osmfoundation.org/wiki/Privacy_Policy)
- [OSMF Terms of Use](https://osmfoundation.org/wiki/Terms_of_Use)

The standard-raster policy does not authorize other OSM services (including
Nominatim or vector tiles). No geocoding, routing or other service is added.
