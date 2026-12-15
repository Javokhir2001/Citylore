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
    <section
      aria-label={title}
      className="max-w-[760px] rounded-sm border border-rule bg-surface
        p-8 compact:p-6"
    >
      <p className="mb-4 text-[0.7rem] leading-[1.5] font-bold tracking-[0.18em] text-accent uppercase">
        Application preview
      </p>
      <h2 className="font-display text-[1.8rem] leading-[1.2] font-normal">
        {title}
      </h2>
      <p className="my-[18px] text-muted">{children}</p>
      <Link
        className="inline-flex min-h-11 items-center gap-[18px] text-[0.88rem]
          underline underline-offset-[5px]"
        href="/login"
      >
        About sign-in <span aria-hidden="true">↗</span>
      </Link>
    </section>
  );
}
