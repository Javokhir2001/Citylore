import { CatalogPanel } from '../../components/catalog-panel';
import { backendConfig } from '../../server/backend/config';
import { ConnectionState } from '../../components/connection-state';
import { PageHeading } from '../../components/page-heading';

export const metadata = { title: 'Explore' };

export default function MapPage() {
  return (
    <>
      <PageHeading
        eyebrow="Explore / Map"
        title="Your next discovery starts here."
        description="Nearby places, their stories, and a reason to take the long way home."
      />
      {backendConfig() ? (
        <CatalogPanel />
      ) : (
        <ConnectionState title="Map connection pending">
          No map tiles, locations or POIs are loaded in this preview. The live map will
          use authenticated catalog reads; this screen does not request your location.
        </ConnectionState>
      )}
    </>
  );
}
