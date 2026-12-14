import type { Metadata } from 'next';
import Link from 'next/link';
import { Navigation } from '../components/navigation';
import './globals.css';
export const metadata: Metadata = { title:{default:'CityLore — Look closer.',template:'%s · CityLore'},description:'A personal city guide. Discover nearby places and the stories behind them.' };
export default function Layout({children}:{children:React.ReactNode}) {
  return <html lang="en"><body><a className="skip-link" href="#main">Skip to content</a><div className="app-frame"><header className="masthead"><Link className="brand" href="/" aria-label="CityLore home">citylore<span aria-hidden="true">.</span></Link><span className="edition">A city, seen differently.</span><Link className="account-link" href="/login">Sign in <span aria-hidden="true">↗</span></Link></header><Navigation/><main id="main">{children}</main><footer className="footer"><span>Made for the curious.</span><span>Application preview · services not connected</span></footer></div></body></html>;
}
