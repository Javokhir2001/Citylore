import Link from 'next/link';
import type { ReactNode } from 'react';

export function ConnectionState({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section aria-label={title} className="max-w-[680px] border-t border-rule pt-6">
      <p className="mb-4 text-[0.6875rem] text-muted">Application preview</p>
      <h2 className="text-xl leading-[1.3] font-medium">{title}</h2>
      <p className="mt-4 text-muted">{children}</p>
      <Link
        className="mt-2 inline-flex min-h-11 items-center rounded-sm text-sm
          underline underline-offset-4"
        href="/login"
      >
        About sign-in
      </Link>
    </section>
  );
}
