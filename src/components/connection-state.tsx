import Link from 'next/link';
export function ConnectionState({title,children}:{title:string;children:React.ReactNode}) {
  return <section className="connection-state" aria-labelledby="connection-title"><p className="eyebrow">Application preview</p><h2 id="connection-title">{title}</h2><p>{children}</p><Link className="text-link" href="/login">About sign-in <span aria-hidden="true">↗</span></Link></section>;
}
