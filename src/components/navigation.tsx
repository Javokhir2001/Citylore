"use client";

import Link from 'next/link';
import { usePathname } from 'next/navigation';

const destinations = [
  ['/map', 'Map'],
  ['/chat', 'Chat'],
  ['/profile', 'Profile'],
] as const;

export function Navigation() {
  const path = usePathname();

  return (
    <nav
      className="flex gap-2 border-b border-rule py-4
        compact:fixed compact:inset-x-0 compact:bottom-0 compact:z-10
        compact:justify-around compact:border-t compact:border-b-0
        compact:bg-paper compact:px-4 compact:pt-2
        compact:pb-[calc(8px+env(safe-area-inset-bottom))]"
      aria-label="Main navigation"
    >
      {destinations.map(([href, label]) => (
        <Link
          key={href}
          href={href}
          aria-current={path === href ? 'page' : undefined}
          className="flex min-h-11 min-w-[100px] items-center justify-center
            gap-[9px] rounded-sm text-[0.9rem]
            hover:shadow-[inset_0_0_0_1px_var(--line)]
            aria-[current=page]:bg-ink aria-[current=page]:text-paper
            compact:min-w-0 compact:flex-1"
        >
          <span className="text-[1.3rem]" aria-hidden="true">
            {label === 'Map' ? '↗' : label === 'Chat' ? '≋' : '○'}
          </span>
          {label}
        </Link>
      ))}
    </nav>
  );
}
