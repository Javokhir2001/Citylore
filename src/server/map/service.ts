import { defaultCity } from '../../lib/default-city.ts';
import { cityIdPattern, poiIdPattern, parseMapCatalog, parseMapDetail } from '../../lib/map-contract.ts';

type MapSession = { client: { rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> } };
const headers = { 'cache-control': 'private, no-store', vary: 'Cookie' };
const failure = (code: string, status: number) => Response.json({ error: { code } }, { status, headers });

/** Only a city identifier crosses this boundary; no location telemetry. */
export async function mapResponse(request: Request, session: () => Promise<MapSession | null>): Promise<Response> {
  try {
    if (request.method !== 'GET') return failure('METHOD_NOT_ALLOWED', 405);
    if (request.url.length > 512) return failure('INVALID_INPUT', 400);
    const query = new URL(request.url).searchParams;
    if ([...query.keys()].some(key => key !== 'city') || query.getAll('city').length > 1 ||
        (query.has('city') && !cityIdPattern.test(query.get('city')!))) return failure('INVALID_INPUT', 400);
    const context = await session();
    if (!context) return failure('UNAUTHENTICATED', 401);
    const cities = await context.client.rpc('map_cities', {});
    if (cities.error) return failure('DATA_UNAVAILABLE', 503);
    const catalog = parseMapCatalog({ cities: cities.data, pois: [] });
    const city = query.get('city') ?? defaultCity(catalog.cities);
    if (city && !catalog.cities.some(item => item.id === city)) return failure('NOT_FOUND', 404);
    const pois = city ? await context.client.rpc('map_pois', { p_city_id: city }) : { data: [], error: null };
    if (pois.error) return failure('DATA_UNAVAILABLE', 503);
    const result = parseMapCatalog({ cities: catalog.cities, pois: pois.data });
    if (result.pois.some(poi => poi.city_id !== city)) return failure('DATA_UNAVAILABLE', 503);
    return Response.json(result, { headers });
  } catch { return failure('DATA_UNAVAILABLE', 503); }
}
export async function mapDetailResponse(request: Request, session: () => Promise<MapSession | null>): Promise<Response> {
  try {
    if (request.method !== 'GET') return failure('METHOD_NOT_ALLOWED', 405);
    if (request.url.length > 512) return failure('INVALID_INPUT', 400);
    const query = new URL(request.url).searchParams;
    if ([...query.keys()].some(key => key !== 'poi') || query.getAll('poi').length !== 1 ||
        !poiIdPattern.test(query.get('poi')!)) return failure('INVALID_INPUT', 400);
    const context = await session();
    if (!context) return failure('UNAUTHENTICATED', 401);
    const result = await context.client.rpc('map_poi_detail', { p_poi_id: query.get('poi') });
    if (result.error || !Array.isArray(result.data) || result.data.length > 1) return failure('DATA_UNAVAILABLE', 503);
    if (!result.data.length) return failure('NOT_FOUND', 404);
    const place = parseMapDetail(result.data[0]);
    if (place.id !== query.get('poi')) return failure('DATA_UNAVAILABLE', 503);
    return Response.json({ place }, { headers });
  } catch { return failure('DATA_UNAVAILABLE', 503); }
}