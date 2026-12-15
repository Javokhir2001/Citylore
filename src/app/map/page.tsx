import { ConnectionState } from '../../components/connection-state';

export const metadata = { title: 'Explore' };

export default function MapPage() {
  return (
    <>
      <header className="mb-10 max-w-[800px] compact:mb-7">
        <p className="mb-[22px] text-[0.7rem] leading-[1.5] font-bold tracking-[0.18em]
          text-accent uppercase">
          Explore / Map
        </p>
        <h1 className="font-display text-[clamp(2.4rem,4.6vw,4.5rem)] leading-[1.08]
          font-normal tracking-[-0.045em] text-balance">
          Your next discovery starts here.
        </h1>
        <p className="mt-[22px] text-muted">
          Nearby places, their stories, and a reason to take the long way home.
        </p>
      </header>
      <div
        className="flex min-h-[340px] items-center justify-center border border-rule
          bg-map-preview p-8 compact:p-6 [&>section]:max-w-[540px]"
      >
        <ConnectionState title="Map connection pending">
          No map tiles, locations or POIs are loaded in this preview. The live map will
          use authenticated catalog reads; this screen does not request your location.
        </ConnectionState>
      </div>
    </>
  );
}
