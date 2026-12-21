import Link from 'next/link';
import { Icon } from '../components/icon';
import { WalkingGuide } from '../components/walking-guide';

export default function Home() {
  return (
    <section className="mx-auto grid w-full max-w-[760px] flex-1 grid-cols-2 content-start gap-x-16 compact:mx-0 compact:flex compact:flex-col">
      <div className="mt-11 compact:[@media(max-height:650px)]:mt-4">
        <h1
          className="text-[clamp(3.375rem,16vw,4rem)] leading-[1.01]
            font-medium tracking-[-0.065em] compact:[@media(max-height:650px)]:text-5xl"
        >
          Look<br />closer.
        </h1>
        <p className="mt-6 hidden max-w-[33ch] text-muted compact:block compact:[@media(max-height:650px)]:mt-3">
          A city is more than its landmarks. Find the stories hiding in plain sight.
        </p>
        <WalkingGuide />
      </div>
      <div className="self-center pt-11 compact:mt-auto compact:w-full compact:pt-10 compact:[@media(max-height:650px)]:pt-4">
        <p className="mb-8 text-muted compact:hidden">
          <span className="mb-3 block text-lg font-medium text-ink">Your personal city guide.</span>
          Find places worth a closer look on the map, and explore the stories behind
          them — at your own pace.
        </p>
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
