'use client';

import { useAccount } from '../lib/hooks/use-account';

const button = 'min-h-11 rounded-[5px] border border-[#D9DCD6] px-4 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#181B19] disabled:cursor-wait disabled:opacity-60';
function reasonLabel(reason: string) {
  const readable = reason.replace(/[_-]+/g, ' ').trim();
  return readable ? readable.charAt(0).toUpperCase() + readable.slice(1) : 'Credit adjustment';
}

export function AccountPanel() {
  const { status, account, error, busy, bootstrap, refresh, signOut } = useAccount();
  if (status === 'unconfigured') return <p className="text-[15px] leading-relaxed text-[#5D635E]">Your account is not connected yet. Profile and credits will appear once sign-in is available.</p>;
  if (status === 'loading') return <p role="status" className="text-[15px] text-[#5D635E]">Loading your account…</p>;
  if (status !== 'signed-in' || !account) return <section aria-label="Account access" className="space-y-4 text-[#181B19]">
    <p className="text-[15px] leading-relaxed text-[#5D635E]">{status === 'error' ? 'Your account could not be loaded.' : 'Sign in to see your profile and credits.'}</p>
    <p role="status" aria-live="polite" className="text-sm text-[#5D635E]">{error}</p>
    {status === 'error' ? <button className={button} type="button" disabled={busy !== null} onClick={() => void refresh()}>Retry account</button> : <a href="/login" className={`${button} inline-flex items-center`}>Sign in</a>}
    {error && status === 'signed-out' && <button className={button} type="button" disabled={busy !== null} onClick={() => void signOut()}>Retry sign out</button>}
  </section>;

  const profile = account.profile;
  return <section aria-label="Your account" className="max-w-2xl space-y-8 text-[#181B19]">
    <div className="space-y-2">
      <h2 className="break-words text-xl font-medium">{profile?.display_name || 'Your account'}</h2>
      <p className="break-words text-[15px] text-[#5D635E]">{account.user.email ?? 'No email available'}</p>
    </div>
    {profile ? <>
      <dl className="flex flex-wrap gap-x-12 gap-y-5 border-y border-[#D9DCD6] py-6">
        <div><dt className="text-sm text-[#5D635E]">Available credits</dt><dd className="mt-2 text-2xl font-medium">{profile.credit_balance} credits</dd></div>
        <div><dt className="text-sm text-[#5D635E]">Language</dt><dd className="mt-2 text-[15px]">{{ en: 'English', ru: 'Russian', uz: 'Uzbek' }[profile.language]}</dd></div>
      </dl>
      <section aria-label="Credit history" className="space-y-4">
        <h3 className="text-lg font-medium">Credit history</h3>
        {account.ledger.length === 0 ? <p className="text-[15px] text-[#5D635E]">No credit activity yet.</p> : <ul className="divide-y divide-[#D9DCD6]">
          {account.ledger.map(entry => <li key={entry.id} className="flex items-start justify-between gap-4 py-4">
            <div className="min-w-0"><p className="break-words text-[15px]">{reasonLabel(entry.reason)}</p><time dateTime={entry.created_at} className="text-sm text-[#5D635E]">{entry.created_at.slice(0, 10)}</time></div>
            <span className="shrink-0 text-[15px] tabular-nums">{entry.delta > 0 ? '+' : ''}{entry.delta}</span>
          </li>)}
        </ul>}
      </section>
    </> : <div className="space-y-3 border-y border-[#D9DCD6] py-6">
      <h3 className="text-lg font-medium">Setup needed</h3>
      <p className="text-[15px] leading-relaxed text-[#5D635E]">You are signed in, but your profile is not ready. Credits are unavailable until setup finishes.</p>
      <button type="button" className={button} disabled={busy !== null} onClick={() => void bootstrap()}>{busy === 'bootstrap' ? 'Setting up…' : 'Retry setup'}</button>
    </div>}
    <p role="status" aria-live="polite" className="text-sm leading-relaxed text-[#5D635E]">{error}</p>
    <button type="button" className={button} disabled={busy !== null} onClick={() => void signOut()}>{busy === 'logout' ? 'Signing out…' : 'Sign out'}</button>
  </section>;
}
