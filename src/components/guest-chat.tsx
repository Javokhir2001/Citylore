import { signInHref } from '../lib/sign-in-intent';

/** Static editorial example from the published catalog; no inference or session. */
export function GuestChat({ intent }: { intent: string }) {
  return <section aria-label="Sample conversation" className="flex min-h-0 flex-1 flex-col rounded-2xl border border-rule bg-paper">
    <header className="flex flex-wrap items-center justify-between gap-x-4 border-b border-rule px-5 py-2 compact:px-4">
      <h2 className="text-sm font-medium">Sample conversation</h2>
      <a href="/map" className="inline-flex min-h-11 items-center text-sm underline underline-offset-4">Open map</a>
    </header>
    <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 compact:px-4" tabIndex={0} aria-label="Read the sample">
      <p className="max-w-prose text-sm leading-relaxed text-muted">Static preview — not a live chat.</p>
      <div className="mx-auto max-w-2xl space-y-5">
        <p className="ml-auto w-fit max-w-full rounded-2xl bg-surface px-4 py-3 text-[15px] leading-6">What should I look for in Amir Temur Square?</p>
        <div className="max-w-prose space-y-3 text-[15px] leading-6">
          <p className="text-xs font-medium text-muted">Catalog excerpt · not an AI response</p>
          <p>Its bronze equestrian monument depicts Amir Temur as a ruler and statesman, without a weapon in his hands. The monument carries the motto “Strength is in justice” in four languages.</p>
          <a href="https://uzbekistan.travel/en/o/sqvare-of-amir-temur/" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-sm underline underline-offset-4">Source: Uzbekistan’s official tourism portal</a>
        </div>
      </div>
      <p className="max-w-prose text-sm leading-relaxed text-muted">Map browsing is free. Starter credits are a finite allowance for AI use when enabled, granted once per new account after email verification and setup. This sample does not create or save a conversation.</p>
    </div>
    <div className="shrink-0 space-y-2 border-t border-rule px-5 py-3 compact:px-4">
      <p className="text-sm leading-relaxed text-muted">Live AI is not enabled in this preview.</p>
      <p className="text-sm leading-relaxed">20 starter credits per new verified account. No credit card needed.</p>
      <a href={signInHref(intent)} className="inline-flex min-h-11 items-center rounded-sm bg-ink px-4 py-3 text-sm font-medium text-paper hover:bg-button-hover focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink">Sign in to continue</a>
    </div>
  </section>;
}
