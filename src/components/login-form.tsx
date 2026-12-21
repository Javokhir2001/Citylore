'use client';

import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useAccount } from '../lib/hooks/use-account';
import { safeReturnPath } from '../lib/sign-in-intent';

const primary = 'scroll-mb-24 min-h-[54px] w-full rounded-[5px] bg-[#181B19] px-5 py-3 text-sm font-medium text-[#FCFCFA] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#181B19] disabled:cursor-wait disabled:opacity-60';
const secondary = 'scroll-mb-24 min-h-11 rounded-[5px] px-2 py-2 text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#181B19] disabled:opacity-60';
const field = 'scroll-mb-24 min-h-[54px] w-full rounded-[5px] border border-[#D9DCD6] bg-[#FCFCFA] px-4 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#181B19]';

export function LoginForm({ returnTo = '/map' }: { returnTo?: string }) {
  const destination = safeReturnPath(returnTo);
  const account = useAccount();
  const router = useRouter();
  const id = useId();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const locked = useRef(false);
  const busy = submitting || account.busy !== null;
  useEffect(() => {
    if (account.status === 'signed-in' && account.account?.profile) router.replace(destination);
  }, [account.status, account.account?.profile, router, destination]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked.current) return;
    locked.current = true;
    setSubmitting(true);
    try {
      if (sent) await account.verifyCode(email.trim(), code);
      else if (await account.requestCode(email.trim())) setSent(true);
    } finally {
      setCode('');
      locked.current = false;
      setSubmitting(false);
    }
  }

  if (account.status === 'unconfigured') return <p className="text-[15px] leading-relaxed text-[#5D635E]">Sign-in is not connected yet. No account request has been made.</p>;
  if (account.status === 'loading') return <p role="status" className="text-[15px] text-[#5D635E]">Checking your session…</p>;
  if (account.status === 'signed-in') return <section aria-label="Account setup" className="max-w-md space-y-4 text-[#181B19]">
    {account.account?.profile ? <p role="status">Returning to your discovery…</p> : <>
      <h2 className="text-xl font-medium">Setup needed</h2>
      <p className="text-[15px] leading-relaxed text-[#5D635E]">You are signed in. Finish setting up your profile before exploring.</p>
      <p role="status" aria-live="polite">{account.error}</p>
      <button type="button" className={primary} disabled={busy} onClick={() => void account.bootstrap()}>{busy ? 'Setting up…' : 'Retry setup'}</button>
      <button type="button" className={secondary} disabled={busy} onClick={() => void account.signOut()}>Sign out</button>
    </>}
  </section>;

  return <form onSubmit={submit} className="max-w-md space-y-5 text-[#181B19]" aria-label="Sign in" aria-busy={busy}>
    <p className="text-[15px] leading-relaxed text-[#5D635E]">Use your email to sign in with a one-time code. No password needed.</p>
    <div className="space-y-2">
      <label htmlFor={`${id}-email`} className="block text-sm font-medium">Email</label>
      <input id={`${id}-email`} name="email" type="email" autoComplete="email" maxLength={254} required value={email} disabled={busy || sent} onChange={event => setEmail(event.target.value)} className={field} />
    </div>
    {sent && <div className="space-y-2">
      <label htmlFor={`${id}-code`} className="block text-sm font-medium">Six-digit code</label>
      <input id={`${id}-code`} name="code" type="text" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" minLength={6} maxLength={6} required value={code} disabled={busy} onChange={event => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} aria-describedby={`${id}-message`} className={field} />
    </div>}
    <p id={`${id}-message`} role="status" aria-live="polite" aria-atomic="true" className="text-sm leading-relaxed text-[#5D635E]">
      {account.error ?? (sent ? 'If this email can receive a sign-in code, it will arrive shortly. Check your inbox and spam folder.' : 'A code will be sent if this email can receive one.')}
    </p>
    <button type="submit" disabled={busy} className={primary}>{busy ? 'Please wait…' : sent ? 'Verify code' : 'Send code'}</button>
    {sent && <div className="flex flex-wrap gap-x-4 gap-y-1">
      <button type="button" disabled={busy} className={secondary} onClick={async () => {
        if (locked.current) return;
        locked.current = true;
        setSubmitting(true);
        setCode('');
        try { await account.requestCode(email.trim()); } finally { locked.current = false; setSubmitting(false); }
      }}>Resend code</button>
      <button type="button" disabled={busy} className={secondary} onClick={() => { setCode(''); setSent(false); }}>Use another email</button>
    </div>}
    {account.status === 'error' && <button type="button" disabled={busy} className={secondary} onClick={() => void account.refresh()}>Retry session</button>}
  </form>;
}
