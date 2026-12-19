import type * as MapLibre from 'maplibre-gl';
import type { MapCity, MapPoi } from './map-contract.ts';

export const mapWorkerUrl = '/maplibre/maplibre-gl-worker-6.22.0.mjs';
/** No provider has been approved. The allowlist is intentionally empty.
 * Add exact resource templates and CSP origins together after provider approval;
 * do not accept style URLs or tile endpoints from query strings/environment.
 */
export const approvedTileResources: readonly string[] = Object.freeze([]);
export function mapResourceRequest(url: string) {
  if (!approvedTileResources.includes(url)) throw new Error('MAP_RESOURCE_NOT_APPROVED');
  return { url, credentials: 'same-origin' as const };
}
type Library = typeof MapLibre;
type MountOptions = {
  container: HTMLElement; city: MapCity; pois: MapPoi[]; onSelect: (id: string) => void; onError: () => void; canvasColor?: string;
  loadLibrary?: () => Promise<Library>; createButton?: () => HTMLButtonElement;
};
export async function mountMap({ container, city, pois, onSelect, onError, canvasColor = 'transparent',
  loadLibrary = async () => await import('maplibre-gl'),
  createButton = () => document.createElement('button') }: MountOptions) {
  const library = await loadLibrary();
  library.setWorkerUrl(mapWorkerUrl);
  const map = new library.Map({
    container, center: [city.longitude, city.latitude], zoom: city.default_zoom,
    minZoom: 0, maxZoom: 20, attributionControl: false,
    collectResourceTiming: false, renderWorldCopies: false,
    style: { version: 8, sources: {}, layers: [{ id: 'quiet-canvas', type: 'background', paint: { 'background-color': canvasColor || 'transparent' } }] },
    transformRequest: mapResourceRequest,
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
