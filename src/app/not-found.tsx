import Link from 'next/link';

export default function NotFound() {
  return (
    <section className="mb-10 max-w-[800px] compact:mb-7">
      <p className="mb-[22px] text-[0.7rem] leading-[1.5] font-bold tracking-[0.18em]
        text-accent uppercase">
        Off the beaten path
      </p>
      <h1 className="font-display text-[clamp(2.4rem,4.6vw,4.5rem)] leading-[1.08]
        font-normal tracking-[-0.045em] text-balance">
        This place isn’t on our map.
      </h1>
      <Link
        className="inline-flex min-h-[52px] items-center justify-between gap-9
          rounded-sm bg-ink px-[22px] py-3 text-[0.9rem] text-paper
          hover:bg-button-hover"
        href="/map"
      >
        Back to exploring ↗
      </Link>
    </section>
  );
}
