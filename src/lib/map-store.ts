import { defaultCity } from './default-city.ts';
import { cityIdPattern, poiIdPattern, parseMapCatalog, parseMapDetail } from './map-contract.ts';
import type { MapCatalog, MapDetail } from './map-contract.ts';
export type MapState = {
  status: 'idle' | 'loading' | 'ready' | 'error' | 'signed-out'; catalog: MapCatalog | null; city: string | null;
  selected: string | null; detail: MapDetail | null; detailStatus: 'idle' | 'loading' | 'ready' | 'error';
};
const initial = (): MapState => ({ status: 'idle', catalog: null, city: null, selected: null, detail: null, detailStatus: 'idle' });
export function createMapStore(fetcher: typeof fetch = fetch, timeoutMs = 12000) {
  let state = initial();
  let epoch = 0, selection = 0;
  const listeners = new Set<() => void>();
  const controllers = new Set<AbortController>();
  const update = (patch: Partial<MapState>) => { state = { ...state, ...patch }; listeners.forEach(fn => fn()); };
  function clear() {
    epoch++; selection++;
    controllers.forEach(c => c.abort()); controllers.clear();
    state = initial(); listeners.forEach(fn => fn());
  }
  async function request(path: string, controller: AbortController) {
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(timeoutMs)]);
    const response = await fetcher(path, { credentials: 'same-origin', cache: 'no-store', signal });
    if (response.status === 401) throw new Error('UNAUTHENTICATED');
    if (!response.ok) throw new Error('DATA_UNAVAILABLE');
    return response.json();
  }
  async function load(city?: string) {
    if (city !== undefined && !cityIdPattern.test(city)) return;
    clear();
    const generation = epoch;
    const controller = new AbortController(); controllers.add(controller);
    update({ status: 'loading', city: city ?? null });
    try {
      const catalog = parseMapCatalog(await request('/api/map' + (city ? '?city=' + encodeURIComponent(city) : ''), controller));
      if (generation !== epoch) return;
      update({ status: 'ready', catalog, city: city ?? defaultCity(catalog.cities) ?? null });
    } catch (error) {
      if (generation !== epoch) return;
      update({ status: error instanceof Error && error.message === 'UNAUTHENTICATED' ? 'signed-out' : 'error' });
    } finally { controllers.delete(controller); }
  }
  async function select(id: string) {
    if (!poiIdPattern.test(id) || !state.catalog?.pois.some(p => p.id === id)) return;
    const generation = epoch, current = ++selection;
    controllers.forEach(c => c.abort()); controllers.clear();
    const controller = new AbortController(); controllers.add(controller);
    update({ selected: id, detail: null, detailStatus: 'loading' });
    try {
      const data = await request('/api/map/place?poi=' + id, controller);
      if (generation !== epoch || current !== selection) return;
      const detail = parseMapDetail(data.place);
      if (detail.id !== id || detail.city_id !== state.city) throw new Error('INVALID_MAP_DATA');
      update({ detail, detailStatus: 'ready' });
    } catch (error) {
      if (generation !== epoch || current !== selection) return;
      if (error instanceof Error && error.message === 'UNAUTHENTICATED') {
        clear(); update({ status: 'signed-out' });
      } else update({ detailStatus: 'error' });
    } finally { controllers.delete(controller); }
  }
  return { getSnapshot: () => state, subscribe: (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; }, load, select, clear };
}