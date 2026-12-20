import type { CSSProperties, Ref } from 'react';
import type { MapPoi } from '../lib/map-contract';

type Props = {
  poi: MapPoi;
  detailStatus: 'idle' | 'loading' | 'ready' | 'error';
  style: CSSProperties;
  popupRef?: Ref<HTMLDivElement>;
  onClose: () => void;
  onReadMore: (id: string) => void;
};
const action = 'inline-flex min-h-11 min-w-11 flex-1 items-center justify-center rounded-sm border border-rule px-2 py-2 text-center text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink';

/** Catalog strings are React text, never HTML. This is a non-modal map preview. */
export function MapPlacePopup({ poi, detailStatus, style, popupRef, onClose, onReadMore }: Props) {
  const safeId = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(poi.id);
  return <div ref={popupRef} role="dialog" aria-modal="false" aria-labelledby="map-popup-title" data-place-popup={poi.id}
    style={style} className="absolute z-20 w-[300px] max-w-[calc(100%-16px)] rounded-lg border border-ink bg-paper p-3 text-ink">
    <div className="flex items-start gap-2">
      <h2 id="map-popup-title" className="min-w-0 flex-1 break-words pt-2 text-base font-semibold leading-tight line-clamp-2">{poi.name}</h2>
      <button type="button" autoFocus aria-label="Close place preview" onClick={onClose}
        className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-sm focus-visible:outline-2 focus-visible:outline-ink">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg>
      </button>
    </div>
    <p className="mt-1 break-words text-sm leading-relaxed text-muted line-clamp-2">{poi.hook}</p>
    <p role="status" className="mt-1 text-xs text-muted">{detailStatus === 'loading' ? 'Full story loading…' : detailStatus === 'error' ? 'Story unavailable. Read more to retry.' : 'Published place'}</p>
    <div className="mt-3 flex gap-2">
      <button type="button" className={action} onClick={() => onReadMore(poi.id)} aria-controls="map-selected-story">Read more</button>
      {safeId && <a className={`${action} bg-ink text-paper`} href={`/chat?poi=${poi.id}`}>Chat about building</a>}
    </div>
  </div>;
}
