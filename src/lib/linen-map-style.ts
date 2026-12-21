import type { StyleSpecification, LayerSpecification, ExpressionSpecification } from 'maplibre-gl';

/** Original CityLore cartography for the OpenMapTiles schema, not frozen study geometry.
 * No downloaded style, raster relief, sprite artwork, or third-party JS is embedded. */
export function linenMapStyle(): StyleSpecification {
  const colors = { land: '#F5F2EA', building: '#DED7C9', park: '#D9E0C8', parkline: '#BFC9AE', water: '#C4D8D2', road: '#FCFCFA', edge: '#C8C4B8', path: '#B5BFA4', label: '#575A4F' };
  const name: ExpressionSpecification = ['coalesce', ['get', 'name'], ['get', 'name:latin'], ['get', 'name_en']];
  const labelPaint = { 'text-color': colors.label, 'text-halo-color': colors.land, 'text-halo-width': 1.5 };
  const layers: LayerSpecification[] = [
    { id: 'linen-land', type: 'background', paint: { 'background-color': colors.land } },
    { id: 'linen-landcover', type: 'fill', source: 'openmaptiles', 'source-layer': 'landcover', filter: ['in', 'class', 'wood', 'grass'], paint: { 'fill-color': colors.park, 'fill-opacity': 0.55 } },
    { id: 'linen-green-landuse', type: 'fill', source: 'openmaptiles', 'source-layer': 'landuse', filter: ['in', 'class', 'park', 'cemetery', 'recreation_ground', 'village_green'], paint: { 'fill-color': colors.park } },
    { id: 'linen-park', type: 'fill', source: 'openmaptiles', 'source-layer': 'park', paint: { 'fill-color': colors.park, 'fill-outline-color': colors.parkline } },
    { id: 'linen-water', type: 'fill', source: 'openmaptiles', 'source-layer': 'water', paint: { 'fill-color': colors.water } },
    { id: 'linen-waterway', type: 'line', source: 'openmaptiles', 'source-layer': 'waterway', paint: { 'line-color': colors.water, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.5, 16, 4] } },
    { id: 'linen-building', type: 'fill', source: 'openmaptiles', 'source-layer': 'building', minzoom: 13, paint: { 'fill-color': colors.building, 'fill-outline-color': colors.edge } },
  ];
  // Draw tunnels below surface streets, bridges above them. Geometry is never moved.
  for (const structure of ['tunnel', 'surface', 'bridge']) {
    for (const [kind, classes, minzoom, width] of [
      ['minor', ['minor', 'service', 'track'], 12, 5],
      ['secondary', ['secondary', 'tertiary'], 8, 8],
      ['major', ['motorway', 'trunk', 'primary'], 5, 11],
    ] as const) {
      const filter: ExpressionSpecification = ['all', ['in', ['get', 'class'], ['literal', [...classes]]], structure === 'surface' ? ['!', ['in', ['get', 'brunnel'], ['literal', ['bridge', 'tunnel']]]] : ['==', ['get', 'brunnel'], structure]];
      for (const casing of [true, false]) {
        const edge = casing ? 1.4 : 0;
        const lineWidth: ExpressionSpecification = ['interpolate', ['exponential', 1.5], ['zoom'], 5, 0.4 + edge, 12, width / 3 + edge, 16, width + edge, 19, width * 4 + edge];
        layers.push({
        id: `linen-${structure}-${kind}-${casing ? 'edge' : 'road'}`, type: 'line', source: 'openmaptiles', 'source-layer': 'transportation', minzoom, filter,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': casing ? colors.edge : colors.road, 'line-width': lineWidth, 'line-opacity': structure === 'tunnel' ? 0.55 : 1 },
      });
      }
    }
  }
  layers.push(
    { id: 'linen-path', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation', minzoom: 13, filter: ['in', 'class', 'path'], paint: { 'line-color': colors.path, 'line-width': ['interpolate', ['linear'], ['zoom'], 13, 1, 18, 3], 'line-dasharray': [2, 2] } },
    { id: 'linen-rail', type: 'line', source: 'openmaptiles', 'source-layer': 'transportation', minzoom: 10, filter: ['in', 'class', 'rail', 'transit'], paint: { 'line-color': colors.edge, 'line-width': 1, 'line-dasharray': [3, 2] } },
    { id: 'linen-road-label', type: 'symbol', source: 'openmaptiles', 'source-layer': 'transportation_name', minzoom: 12, layout: { 'symbol-placement': 'line', 'symbol-spacing': 220, 'text-field': name, 'text-font': ['Noto Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 12, 11, 16, 14], 'text-max-angle': 35 }, paint: labelPaint },
    { id: 'linen-park-label', type: 'symbol', source: 'openmaptiles', 'source-layer': 'park', minzoom: 13, layout: { 'text-field': name, 'text-font': ['Noto Sans Regular'], 'text-size': 12, 'text-max-width': 9 }, paint: labelPaint },
    { id: 'linen-water-label', type: 'symbol', source: 'openmaptiles', 'source-layer': 'water_name', minzoom: 8, layout: { 'text-field': name, 'text-font': ['Noto Sans Regular'], 'text-size': 12, 'text-max-width': 9 }, paint: labelPaint },
    { id: 'linen-place-label', type: 'symbol', source: 'openmaptiles', 'source-layer': 'place', layout: { 'text-field': name, 'text-font': ['Noto Sans Regular'], 'text-size': ['interpolate', ['linear'], ['zoom'], 2, 11, 8, 14, 14, 17], 'text-max-width': 9, 'text-padding': 8 }, paint: labelPaint },
  );
  return { version: 8, name: 'CityLore Linen & Sage', glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf', sources: { openmaptiles: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } }, layers };
}
