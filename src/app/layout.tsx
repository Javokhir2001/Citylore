import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AccountProvider } from '../lib/hooks/use-account';
import { backendConfig } from '../server/backend/config';
import { AccountControl } from '../components/account-control';
import { Brand } from '../components/brand';
import { Navigation } from '../components/navigation';
import './globals.css';

// A fresh CSP nonce is applied during request-time rendering, never static HTML.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: {
    default: 'CityLore — Look closer.',
    template: '%s · CityLore',
  },
  description: 'A personal city guide. Discover nearby places and the stories behind them.',
  icons: { icon: '/brand/app-icon.svg' },
};

export default function Layout({ children }: { children: ReactNode }) {
  const configured = Boolean(backendConfig());

  return (
    <html lang="en" className="bg-paper text-ink">
      <body className="m-0 font-body text-[0.9375rem] leading-[1.65]">
        <a
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3
            focus:z-100 focus:bg-ink focus:p-3 focus:text-paper"
          href="#main"
        >
          Skip to content
        </a>
        <AccountProvider configured={configured}>
          <div className="mx-auto flex min-h-svh max-w-[1120px] flex-col px-12 compact:px-7">
            <header className="flex min-h-[90px] items-center justify-between gap-4">
              <Brand />
              <Navigation />
              <AccountControl />
            </header>
            <main id="main" className="flex flex-1 flex-col pt-9 pb-8">
              {children}
            </main>
            <footer
              className="pt-4 pb-6 text-[0.6875rem] text-muted
                compact:pb-[calc(96px+env(safe-area-inset-bottom))]"
            >
              {configured
                ? 'Application preview · AI/map services not connected'
                : 'Application preview · services not connected'}
            </footer>
          </div>
        </AccountProvider>
      </body>
    </html>
  );
}
