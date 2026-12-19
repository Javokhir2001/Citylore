'use client';
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { createMapStore } from '../map-store.ts';

export function useMapCatalog(identity: string | null) {
  // A new identity gets an empty store during render, before effect cleanup.
  const store = useMemo(() => createMapStore(), [identity]);
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  useEffect(() => {
    if (identity) void store.load();
    return () => store.clear();
  }, [identity, store]);
  return { state, load: store.load, select: store.select };
}
