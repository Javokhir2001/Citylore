'use client';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { mountMap } from '../lib/map-renderer';
import type { MapAnchor } from '../lib/map-renderer';
import { popupPosition } from '../lib/map-popup';
import { MapPlacePopup } from './map-place-popup';
import { MapAttribution } from './map-attribution';
import { createMapLocation } from '../lib/map-location';
import type { LocationStatus } from '../lib/map-location';
import type { MapCity, MapPoi } from '../lib/map-contract';
import 'maplibre-gl/dist/maplibre-gl.css';
import '../app/map/map.css';
export type MapHandle = { locate: () => void; closePopup: () => void; select: (id: string) => void };
type Props = { provider?: import('../lib/map-renderer').MapProvider; city: MapCity; pois: MapPoi[]; onSelect: (id: string) => void;
  onDismiss: () => void; selected: string | null; detailStatus: 'idle' | 'loading' | 'ready' | 'error'; onReadMore: (id: string) => void;
  mapHandle: { current: MapHandle | null }; onLocationStatus: (status: LocationStatus) => void };

export function MapCanvas({ provider = 'disabled', city, pois, onSelect, selected, detailStatus, onReadMore, onDismiss, mapHandle, onLocationStatus }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const instance = useRef<Awaited<ReturnType<typeof mountMap>> | null>(null);
  const [anchor, setAnchor] = useState<MapAnchor | null>(null);
  const [metrics, setMetrics] = useState({ width: 0, height: 0, popupHeight: 220, attributionHeight: 0 });
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  function ensureMapVisible() {
    const map = container.current;
    if (!map) return;
    const bounds = map.getBoundingClientRect();
    const navigationClearance = window.innerWidth <= 700 ? 80 : 8;
    if (bounds.top < 0 || bounds.bottom > window.innerHeight - navigationClearance) {
      map.scrollIntoView({ behavior: 'instant', block: 'start' });
    }
  }
  useEffect(() => {
    if (!container.current) return;
    let active = true;
    let location: ReturnType<typeof createMapLocation> | undefined;
    setAnchor(null); setReady(false); setFailed(false);
    const canvasColor = getComputedStyle(container.current).getPropertyValue('--surface').trim() || 'transparent';
    void mountMap({ provider, container: container.current, city, pois, onSelect: id => { ensureMapVisible(); onSelect(id); }, canvasColor,
      onAnchor: value => { if (active) setAnchor(value); },
      onError: () => { if (active) setFailed(true); } }).then(map => {
      if (!active) { map.remove(); return; }
      instance.current = map;
      location = createMapLocation(navigator.geolocation, map.center, onLocationStatus);
      mapHandle.current = { locate: location.locate, closePopup: () => map.closePopup(), select: id => { ensureMapVisible(); map.select(id); } };
      setReady(true);
    }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; location?.cancel(); mapHandle.current = null; instance.current?.remove(); instance.current = null; };
  }, [provider, city, pois, onSelect, mapHandle, onLocationStatus]);
  useEffect(() => { if (ready && selected) { ensureMapVisible(); instance.current?.select(selected); } }, [ready, selected]);
  useEffect(() => {
    if (!anchor) return;
    function escape(event: KeyboardEvent) {
      if (event.key === 'Escape') { event.preventDefault(); onDismiss(); instance.current?.closePopup(true); }
    }
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [anchor?.id, onDismiss]);
  useLayoutEffect(() => {
    const map = container.current;
    if (!map) return;
    const attribution = map.parentElement?.querySelector<HTMLElement>('[aria-label="Map attribution"]');
    function measure() {
      const next = { width: map!.clientWidth, height: map!.clientHeight, popupHeight: popup.current?.offsetHeight ?? 220, attributionHeight: attribution?.offsetHeight ?? 0 };
      setMetrics(old => Object.keys(next).every(key => old[key as keyof typeof old] === next[key as keyof typeof next]) ? old : next);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(map); if (popup.current) observer.observe(popup.current); if (attribution) observer.observe(attribution);
    measure(); return () => observer.disconnect();
  }, [anchor?.id, provider]);
  const poi = anchor && pois.find(item => item.id === anchor.id);
  return <div className="relative min-w-0">
    <a href="#map-place-list" className="sr-only focus:not-sr-only focus:absolute focus:bottom-3 focus:left-3 focus:z-30 focus:inline-flex focus:min-h-11 focus:items-center focus:bg-paper focus:px-3 focus:text-sm focus:underline">Skip interactive map to places list</a>
    <div ref={container} role="region" aria-label={`Interactive map of ${city.name}. Use arrow keys to pan, plus and minus to zoom.`}
      className={`citylore-map relative h-[calc(100dvh-170px)] min-h-[480px] w-full rounded-2xl border border-rule bg-surface compact:h-[58dvh] ${provider !== 'disabled' ? 'compact:min-h-[480px]' : 'compact:min-h-[400px]'}`} />
    {provider !== 'disabled' && <MapAttribution provider={provider} />}
    {poi && anchor && <MapPlacePopup key={poi.id} poi={poi} detailStatus={selected === poi.id ? detailStatus : 'loading'} popupRef={popup}
      style={popupPosition(anchor, metrics.width, metrics.height, metrics.popupHeight, metrics.attributionHeight)}
      onClose={() => { onDismiss(); instance.current?.closePopup(true); }} onReadMore={onReadMore} />}
    {!ready && !failed && <p role="status" className="text-sm text-muted">Loading interactive map…</p>}
    {failed && <p role="status" className="text-sm text-muted">The interactive map is unavailable. Use the published places list below.</p>}
  </div>;
}
