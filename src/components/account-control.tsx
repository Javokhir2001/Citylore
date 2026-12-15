'use client';

import Link from 'next/link';
import { useAccount } from '../lib/hooks/use-account';

export function AccountControl() {
  const { status, account } = useAccount();
  const signedIn = status === 'signed-in' && account !== null;
  const label = signedIn
    ? account.profile ? `${account.profile.credit_balance} credits` : 'Account'
    : 'Sign in';

  return (
    <Link
      className="inline-flex min-h-11 min-w-16 items-center justify-center
        rounded-full px-2.5 text-xs hover:underline hover:underline-offset-4
        focus-visible:outline-2 focus-visible:outline-offset-2"
      href={signedIn ? '/profile' : '/login'}
    >
      {label}
    </Link>
  );
}
