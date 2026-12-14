"use client";
import Link from 'next/link';
import { usePathname } from 'next/navigation';
const destinations = [['/map','Map'],['/chat','Chat'],['/profile','Profile']] as const;
export function Navigation() {
  const path=usePathname();
  return <nav className="navigation" aria-label="Main navigation">{destinations.map(([href,label])=>
    <Link key={href} href={href} aria-current={path===href?'page':undefined}><span className="nav-mark" aria-hidden="true">{label==='Map'?'↗':label==='Chat'?'≋':'○'}</span>{label}</Link>)}</nav>;
}
