export type LocationStatus = 'idle' | 'loading' | 'ready' | 'error';
/** In-memory camera update only: no watch, persistence, API or provider call. */
export function createMapLocation(geo: Pick<Geolocation, 'getCurrentPosition'> | undefined,
  center: (longitude: number, latitude: number) => void, update: (status: LocationStatus) => void) {
  let epoch = 0;
  return {
    cancel() { epoch++; update('idle'); },
    locate() {
      const generation = ++epoch;
      if (!geo) { update('error'); return; }
      update('loading');
      geo.getCurrentPosition(position => {
        if (generation !== epoch) return;
        const { longitude, latitude } = position.coords;
        if (!Number.isFinite(longitude) || !Number.isFinite(latitude) || Math.abs(longitude) > 180 || Math.abs(latitude) > 90) {
          update('error'); return;
        }
        center(longitude, latitude); update('ready');
      }, () => { if (generation === epoch) update('error'); },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 });
    },
  };
}
