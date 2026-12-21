import type { MapProvider } from '../lib/map-renderer.ts';

/** Runtime server setting; no client-controlled URLs or build-time public variable. */
export function mapProvider(value: string | undefined): MapProvider {
  return value === 'osm-standard' || value === 'linen-vector' ? value : 'disabled';
}
