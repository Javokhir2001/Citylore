import { ConnectionState } from '../../components/connection-state';
export const metadata={title:'Profile'};
export default function ProfilePage(){return <><header className="page-heading"><p className="eyebrow">Explore / Profile</p><h1>Your CityLore.</h1><p>Your stories, your preferences, your next discovery.</p></header><ConnectionState title="No account connected">Balance and ledger are unavailable until real sign-in and backend integration are connected. This preview does not display a simulated wallet or user profile.</ConnectionState></>;}
