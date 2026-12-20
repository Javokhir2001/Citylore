'use client';
import dynamic from 'next/dynamic';
import { useRef, useState } from 'react';
import { useAccount } from '../lib/hooks/use-account';
import { useMapCatalog } from '../lib/hooks/use-map';
import { MapExplorerView } from './map-explorer-view';
import type { MapHandle } from './map-canvas';
import type { LocationStatus } from '../lib/map-location';
const MapCanvas = dynamic(() => import('./map-canvas').then(module => module.MapCanvas), {
  ssr: false, loading: () => <p role="status" className="text-muted">Loading interactive map…</p>,
});

export function MapExplorer({ provider = 'disabled' }: { provider?: import('../lib/map-renderer').MapProvider }) {
  const { status, account } = useAccount();
  const identity = status === 'signed-in' ? account?.user.id ?? null : null;
  const { state, load, select } = useMapCatalog(identity);
  const [locationStatus, setLocationStatus] = useState<LocationStatus>('idle');
  const mapHandle = useRef<MapHandle | null>(null);
  if (status === 'unconfigured') return <p className="text-muted">The place catalog is not connected yet. No sample places or map data are shown.</p>;
  if (status === 'loading') return <p role="status" className="text-muted">Checking access to places…</p>;
  if (!identity) return <div className="space-y-4"><p className="text-muted">Sign in to browse published places.</p><a className="inline-flex min-h-11 items-center rounded-sm border border-rule px-4 text-sm" href="/login">Sign in</a></div>;
  const city = state.catalog?.cities.find(item => item.id === state.city);
  return <MapExplorerView provider={provider} state={state} locationStatus={locationStatus}
    onCity={id => { setLocationStatus('idle'); void load(id); }} onSelect={id => void select(id)}
    onRetry={() => void load(state.city ?? undefined)}
    onLocate={() => { if (mapHandle.current) mapHandle.current.locate(); else setLocationStatus('error'); }}
    map={city && state.catalog && <MapCanvas provider={provider} key={`${identity}:${city.id}`} city={city} pois={state.catalog.pois} onSelect={select} mapHandle={mapHandle} onLocationStatus={setLocationStatus} />}
  />;
}
