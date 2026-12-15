export type AccountStatus = 'unconfigured' | 'loading' | 'signed-out' | 'signed-in' | 'error';
export interface Profile {
  id: string;
  email: string | null;
  display_name: string | null;
  language: 'en' | 'ru' | 'uz';
  role: 'user' | 'admin' | 'demo';
  credit_balance: number;
  created_at: string;
  updated_at: string;
}
export interface LedgerEntry { id: string; owner_id: string; delta: number; reason: string; created_at: string }
export interface Account { user: { id: string; email: string | null }; profile: Profile | null; ledger: LedgerEntry[] }
export interface City { id: string; name: string; default_zoom: number }
export interface Poi { id: string; city_id: string; name: string; name_local: string | null; category: string; hook: string }
export interface Catalog { cities: City[]; pois: Poi[] }
export interface AccountState {
  status: AccountStatus;
  account: Account | null;
  error: string | null;
  busy: string | null;
  catalog: Catalog | null;
  catalogStatus: 'idle' | 'loading' | 'ready' | 'error';
  catalogError: string | null;
}
export interface AccountActions {
  requestCode(email: string): Promise<boolean>;
  verifyCode(email: string, code: string): Promise<boolean>;
  refresh(): Promise<boolean>;
  bootstrap(): Promise<boolean>;
  signOut(): Promise<boolean>;
  loadCatalog(): Promise<boolean>;
}
export type AccountContextValue = AccountState & AccountActions;
