import type * as MapLibre from 'maplibre-gl';
import type { MapCity, MapPoi } from './map-contract.ts';

export const mapWorkerUrl = '/maplibre/maplibre-gl-worker-6.22.0.mjs';
export type MapProvider = 'disabled' | 'osm-standard';
export function mapResourceRequest(url: string, provider: MapProvider = 'disabled') {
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
type MountOptions = {
  provider?: MapProvider;
  container: HTMLElement; city: MapCity; pois: MapPoi[]; onSelect: (id: string) => void; onError: () => void; canvasColor?: string;
  loadLibrary?: () => Promise<Library>; createButton?: () => HTMLButtonElement;
};
export async function mountMap({ container, city, pois, onSelect, onError, canvasColor = 'transparent', provider = 'disabled',
  loadLibrary = async () => await import('maplibre-gl'),
  createButton = () => document.createElement('button') }: MountOptions) {
  const library = await loadLibrary();
  library.setWorkerUrl(mapWorkerUrl);
  const map = new library.Map({
    container, center: [city.longitude, city.latitude], zoom: city.default_zoom,
    minZoom: 0, maxZoom: 19, attributionControl: false,
    refreshExpiredTiles: true, cancelPendingTileRequestsWhileZooming: true,
    collectResourceTiming: false, renderWorldCopies: false,
    style: { version: 8,
      sources: provider === 'osm-standard' ? { osm: { type: 'raster', tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'], tileSize: 256, minzoom: 0, maxzoom: 19 } } : {},
      layers: [{ id: 'quiet-canvas', type: 'background', paint: { 'background-color': canvasColor || 'transparent' } },
        ...(provider === 'osm-standard' ? [{ id: 'osm', type: 'raster' as const, source: 'osm' }] : [])] },
    transformRequest: url => mapResourceRequest(url, provider),
  });
  const markers: MapLibre.Marker[] = [];
  try {
    map.addControl(new library.NavigationControl({ showCompass: false }), 'top-right');
    map.on('error', onError);
    pois.forEach((poi, index) => {
      const button = createButton();
      button.type = 'button';
      button.className = 'min-h-11 min-w-11 rounded-full border-2 border-ink bg-paper px-2 text-sm font-bold text-ink';
      button.textContent = String(index + 1);
      button.setAttribute('aria-label', `Select ${poi.name}`);
      button.addEventListener('click', () => onSelect(poi.id));
      const marker = new library.Marker({ element: button });
      markers.push(marker);
      marker.setLngLat([poi.longitude, poi.latitude]).addTo(map);
    });
  } catch (error) {
    for (const marker of markers) { try { marker.remove(); } catch { /* finish cleanup */ } }
    try { map.remove(); } catch { /* preserve original initialization error */ }
    throw error;
  }
  return {
    center(longitude: number, latitude: number) {
      if (Number.isFinite(longitude) && Number.isFinite(latitude) && Math.abs(longitude) <= 180 && Math.abs(latitude) <= 90) {
        map.jumpTo({ center: [longitude, latitude], zoom: 14 });
      }
    },
    remove() { markers.forEach(marker => marker.remove()); map.remove(); },
  };
}
