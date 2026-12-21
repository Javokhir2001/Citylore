import Link from 'next/link';
import { LoginForm } from '../../components/login-form';
import { safeReturnPath } from '../../lib/sign-in-intent';
import { backendConfig } from '../../server/backend/config';
import { Icon } from '../../components/icon';

export const metadata = { title: 'Sign in' };

export default async function Login({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const returnTo = safeReturnPath((await searchParams).returnTo);
  return (
    <section className="mx-auto w-full max-w-[448px] compact:mx-0 compact:max-w-[680px]">
      <h1 className="mb-4 text-2xl font-medium tracking-tight">Sign in</h1>
      {backendConfig() ? (
        <div className="space-y-5">
          <p className="text-sm leading-relaxed text-muted">20 starter credits for a new account after email verification and setup, once per account. No credit card needed. Live AI is not enabled in this preview.</p>
          <LoginForm returnTo={returnTo} />
          <Link href="/map" className="inline-flex min-h-11 items-center text-sm underline underline-offset-4">Keep exploring without signing in</Link>
        </div>
      ) : (
        <section className="border-t border-rule pt-6">
          <h2 className="text-xl leading-[1.3] font-medium">Sign-in is not connected</h2>
          <p className="mt-4 text-muted">
            Email sign-in will use managed authentication. This preview does not collect
            your email, send codes, create sessions or grant credits.
          </p>
          <Link
            className="mt-8 inline-flex min-h-[54px] max-w-full items-center justify-between
              gap-6 rounded-sm bg-ink px-4 py-3 text-sm font-medium text-paper
              hover:bg-button-hover"
            href="/map"
          >
            Back to exploring <Icon name="arrow-right" />
          </Link>
        </section>
      )}
    </section>
  );
}
