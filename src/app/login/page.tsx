import Link from 'next/link';
export const metadata={title:'Sign in'};
export default function Login(){return <section className="login-page"><p className="eyebrow">Your city is waiting</p><h1>Let the city in.</h1><section className="connection-state"><h2>Sign-in is not connected</h2><p>Email sign-in will use managed authentication. This preview does not collect your email, send codes, create sessions or grant credits.</p><Link className="button" href="/map">Back to exploring ↗</Link></section></section>;}
