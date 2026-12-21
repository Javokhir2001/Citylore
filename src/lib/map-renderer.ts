import type * as MapLibre from 'maplibre-gl';
import { linenMapStyle } from './linen-map-style.ts';
import type { MapCity, MapPoi } from './map-contract.ts';

export const mapWorkerUrl = '/maplibre/maplibre-gl-worker-6.22.0.mjs';
export type MapProvider = 'disabled' | 'osm-standard' | 'linen-vector';
export function mapResourceRequest(url: string, provider: MapProvider = 'disabled') {
  if (url.trim() !== url) throw new Error('MAP_RESOURCE_NOT_APPROVED');
  if (provider === 'linen-vector') {
    // Exact public service paths only. Weekly dataset names may rotate; styles,
    // sprites, relief, credentials, query strings and normalized paths cannot pass.
    const vector = /^https:\/\/tiles\.openfreemap\.org\/planet\/(\d{8}_\d{6}_pt)\/(0|[1-9]\d?)\/(0|[1-9]\d{0,4})\/(0|[1-9]\d{0,4})\.pbf$/.exec(url);
    const glyph = /^https:\/\/tiles\.openfreemap\.org\/fonts\/(?:Noto Sans Regular|Noto%20Sans%20Regular)\/(0|[1-9]\d{0,6})-(0|[1-9]\d{0,6})\.pbf$/.exec(url);
    const validVector = vector && Number(vector[2]) <= 14 && Number(vector[3]) < 2 ** Number(vector[2]) && Number(vector[4]) < 2 ** Number(vector[2]);
    // MapLibre substitutes the fontstack with literal spaces before transformRequest;
    // the browser encodes them on the wire. Accept only that exact canonical form
    // (and its already-encoded equivalent), never arbitrary whitespace/path input.
    const validGlyph = glyph && Number(glyph[1]) % 256 === 0 && Number(glyph[2]) === Number(glyph[1]) + 255 && Number(glyph[2]) <= 1114111;
    if (url !== 'https://tiles.openfreemap.org/planet' && !validVector && !validGlyph) throw new Error('MAP_RESOURCE_NOT_APPROVED');
    return { url, credentials: 'same-origin' as const };
  }
  // Match raw bytes, not URL-normalized paths, credentials or default ports.
  const tile = /^https:\/\/tile\.openstreetmap\.org\/(0|[1-9]\d?)\/(0|[1-9]\d*)\/(0|[1-9]\d*)\.png$/.exec(url);
  if (provider !== 'osm-standard' || !tile) throw new Error('MAP_RESOURCE_NOT_APPROVED');
  const z = Number(tile[1]), x = Number(tile[2]), y = Number(tile[3]);
  if (z > 19 || x >= 2 ** z || y >= 2 ** z) throw new Error('MAP_RESOURCE_NOT_APPROVED');
  // MapLibre's typed credential modes: same-origin omits cookies/auth for OSM.
  // Leave browser cache/referrer/UA defaults intact; never append private data.
  return { url, credentials: 'same-origin' as const };
}
type Library = typeof MapLibre;
export type MapAnchor = { id: string; x: number; y: number };
type MountOptions = {
  onAnchor?: (anchor: MapAnchor | null) => void;
  provider?: MapProvider;
  container: HTMLElement; city: MapCity; pois: MapPoi[]; onSelect: (id: string) => void; onError: () => void; canvasColor?: string;
  loadLibrary?: () => Promise<Library>; createButton?: () => HTMLButtonElement;
};
export async function mountMap({ container, city, pois, onSelect, onAnchor, onError, canvasColor = 'transparent', provider = 'disabled',
  loadLibrary = async () => await import('maplibre-gl'),
  createButton = () => document.createElement('button') }: MountOptions) {
  const library = await loadLibrary();
  library.setWorkerUrl(mapWorkerUrl);
  const map = new library.Map({
    container, center: [city.longitude, city.latitude], zoom: city.default_zoom,
    minZoom: 0, maxZoom: 19, attributionControl: false,
    refreshExpiredTiles: true, cancelPendingTileRequestsWhileZooming: true,
    collectResourceTiming: false, renderWorldCopies: false,
    style: provider === 'linen-vector' ? linenMapStyle() : { version: 8,
      sources: provider === 'osm-standard' ? { osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, minzoom: 0, maxzoom: 19 } } : {},
      layers: [{ id: 'quiet-canvas', type: 'background', paint: { 'background-color': canvasColor || 'transparent' } },
        ...(provider === 'osm-standard' ? [{ id: 'osm', type: 'raster' as const, source: 'osm' }] : [])] },
    transformRequest: url => mapResourceRequest(url, provider),
  });
  const markers: MapLibre.Marker[] = [];
  const buttons = new Map<string, HTMLButtonElement>();
  let selected: MapPoi | undefined;
  function reportAnchor() {
    if (!onAnchor || !selected) return;
    const point = map.project([selected.longitude, selected.latitude]);
    onAnchor({ id: selected.id, x: point.x, y: point.y });
  }
  function closePopup(restoreFocus = false) {
    const previous = selected;
    selected = undefined;
    if (previous && onAnchor) map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
    buttons.forEach(button => button.setAttribute('aria-pressed', 'false'));
    onAnchor?.(null);
    if (restoreFocus && previous) buttons.get(previous.id)?.focus({ preventScroll: true });
  }
  function select(id: string) {
    const poi = pois.find(item => item.id === id);
    if (!poi) return;
    selected = poi;
    buttons.forEach((button, key) => button.setAttribute('aria-pressed', String(key === id)));
    if (onAnchor) {
      // Make room above the marker without animated motion or changing zoom.
      const height = map.getContainer().clientHeight;
      map.jumpTo({ center: [poi.longitude, poi.latitude], padding: { top: Math.max(0, height - 96), bottom: 0, left: 0, right: 0 } });
      reportAnchor();
    }
  }
  try {
    map.addControl(new library.NavigationControl({ showCompass: false }), 'top-right');
    map.on('error', onError);
    if (onAnchor) {
      map.on('move', reportAnchor);
      map.on('resize', () => { if (selected) select(selected.id); });
    }
    pois.forEach(poi => {
      const button = createButton();
      button.type = 'button';
      button.className = 'citylore-landmark-marker';
      // Static client allowlist: catalog text never supplies markup or asset URLs.
      const assets: Readonly<Record<string, string>> = {
        '8a9db2e0-2001-4a01-8a01-000000000001': '/landmarks/amir-temur-square-small.svg',
        '8a9db2e0-2001-4a01-8a01-000000000002': '/landmarks/tashkent-tv-tower-small.svg',
      };
      const image = button.ownerDocument.createElement('img');
      image.src = (Object.hasOwn(assets, poi.id) ? assets[poi.id] : undefined) ?? '/landmarks/landmark-generic.svg';
      image.alt = '';
      image.width = 48;
      image.height = 48;
      image.draggable = false;
      button.append(image);
      button.title = poi.name;
      button.setAttribute('aria-label', `Select ${poi.name}`);
      button.setAttribute('aria-pressed', 'false');
      button.setAttribute('aria-haspopup', 'dialog');
      buttons.set(poi.id, button);
      button.addEventListener('click', () => { select(poi.id); onSelect(poi.id); });
      const marker = new library.Marker({ element: button, anchor: 'bottom', offset: [0, 4] });
      markers.push(marker);
      marker.setLngLat([poi.longitude, poi.latitude]).addTo(map);
    });
  } catch (error) {
    for (const marker of markers) { try { marker.remove(); } catch { /* finish cleanup */ } }
    try { map.remove(); } catch { /* preserve original initialization error */ }
    throw error;
  }
  return {
    select, closePopup,
    center(longitude: number, latitude: number) {
      if (Number.isFinite(longitude) && Number.isFinite(latitude) && Math.abs(longitude) <= 180 && Math.abs(latitude) <= 90) {
        map.jumpTo({ center: [longitude, latitude], zoom: 14 });
      }
    },
    remove() { markers.forEach(marker => marker.remove()); map.remove(); },
  };
}
