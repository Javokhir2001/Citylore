'use client';

import { useEffect } from 'react';
import { useAccount } from '../lib/hooks/use-account';

const button = 'min-h-11 rounded-[5px] border border-[#D9DCD6] px-4 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#181B19] disabled:opacity-60';

export function CatalogPanel() {
  const { status, account, catalog, catalogStatus, catalogError, loadCatalog } = useAccount();
  useEffect(() => {
    if (status === 'signed-in' && catalogStatus === 'idle') void loadCatalog();
  }, [status, account?.user.id, catalogStatus, loadCatalog]);

  if (status === 'unconfigured') return <p className="text-[15px] leading-relaxed text-[#5D635E]">The place catalog is not connected yet. No sample places or map data are shown.</p>;
  if (status === 'loading') return <p role="status" className="text-[15px] text-[#5D635E]">Checking access to places…</p>;
  if (status !== 'signed-in') return <div className="space-y-4 text-[#181B19]">
    <p className="text-[15px] text-[#5D635E]">Sign in to browse published places.</p>
    <a href="/login" className={`${button} inline-flex items-center`}>Sign in</a>
  </div>;

  return <section aria-label="Published places" className="max-w-3xl space-y-8 text-[#181B19]">
    <div className="space-y-2 border-b border-[#D9DCD6] pb-6">
      <h2 className="text-xl font-medium">Map connection pending</h2>
      <p className="text-[15px] leading-relaxed text-[#5D635E]">Browse the published catalog below. Map tiles and your location are not connected or requested.</p>
    </div>
    {(catalogStatus === 'idle' || catalogStatus === 'loading') && <p role="status" className="text-[15px] text-[#5D635E]">Loading published places…</p>}
    {catalogStatus === 'error' && <div className="space-y-4">
      <p role="status" aria-live="polite" className="text-[15px] text-[#5D635E]">{catalogError ?? 'Places could not be loaded.'}</p>
      <button type="button" className={button} onClick={() => void loadCatalog()}>Retry places</button>
    </div>}
    {catalogStatus === 'ready' && catalog && <>
      {catalog.cities.length === 0 && <p className="text-[15px] text-[#5D635E]">No published cities are available yet.</p>}
      {catalog.cities.map(city => <section key={city.id} aria-label={city.name} className="space-y-4">
        <h3 className="text-xl font-medium">{city.name}</h3>
        {catalog.pois.some(place => place.city_id === city.id) ? <ul className="divide-y divide-[#D9DCD6] border-y border-[#D9DCD6]">
          {catalog.pois.filter(place => place.city_id === city.id).map(place => <li key={place.id} className="space-y-2 py-5">
            <p className="text-xs uppercase tracking-wider text-[#5D635E]">{place.category.replace(/[_-]/g, ' ')}</p>
            <h4 className="break-words text-lg font-medium">{place.name}</h4>
            {place.name_local && place.name_local !== place.name && <p className="break-words text-sm text-[#5D635E]">{place.name_local}</p>}
            <p className="break-words text-[15px] leading-relaxed text-[#5D635E]">{place.hook}</p>
          </li>)}
        </ul> : <p className="text-[15px] text-[#5D635E]">No published places in this city yet.</p>}
      </section>)}
      <button type="button" className={button} onClick={() => void loadCatalog()}>Refresh places</button>
    </>}
  </section>;
}
