import { signInHref } from '../lib/sign-in-intent';

/** Static editorial example from the published catalog; no inference or session. */
export function GuestChat({ intent }: { intent: string }) {
  return (
    <section
      aria-label="Sample conversation"
      data-guest-chat
      className="mx-auto flex min-h-0 w-full max-w-[760px] flex-col overflow-hidden rounded-2xl border border-rule bg-paper"
    >
      <header className="flex shrink-0 items-center justify-between gap-3 border-b border-rule px-5 py-2 compact:px-4">
        <div>
          <h2 className="text-sm font-medium">Sample conversation</h2>
          <p className="text-xs text-muted">Not live · nothing saved</p>
        </div>
        <a href="/map" className="inline-flex min-h-11 shrink-0 items-center text-sm underline underline-offset-4">
          Open map
        </a>
      </header>

      <div className="min-h-0 overflow-y-auto overscroll-contain px-5 py-5 compact:px-4 compact:py-4" tabIndex={0} aria-label="Read the sample">
        <div className="flex flex-col gap-4">
          <p className="ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-ink px-4 py-3 text-[15px] leading-6 text-paper">
            What should I look for in Amir Temur Square?
          </p>
          <div className="mr-auto max-w-[92%] rounded-2xl rounded-bl-sm bg-surface px-4 py-3 text-[15px] leading-6">
            <p className="mb-2 text-xs font-medium text-muted">From the city catalog</p>
            <p>Look for the bronze monument to Amir Temur on horseback. Its pedestal carries the motto “Strength is in justice” in four languages.</p>
            <a
              href="https://uzbekistan.travel/en/o/sqvare-of-amir-temur/"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-flex min-h-11 items-center text-xs text-muted underline underline-offset-4"
            >
              Official tourism source
            </a>
          </div>
        </div>
      </div>

      <div className="max-h-[40dvh] shrink-0 overflow-y-auto border-t border-rule px-5 py-4 compact:px-4 compact:py-3" tabIndex={0} aria-label="Sign in and preview details">
        <p className="mb-3 text-sm text-muted">Map browsing is free. Live AI is not enabled yet.</p>
        <a
          href={signInHref(intent)}
          className="flex min-h-[54px] w-full items-center justify-center rounded-sm bg-ink px-4 py-3 text-sm font-medium text-paper hover:bg-button-hover focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink"
        >
          Sign in to continue
        </a>
        <p className="mt-2 text-center text-xs text-muted">20 starter credits · No credit card needed</p>
        <details className="mt-1 text-xs text-muted">
          <summary className="mx-auto flex min-h-11 w-fit cursor-pointer items-center px-2 underline underline-offset-4">
            About this preview &amp; credits
          </summary>
          <p className="pt-1 leading-relaxed">
            This is a catalog excerpt, not an AI response. This sample does not create or save a conversation.
            {' '}20 starter credits are granted once per new account after email verification and setup.
            They are a finite allowance for AI use when enabled.
          </p>
        </details>
      </div>
    </section>
  );
}
