export type MapCity = { id: string; name: string; longitude: number; latitude: number; default_zoom: number };
export type MapPoi = { id: string; city_id: string; name: string; name_local: string | null; category: string; hook: string; longitude: number; latitude: number };
export type MapCatalog = { cities: MapCity[]; pois: MapPoi[] };
export type MapDetail = MapPoi & { story: string; sources: { title: string; url: string }[] };
export const poiIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const cityIdPattern = /^[a-z0-9][a-z0-9-]{0,63}$/;
const categories = new Set(['landmark', 'mosaic', 'bazaar', 'museum', 'metro', 'street', 'other']);
function row(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('INVALID_MAP_DATA');
  return value as Record<string, unknown>;
}
function text(value: unknown, maximum: number): string {
  if (typeof value !== 'string' || value.length > maximum) throw new Error('INVALID_MAP_DATA');
  return value;
}
function number(value: unknown, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) throw new Error('INVALID_MAP_DATA');
  return value;
}
function point(value: Record<string, unknown>) {
  return { longitude: number(value.longitude, -180, 180), latitude: number(value.latitude, -90, 90) };
}
function parseCity(value: unknown): MapCity {
  const r = row(value);
  const id = text(r.id, 64);
  if (!cityIdPattern.test(id)) throw new Error('INVALID_MAP_DATA');
  return { id, name: text(r.name, 200), ...point(r), default_zoom: number(r.default_zoom, 0, 20) };
}
function parsePoi(value: unknown): MapPoi {
  const r = row(value);
  const id = text(r.id, 36), city_id = text(r.city_id, 64), category = text(r.category, 32);
  if (!poiIdPattern.test(id) || !cityIdPattern.test(city_id) || !categories.has(category)) throw new Error('INVALID_MAP_DATA');
  return { id, city_id, name: text(r.name, 200), name_local: r.name_local === null ? null : text(r.name_local, 200),
    category, hook: text(r.hook, 2000), ...point(r) };
}
/** Explicit projection: never forward private/unexpected upstream fields. */
export function parseMapDetail(value: unknown): MapDetail {
  const r = row(value);
  if (!Array.isArray(r.sources) || r.sources.length > 50) throw new Error('INVALID_MAP_DATA');
  const sources: MapDetail['sources'] = [];
  for (const source of r.sources) {
    if (!source || typeof source !== 'object') continue;
    const s = source as Record<string, unknown>;
    if (typeof s.title !== 'string' || !s.title.trim() || s.title.length > 200 || typeof s.url !== 'string' || s.url.length > 2048) continue;
    try {
      const url = new URL(s.url);
      // Navigation links only, never server-fetched. Reject credentials, IPs and
      // private/special-use names, including ambiguous decimal IP spellings.
      const host = url.hostname.toLowerCase();
      if (url.protocol !== 'https:' || url.username || url.password || url.port ||
          !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host) ||
          /(?:^|\.)(?:localhost|local|internal|test|invalid|example|onion)$/.test(host)) continue;
      sources.push({ title: s.title, url: url.href });
    } catch { /* Invalid source links are omitted, not rendered. */ }
  }
  return { ...parsePoi(value), story: text(r.story, 50000), sources };
}

export function parseMapCatalog(value: unknown): MapCatalog {
  const r = row(value);
  if (!Array.isArray(r.cities) || r.cities.length > 20 || !Array.isArray(r.pois) || r.pois.length > 100) throw new Error('INVALID_MAP_DATA');
  const cities = r.cities.map(parseCity), pois = r.pois.map(parsePoi);
  if (new Set(cities.map(c => c.id)).size !== cities.length || new Set(pois.map(p => p.id)).size !== pois.length ||
      pois.some(p => !cities.some(c => c.id === p.city_id))) throw new Error('INVALID_MAP_DATA');
  return { cities, pois };
}
