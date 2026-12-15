import { ConnectionState } from '../../components/connection-state';

export const metadata = { title: 'Profile' };

export default function ProfilePage() {
  return (
    <>
      <header className="mb-10 max-w-[800px] compact:mb-7">
        <p className="mb-[22px] text-[0.7rem] leading-[1.5] font-bold tracking-[0.18em]
          text-accent uppercase">
          Explore / Profile
        </p>
        <h1 className="font-display text-[clamp(2.4rem,4.6vw,4.5rem)] leading-[1.08]
          font-normal tracking-[-0.045em] text-balance">
          Your CityLore.
        </h1>
        <p className="mt-[22px] text-muted">
          Your stories, your preferences, your next discovery.
        </p>
      </header>
      <ConnectionState title="No account connected">
        Balance and ledger are unavailable until real sign-in and backend integration
        are connected. This preview does not display a simulated wallet or user profile.
      </ConnectionState>
    </>
  );
}
