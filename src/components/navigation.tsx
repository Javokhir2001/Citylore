"use client";

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Icon } from './icon';

const destinations = [
  ['/map', 'Map', 'map'],
  ['/chat', 'Chat', 'chat'],
  ['/profile', 'Profile', 'profile'],
] as const;

export function Navigation() {
  const path = usePathname();

  return (
    <nav
      className="flex gap-2 compact:fixed compact:inset-x-0 compact:bottom-0
        compact:z-10 compact:justify-around compact:border-t compact:border-rule
        compact:bg-paper compact:px-4 compact:pt-3
        compact:pb-[calc(12px+env(safe-area-inset-bottom))]"
      aria-label="Main navigation"
    >
      {destinations.map(([href, label, icon]) => (
        <Link
          key={href}
          href={href}
          aria-current={path === href ? 'page' : undefined}
          className="flex min-h-12 min-w-[84px] items-center justify-center gap-2
            rounded-sm text-xs hover:bg-surface aria-[current=page]:font-bold
            aria-[current=page]:[--cl-icon-stroke:2.5]
            compact:min-w-0 compact:flex-1 compact:flex-col compact:gap-1
            compact:text-[0.6875rem]"
        >
          <Icon name={icon} />
          {label}
        </Link>
      ))}
    </nav>
  );
}
