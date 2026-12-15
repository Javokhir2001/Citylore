import Link from 'next/link';
import { Icon } from '../components/icon';

export default function Home() {
  return (
    <section className="flex max-w-[680px] flex-1 flex-col">
      <div className="mt-11">
        <h1
          className="text-[clamp(3.375rem,16vw,4rem)] leading-[1.01]
            font-medium tracking-[-0.065em]"
        >
          Look<br />closer.
        </h1>
        <p className="mt-6 max-w-[33ch] text-muted">
          A city is more than its landmarks. Find the stories hiding in plain sight.
        </p>
        <img
          className="mt-8 h-[76px] w-[134px]"
          src="/illustrations/houses.svg"
          width={134}
          height={76}
          alt=""
        />
      </div>
      <div className="pt-10 compact:mt-auto">
        <Link
          className="flex min-h-[54px] w-full max-w-[320px] items-center justify-between
            gap-6 rounded-sm bg-ink px-4 py-3 text-sm font-medium text-paper
            hover:bg-button-hover compact:max-w-none"
          href="/map"
        >
          Explore <Icon name="arrow-right" />
        </Link>
      </div>
    </section>
  );
}
