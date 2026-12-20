import { AccountPanel } from '../../components/account-panel';
import { backendConfig } from '../../server/backend/config';
import { ConnectionState } from '../../components/connection-state';
import { PageHeading } from '../../components/page-heading';

export const metadata = { title: 'Profile' };

export default function ProfilePage() {
  return (
    <section className="mx-auto w-full max-w-[680px] compact:mx-0">
      <PageHeading
        eyebrow="Explore / Profile"
        title="Your CityLore."
        description="Your stories, your preferences, your next discovery."
      />
      {backendConfig() ? (
        <AccountPanel />
      ) : (
        <ConnectionState title="No account connected">
          Balance and ledger are unavailable until real sign-in and backend integration
          are connected. This preview does not display a simulated wallet or user profile.
        </ConnectionState>
      )}
    </section>
  );
}
