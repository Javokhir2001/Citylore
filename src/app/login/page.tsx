import Link from 'next/link';

export const metadata = { title: 'Sign in' };

export default function Login() {
  return (
    <section className="mx-auto my-4 max-w-[680px]">
      <p className="mb-[22px] text-[0.7rem] leading-[1.5] font-bold tracking-[0.18em]
        text-accent uppercase">
        Your city is waiting
      </p>
      <h1 className="font-display text-[clamp(2.7rem,5.6vw,5.6rem)] leading-[1.08]
        font-normal tracking-[-0.045em] text-balance">
        Let the city in.
      </h1>
      <section className="mt-8 max-w-[760px] rounded-sm border border-rule bg-surface p-8 compact:p-6">
        <h2 className="font-display text-[1.8rem] leading-[1.2] font-normal">
          Sign-in is not connected
        </h2>
        <p className="my-[18px] text-muted">
          Email sign-in will use managed authentication. This preview does not collect
          your email, send codes, create sessions or grant credits.
        </p>
        <Link
          className="inline-flex min-h-[52px] items-center justify-between gap-9
            rounded-sm bg-ink px-[22px] py-3 text-[0.9rem] text-paper
            hover:bg-button-hover"
          href="/map"
        >
          Back to exploring ↗
        </Link>
      </section>
    </section>
  );
}
