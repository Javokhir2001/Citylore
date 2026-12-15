import Link from 'next/link';

export function Brand() {
  return (
    <Link
      className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-sm"
      href="/"
      aria-label="CityLore home"
    >
      <img src="/brand/mark.svg" width={28} height={28} alt="" />
      <span className="text-2xl font-semibold tracking-[-0.0625rem]">citylore</span>
    </Link>
  );
}
