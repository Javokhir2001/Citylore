# Landmark map marker style

CityLore uses original, owner-approved Amir Temur V3 and TV Tower V2 illustrations. Master and small optical variants are supplied in `public/landmarks/`; use the small variants on the map. These are simplified interpretations, not official logos, traced photographs or measured architectural drawings.

## Drawing and interaction contract

- Common 96×96 grid, ground baseline y=88, geographic anchor **(48,88)**. At 48 CSS pixels this is (24,44); a bottom-anchored 48px MapLibre target uses offset (0,4). Do not place the file’s bottom edge at the geographic point.
- Visible artwork box and native button target: 48×48px. Round caps/joins, main contours about 1.8–2.4 master units. Small variants omit secondary details that merge at map size.
- Quiet ink `#181B19`, canvas `#FCFCFA`, surface `#F0F1ED`. Terracotta `#E7A681` and sage `#91B7AE` are illustration fills only, not text or interaction-state colors.
- Selection has an ink enclosure and 1.10× artwork scale around the ground anchor. Keyboard focus uses a separate outward ink outline; neither state relies on color alone. Native Enter/Space activates, Escape closes and restores marker focus.
- Full place names remain in accessible button names, native titles, the places list and popup. The image inside the named control has empty alt text. Names never enter SVG or HTML markup.
- Map assets are selected by exact catalog UUID, not a fuzzy place name or server-provided path. Unillustrated places, including Stockholm, use the neutral generic landmark; they are not represented as the Tashkent statue. No individual-place number badges. Real multi-place clustering would require explicit cluster naming and a route to every member; it is not implemented here.
- Safe static geometry only: no scripts, event handlers, text, stylesheets, animation, external references, embedded images/fonts or foreignObject. Load reviewed same-origin SVGs as images; never inject untrusted SVG or innerHTML.
- Keep each place reachable through the named list. Artwork approval does not establish catalog coordinates, access, hours or prices. Preserve permanent attribution and popup/read-more/sign-in-return behavior.

## Illustration references

Official tourism photographs were viewed for silhouette only and are not redistributed:

- [Amir Temur Square](https://uzbekistan.travel/en/o/sqvare-of-amir-temur/): upright rider, raised arm, shoulder cloak, right-facing horse and low stepped plinth.
- [Tashkent TV tower](https://uzbekistan.travel/en/o/tashkent-tv-tower/): slender shaft, needle, unequal observation rings and three sweeping supports.

## Tower catalog provenance

The official tourism page supports the 375-metre height, central trunk/lattice/tripod structure, construction beginning in 1978 and completion in January 1985. The story is an original short summary; it makes no opening-hours, price, accessibility or current-admission promise.

The page links [Google Maps tower feature CID 6046155356754967463](https://www.google.com/maps?cid=6046155356754967463). The linked feature resolves to `!8m2!3d41.345569!4d69.284603`, and its pin was visually checked on the triangular tower footprint. Use longitude **69.284603**, latitude **41.345569** as a landmark feature point, **not a verified visitor entrance or survey coordinate**. The iframe’s different view center (longitude 69.28241431542446) is not the place point. No OpenStreetMap geodata was imported into the catalog.

The additive seed adds the tower UUID ending `0002`, preserving the square UUID ending `0001`, historic migrations, Stockholm data, RLS and invoker discovery RPCs. Two published Tashkent landmarks are expected after applying that seed; asset files alone do not update a hosted database.

## Acceptance

Use synthetic tiles for automated browser tests, not public OSM tile traffic. Check 320/390/699/701/1440px and a short phone: artwork identity, 44px-plus targets, ground anchoring, structural selection/focus, safe hostile names, list/marker identity, popup/read-more and sign-in return. Keep live map-provider and hosted database acceptance separate.
