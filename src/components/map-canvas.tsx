'use client';
import { useEffect, useRef, useState } from 'react';
import { mountMap } from '../lib/map-renderer';
import { MapAttribution } from './map-attribution';
import { createMapLocation } from '../lib/map-location';
import type { LocationStatus } from '../lib/map-location';
import type { MapCity, MapPoi } from '../lib/map-contract';
import 'maplibre-gl/dist/maplibre-gl.css';
import '../app/map/map.css';
export type MapHandle = { locate: () => void };
type Props = { provider?: import('../lib/map-renderer').MapProvider; city: MapCity; pois: MapPoi[]; onSelect: (id: string) => void;
  mapHandle: { current: MapHandle | null }; onLocationStatus: (status: LocationStatus) => void };

export function MapCanvas({ provider = 'disabled', city, pois, onSelect, mapHandle, onLocationStatus }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!container.current) return;
    let active = true;
    let instance: Awaited<ReturnType<typeof mountMap>> | undefined;
    let location: ReturnType<typeof createMapLocation> | undefined;
    setReady(false); setFailed(false);
    const canvasColor = getComputedStyle(container.current).getPropertyValue('--surface').trim() || 'transparent';
    void mountMap({ provider, container: container.current, city, pois, onSelect, canvasColor, onError: () => { if (active) setFailed(true); } }).then(map => {
      if (!active) { map.remove(); return; }
      instance = map;
      location = createMapLocation(navigator.geolocation, map.center, onLocationStatus);
      mapHandle.current = { locate: location.locate };
      setReady(true);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; location?.cancel(); mapHandle.current = null; instance?.remove(); };
  }, [provider, city, pois, onSelect, mapHandle, onLocationStatus]);
  return <div className="relative min-w-0">
    <a href="#map-place-list" className="sr-only focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-10 focus:inline-flex focus:min-h-11 focus:items-center focus:bg-paper focus:px-3 focus:text-sm focus:underline">Skip interactive map to places list</a>
    <div ref={container} role="region" aria-label={`Interactive map of ${city.name}. Use arrow keys to pan, plus and minus to zoom.`} className="citylore-map relative h-[calc(100dvh-170px)] min-h-[420px] w-full rounded-2xl border border-rule bg-surface compact:h-[58dvh] compact:min-h-[340px]" />
    {provider === 'osm-standard' && <MapAttribution />}
    {!ready && !failed && <p role="status" className="text-sm text-muted">Loading interactive map…</p>}
    {failed && <p role="status" className="text-sm text-muted">The interactive map is unavailable. Use the published places list below.</p>}
  </div>;
}