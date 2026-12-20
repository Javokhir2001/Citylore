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
          <div className="mx-auto flex min-h-svh max-w-[1600px] flex-col px-6 compact:px-4 has-[[data-immersive=chat]]:h-dvh [&:has([data-immersive])>footer]:hidden">
            <header className="flex min-h-16 shrink-0 items-center justify-between gap-4">
              <Brand />
              <Navigation />
              <AccountControl />
            </header>
            <main id="main" className="flex min-h-0 flex-1 flex-col pt-4 pb-6 has-[[data-immersive=chat]]:pt-2 has-[[data-immersive=chat]]:pb-4 compact:has-[[data-immersive]]:pb-[calc(92px+env(safe-area-inset-bottom))]">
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