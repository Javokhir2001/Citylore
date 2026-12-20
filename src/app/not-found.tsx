import Link from 'next/link';
import { Icon } from '../components/icon';
import { PageHeading } from '../components/page-heading';

export default function NotFound() {
  return (
    <section className="mx-auto w-full max-w-[680px] compact:mx-0">
      <PageHeading eyebrow="Off the beaten path" title="This place isn’t on our map." />
      <Link
        className="inline-flex min-h-[54px] max-w-full items-center justify-between
          gap-6 rounded-sm bg-ink px-4 py-3 text-sm font-medium text-paper
          hover:bg-button-hover"
        href="/map"
      >
        Back to exploring <Icon name="arrow-right" />
      </Link>
    </section>
  );
}
