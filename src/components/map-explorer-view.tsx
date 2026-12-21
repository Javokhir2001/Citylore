import type { ReactNode } from 'react';
import type { MapState } from '../lib/map-store';
const button = 'inline-flex min-h-11 items-center justify-center rounded-sm border border-rule px-4 py-2 text-sm font-medium disabled:opacity-60';
type Props = {
  provider?: import('../lib/map-renderer').MapProvider;
  state: MapState; map: ReactNode; locationStatus: 'idle' | 'loading' | 'ready' | 'error';
  onCity: (id: string) => void; onSelect: (id: string) => void; onRetry: () => void; onLocate: () => void;
};
export function MapExplorerView({ provider = 'disabled', state, map, locationStatus, onCity, onSelect, onRetry, onLocate }: Props) {
  if (state.status === 'signed-out') return <div className="space-y-4"><p>Sign in to browse published places.</p><a className={button} href="/login">Sign in</a></div>;
  if (state.status === 'idle' || state.status === 'loading') return <p role="status" className="text-muted">Loading published places…</p>;
  if (state.status === 'error') return <div className="space-y-4"><p role="status">Places could not be loaded. Please try again.</p><button className={button} onClick={onRetry}>Retry places</button></div>;
  const { catalog, detail } = state;
  if (!catalog?.cities.length) return <div className="space-y-4"><p>No published cities are available yet.</p><button className={button} onClick={onRetry}>Refresh places</button></div>;
  return <section aria-label="Explore published places" className="grid min-w-0 gap-4 text-ink min-[1100px]:grid-cols-[minmax(0,1fr)_320px]">
    <div className="flex flex-wrap items-center justify-between gap-3 min-[1100px]:col-span-2">
      <h1 className="text-xl font-medium tracking-tight">Explore</h1>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <label htmlFor="map-city" className="sr-only">Browse a city</label>
        <select id="map-city" className="min-h-11 min-w-0 max-w-[180px] rounded-sm border border-rule bg-paper px-3 text-sm compact:max-w-[150px]" value={state.city??''} onChange={event=>onCity(event.target.value)}>
          {catalog.cities.map(city=><option key={city.id} value={city.id}>{city.name}</option>)}
        </select>
        <button className={button} onClick={onLocate} disabled={locationStatus==='loading'}>Locate me</button>
      </div>
    </div>
    {locationStatus === 'loading' && <p role="status" className="text-sm text-muted min-[1100px]:col-span-2">Finding your location…</p>}
    {locationStatus === 'ready' && <p role="status" className="text-sm text-muted min-[1100px]:col-span-2">Map centered on your location. Published places remain in the selected city.</p>}
    {locationStatus === 'error' && <p role="status" className="text-sm text-muted min-[1100px]:col-span-2">Your location is unavailable. Browse a city instead.</p>}
    {provider === 'osm-standard' && <p className="text-xs leading-relaxed text-muted min-[1100px]:col-span-2">Map tiles go directly to OpenStreetMap, revealing your IP address and viewed area. Locate me shares the area around your location through tile requests. <a href="https://osmfoundation.org/wiki/Privacy_Policy" className="underline">OSMF privacy policy</a>.</p>}
    {provider === 'linen-vector' && <p className="text-xs leading-relaxed text-muted min-[1100px]:col-span-2">Map tiles and map label glyphs go directly to OpenFreeMap, revealing your IP address and viewed area. Locate me shares the area around your location through tile requests. <a href="https://openfreemap.org/privacy/" className="underline">OpenFreeMap privacy policy</a>.</p>}
    {map}
    <div className="min-w-0 space-y-6 min-[1100px]:max-h-[calc(100dvh-170px)] min-[1100px]:overflow-y-auto min-[1100px]:overscroll-contain min-[1100px]:pl-2">
      <section id="map-place-list" tabIndex={-1} aria-label="Published places list" className="min-w-0 space-y-3">
        <h2 className="text-sm font-medium">Places to discover</h2>
        {!catalog.pois.length ? <p className="text-muted">No published places in this city yet.</p> : <>
          <ol className="divide-y divide-rule border-y border-rule">
            {catalog.pois.map(poi => <li key={poi.id} className="py-2">
              <button type="button" aria-pressed={state.selected === poi.id} onClick={() => onSelect(poi.id)} className="min-h-11 w-full space-y-1 rounded-sm p-3 text-left aria-pressed:bg-surface aria-pressed:font-semibold">
                <span className="block break-words">{poi.name}</span>
                {poi.name_local && <span className="block break-words text-sm text-muted">{poi.name_local}</span>}
                <span className="block break-words text-sm font-normal text-muted">{poi.hook}</span>
              </button>
            </li>)}
          </ol>
        </>}
      </section>
      <section id="map-selected-story" data-poi={state.selected ?? undefined} tabIndex={-1} aria-label="Selected place" aria-live="polite" aria-busy={state.detailStatus === 'loading'} className="min-w-0 scroll-mt-6 space-y-4 rounded-sm focus-visible:outline-2 focus-visible:outline-ink">
        {state.detailStatus === 'idle' && <p className="text-muted">Select a marker or place to read its curated story.</p>}
        {state.detailStatus === 'loading' && <p role="status" className="text-muted">Loading this place…</p>}
        {state.detailStatus === 'error' && <><p role="status">This place could not be loaded. It may no longer be published.</p><button className={button} onClick={() => state.selected && onSelect(state.selected)}>Retry place</button></>}
        {detail && <>
          <p className="text-xs uppercase tracking-wider text-muted">{detail.category}</p>
          <h2 className="break-words text-2xl font-medium">{detail.name}</h2>
          <p className="break-words text-muted">{detail.hook}</p>
          <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">{detail.story}</p>
          {detail.sources.length > 0 && <div className="space-y-2"><h3 className="font-medium">Sources</h3><ul className="space-y-1">{detail.sources.map((source, index) => <li key={index}><a href={source.url} target="_blank" rel="noreferrer noopener" className="inline-flex min-h-11 items-center break-all text-sm underline underline-offset-4">{source.title}</a></li>)}</ul></div>}
          <a className="inline-flex min-h-[54px] items-center rounded-sm bg-ink px-5 text-sm font-medium text-paper" href={`/chat?poi=${detail.id}`}>Ask about this place</a>
        </>}
      </section>
    </div>
    <details className="text-xs text-muted min-[1100px]:col-span-2"><summary className="inline-flex min-h-11 cursor-pointer items-center underline underline-offset-4">Map availability and privacy</summary><p className="pb-4 leading-relaxed">{provider === 'linen-vector' ? 'OpenFreeMap’s free public service has no SLA or availability guarantee. No offline downloads or prefetching. Location is optional and is not sent to the catalog; centering changes the area requested from OpenFreeMap. App cookies and authorization are not forwarded to the map provider.' : provider === 'osm-standard' ? 'Community-funded tiles have no availability guarantee. No offline downloads or prefetching. Location is optional and is not sent to the catalog; centering changes the area requested from OpenStreetMap.' : 'Map tiles are disabled. Published markers and the places list still work. Optional location is not sent to the catalog.'}</p></details>
  </section>;
}