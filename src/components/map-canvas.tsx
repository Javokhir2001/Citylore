'use client';
import { useEffect, useRef, useState } from 'react';
import { mountMap } from '../lib/map-renderer';
import { createMapLocation } from '../lib/map-location';
import type { LocationStatus } from '../lib/map-location';
import type { MapCity, MapPoi } from '../lib/map-contract';
import 'maplibre-gl/dist/maplibre-gl.css';
import '../app/map/map.css';
export type MapHandle = { locate: () => void };
type Props = { city: MapCity; pois: MapPoi[]; onSelect: (id: string) => void;
  mapHandle: { current: MapHandle | null }; onLocationStatus: (status: LocationStatus) => void };

export function MapCanvas({ city, pois, onSelect, mapHandle, onLocationStatus }: Props) {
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
    void mountMap({ container: container.current, city, pois, onSelect, canvasColor, onError: () => { if (active) setFailed(true); } }).then(map => {
      if (!active) { map.remove(); return; }
      instance = map;
      location = createMapLocation(navigator.geolocation, map.center, onLocationStatus);
      mapHandle.current = { locate: location.locate };
      setReady(true);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; location?.cancel(); mapHandle.current = null; instance?.remove(); };
  }, [city, pois, onSelect, mapHandle, onLocationStatus]);
  return <div className="space-y-3">
    <a href="#map-place-list" className="inline-flex min-h-11 items-center text-sm underline underline-offset-4">Skip interactive map to places list</a>
    <div ref={container} role="region" aria-label={`Interactive map of ${city.name}. Use arrow keys to pan, plus and minus to zoom.`} className="citylore-map relative h-[360px] w-full border border-rule bg-surface compact:h-[300px]" />
    {!ready && !failed && <p role="status" className="text-sm text-muted">Loading interactive map…</p>}
    {failed && <p role="status" className="text-sm text-muted">The interactive map is unavailable. Use the published places list below.</p>}
  </div>;
}
