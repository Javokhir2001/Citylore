import Link from 'next/link';
import { LoginForm } from '../../components/login-form';
import { backendConfig } from '../../server/backend/config';
import { Icon } from '../../components/icon';
import { PageHeading } from '../../components/page-heading';

export const metadata = { title: 'Sign in' };

export default function Login() {
  return (
    <section className="mx-auto w-full max-w-[448px] compact:mx-0 compact:max-w-[680px]">
      <PageHeading eyebrow="Your city is waiting" title="Let the city in." />
      {backendConfig() ? (
        <LoginForm />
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
