import { mapProvider } from '../../server/map-provider';
import { MapExplorer } from '../../components/map-explorer';
import { backendConfig } from '../../server/backend/config';
import { ConnectionState } from '../../components/connection-state';

export const metadata = { title: 'Explore' };

export default function MapPage() {
  return (
    <section data-immersive="map" className="min-h-0 flex-1">
      {backendConfig() ? (
        <MapExplorer provider={mapProvider(process.env.CITYLORE_MAP_PROVIDER)} />
      ) : (
        <><h1 className="mb-4 text-xl font-medium tracking-tight">Explore</h1><ConnectionState title="Map connection pending">
          No map tiles, locations or POIs are loaded in this preview. The live map will
          use public, read-only published catalog data; this screen does not request your location.
        </ConnectionState></>
      )}
    </section>
  );
}