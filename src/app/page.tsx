import Link from 'next/link';

export default function Home() {
  return (
    <>
      <section
        className="grid grid-cols-[1.5fr_1fr] items-center gap-[9%] pt-3 pb-16
          compact:grid-cols-1 compact:gap-8 compact:pt-0 compact:pb-8"
      >
        <div>
          <p className="mb-[22px] text-[0.7rem] leading-[1.5] font-bold tracking-[0.18em]
            text-accent uppercase">
            Your personal city field guide
          </p>
          <h1
            className="font-display text-[clamp(2.7rem,5.6vw,5.6rem)] leading-[1.08]
              font-normal tracking-[-0.045em] text-balance compact:max-w-[12ch]"
          >
            A different way to meet a city.
          </h1>
          <p className="my-7 max-w-[34ch] text-[1.2rem] text-muted">
            Walk past the familiar. Find the stories hiding in plain sight.
          </p>
          <Link
            className="inline-flex min-h-[52px] items-center justify-between gap-9
              rounded-sm bg-ink px-[22px] py-3 text-[0.9rem] text-paper
              hover:bg-button-hover"
            href="/map"
          >
            Take a look around <span aria-hidden="true">↗</span>
          </Link>
          <p className="mt-[18px] max-w-[44ch] text-[0.76rem] text-muted">
            An early look at CityLore. No account required for this interface preview.
          </p>
        </div>
        <aside
          className="flex flex-col justify-center self-stretch border border-note-border
            bg-note px-8 py-10 compact:p-7"
        >
          <span className="mb-[22px] block text-[0.7rem] leading-[1.5] font-bold
            tracking-[0.18em] text-accent uppercase">
            A note for the curious
          </span>
          <p className="font-display text-[clamp(1.8rem,3vw,2.8rem)] leading-[1.25]
            tracking-[-0.03em] compact:max-w-[24ch]">
            The best part of a city isn’t always on the itinerary.
          </p>
          <span className="my-7 block w-11 border-t border-ink" />
          <span className="text-[0.85rem] text-muted">
            Look closer.<br />
            Ask a question.<br />
            Follow the story.
          </span>
        </aside>
      </section>
      <section className="max-w-[800px] border-t border-rule py-8">
        <span className="mb-[22px] block text-[0.7rem] leading-[1.5] font-bold
          tracking-[0.18em] text-accent uppercase">
          Built for wandering
        </span>
        <p className="mb-6 font-display text-[1.8rem] leading-[1.4]">
          A landmark. A neighborhood mosaic. That building you’ve walked past a hundred times.{' '}
          <em className="text-accent">There’s a story there.</em>
        </p>
        <Link
          className="inline-flex min-h-11 items-center gap-[18px] text-[0.88rem]
            underline underline-offset-[5px]"
          href="/chat"
        >
          Explore the storytelling screen ↗
        </Link>
      </section>
    </>
  );
}
