// Product default is explicit, never an accidental alphabetical ordering.
export const preferredCityId = 'tashkent';
export function defaultCity(cities: readonly {id:string}[]): string | undefined {
  return cities.find(city=>city.id===preferredCityId)?.id ?? cities[0]?.id;
}
