import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { Navigation } from '../components/navigation';
import './globals.css';

export const metadata: Metadata = {
  title: {
    default: 'CityLore — Look closer.',
    template: '%s · CityLore',
  },
  description: 'A personal city guide. Discover nearby places and the stories behind them.',
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="bg-paper text-ink">
      <body className="m-0 font-body leading-[1.6]">
        <a
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3
            focus:z-100 focus:bg-ink focus:p-3 focus:text-white"
          href="#main"
        >
          Skip to content
        </a>
        <div className="mx-auto max-w-[1360px] px-[6vw] compact:px-6">
          <header
            className="flex min-h-[104px] items-center justify-between gap-6
              border-b border-rule compact:min-h-[84px]"
          >
            <Link
              className="font-display text-[2.2rem] font-bold tracking-[-0.07em]"
              href="/"
              aria-label="CityLore home"
            >
              citylore<span className="text-accent" aria-hidden="true">.</span>
            </Link>
            <span className="text-[0.85rem] text-muted compact:hidden">
              A city, seen differently.
            </span>
            <Link
              className="flex min-h-11 items-center gap-3 text-[0.85rem]"
              href="/login"
            >
              Sign in <span aria-hidden="true">↗</span>
            </Link>
          </header>
          <Navigation />
          <main
            id="main"
            className="min-h-[calc(100svh-270px)] pt-14 pb-16
              compact:min-h-[calc(100svh-250px)] compact:pt-9 compact:pb-10"
          >
            {children}
          </main>
          <footer
            className="flex min-h-[90px] items-center justify-between gap-5
              border-t border-rule text-[0.72rem] text-muted
              compact:flex-col compact:items-start compact:gap-2
              compact:pt-5 compact:pb-[100px]"
          >
            <span>Made for the curious.</span>
            <span>Application preview · services not connected</span>
          </footer>
        </div>
      </body>
    </html>
  );
}
