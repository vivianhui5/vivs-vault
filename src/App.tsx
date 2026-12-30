import { useEffect, useState } from 'react';
import { ChartPie, House, Landmark, Gauge, Lock, ReceiptText, RefreshCw, Settings, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { VaultProvider, useVault } from './store';
import type { Initial } from './store';
import { fetchVault, loadDemo, logout, session } from './api';
import type { AuthState } from './api';

const SIGNED_OUT: AuthState = { setupComplete: true, needsPasskey: false, enrollOpen: false };
import { Login } from './pages/Login';
import { TxDrawerProvider } from './components/TxDrawer';
import { Dashboard } from './pages/Dashboard';
import { Transactions } from './pages/Transactions';
import { Income } from './pages/Income';
import { Spending } from './pages/Spending';
import { Budgets } from './pages/Budgets';
import { Buckets } from './pages/Buckets';
import { Rules } from './pages/Rules';
import { Accounts, PlaidOAuthReturn } from './pages/Accounts';
import { PageBoundary } from './components/PageBoundary';
import { NetWorth } from './pages/NetWorth';
import { Savings } from './pages/Savings';
import { Subscriptions } from './pages/Subscriptions';
import { Tags } from './pages/Tags';
import { Categories } from './pages/Categories';

/** Seven tabs. Related pages sit under one tab, with small tabs across the top. */
const GROUPS: { label: string; icon: LucideIcon; pages: [string, string][] }[] = [
  { label: 'Home', icon: House, pages: [['', 'Home']] },
  { label: 'Transactions', icon: ReceiptText, pages: [['transactions', 'Transactions']] },
  { label: 'Spending', icon: ChartPie, pages: [['spending', 'Overview'], ['subscriptions', 'Subscriptions'], ['tags', 'Tags']] },
  { label: 'Budgets', icon: Gauge, pages: [['budgets', 'Budgets'], ['buckets', 'Buckets']] },
  { label: 'Income', icon: Wallet, pages: [['income', 'Income'], ['savings', 'Savings']] },
  { label: 'Settings', icon: Settings, pages: [['categories', 'Categories'], ['rules', 'Rules']] },
  { label: 'Accounts', icon: Landmark, pages: [['accounts', 'Accounts'], ['net-worth', 'Net worth']] },
];
const groupOf = (path: string) => GROUPS.find((g) => g.pages.some(([p]) => p === path)) ?? GROUPS[0];

function SubNav({ path }: { path: string }) {
  const g = groupOf(path);
  if (g.pages.length < 2) return null;
  return (
    <div className="subnav" role="tablist" aria-label={g.label}>
      {g.pages.map(([p, label]) => (
        <a key={p} role="tab" aria-selected={p === path} href={`#/${p}`} className={p === path ? 'on' : ''}>{label}</a>
      ))}
    </div>
  );
}

function useHash(): [string, URLSearchParams] {
  const read = () => window.location.hash.replace(/^#\/?/, '');
  const [h, setH] = useState(read);
  useEffect(() => {
    const on = () => { setH(read()); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const [path, query = ''] = h.split('?');
  return [path, new URLSearchParams(query)];
}

function Page({ path, q }: { path: string; q: URLSearchParams }) {
  switch (path) {
    case 'transactions': return <Transactions />;
    case 'income': return <Income />;
    case 'spending': return <Spending />;
    case 'subscriptions': return <Subscriptions />;
    case 'tags': return <Tags />;
    case 'savings': return <Savings />;
    case 'budgets': return <Budgets />;
    case 'buckets': return <Buckets />;
    case 'categories': return <Categories />;
    case 'rules': return <Rules key={q.get('from') ?? ''} from={q.get('from') ?? undefined} />;
    case 'accounts': return <Accounts />;
    case 'net-worth': return <NetWorth />;
    default: return <Dashboard />;
  }
}

function ago(iso: string | null): string {
  if (!iso) return 'never';
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
}

function SideFoot({ onSignOut }: { onSignOut: () => void }) {
  const { remote } = useVault();
  if (!remote) {
    return (
      <div className="side-foot">
        <div className="muted">Demo · sample data in this browser</div>
        <button className="btn ghost small sync-btn" disabled title="Start the server to connect banks">
          <RefreshCw size={13} strokeWidth={1.8} /> Sync now
        </button>
      </div>
    );
  }
  const last = remote.items.map((i) => i.last_synced_at).filter(Boolean).sort().at(-1) ?? null;
  const trouble = remote.items.some((i) => i.status !== 'ok');
  return (
    <div className="side-foot">
      {remote.saveError && <div className="neg">Couldn’t save: {remote.saveError}</div>}
      <div className={trouble ? 'neg' : 'muted'}>{remote.items.length ? (trouble ? 'A bank needs attention' : `Synced ${ago(last)}`) : 'No banks linked yet'}</div>
      <button className="btn ghost small sync-btn" onClick={() => remote.sync().catch(() => {})}
        disabled={!remote.plaidConfigured || !remote.items.length || remote.syncing}>
        <RefreshCw size={13} strokeWidth={1.8} className={remote.syncing ? 'spin' : ''} /> {remote.syncing ? 'Syncing…' : 'Sync now'}
      </button>
      <button className="linkish small" onClick={onSignOut}>Lock</button>
    </div>
  );
}

/** Phones only: the logo, plus Sync and Lock, which live in the sidebar on a computer. */
function TopBar({ onSignOut }: { onSignOut: () => void }) {
  const { remote } = useVault();
  return (
    <div className="topbar">
      <a className="logo" href="#/"><span className="logo-mark" />Viv’s Vault</a>
      {remote && (
        <span className="topbar-actions">
          <button className="icon-btn" aria-label="Sync now" onClick={() => remote.sync().catch(() => {})}
            disabled={!remote.plaidConfigured || !remote.items.length || remote.syncing}>
            <RefreshCw size={18} strokeWidth={1.8} className={remote.syncing ? 'spin' : ''} />
          </button>
          <button className="icon-btn" aria-label="Lock" onClick={onSignOut}><Lock size={18} strokeWidth={1.8} /></button>
        </span>
      )}
    </div>
  );
}

function Shell({ onSignOut }: { onSignOut: () => void }) {
  const [path, q] = useHash();
  return (
    <TxDrawerProvider>
      <div className="shell">
        <nav className="side">
          <a className="logo" href="#/"><span className="logo-mark" />Viv’s Vault</a>
          {GROUPS.map((g) => (
            <a key={g.label} href={`#/${g.pages[0][0]}`} className={groupOf(path) === g ? 'on' : ''} aria-current={groupOf(path) === g ? 'page' : undefined}>
              <g.icon size={18} strokeWidth={1.8} aria-hidden /><span>{g.label === 'Transactions' ? <><span className="long">Transactions</span><span className="short">Activity</span></> : g.label}</span>
            </a>
          ))}
          <SideFoot onSignOut={onSignOut} />
        </nav>
        <main className="main"><TopBar onSignOut={onSignOut} /><SubNav path={path} /><PageBoundary key={path}>{window.location.pathname === '/plaid-oauth' ? <PlaidOAuthReturn /> : <Page path={path} q={q} />}</PageBoundary></main>
      </div>
    </TxDrawerProvider>
  );
}

type Boot =
  | { s: 'loading' }
  | { s: 'error'; message: string }
  | { s: 'login'; auth: AuthState }
  | { s: 'ready'; mode: 'demo' | 'remote'; initial: Initial };

export default function App() {
  const [boot, setBoot] = useState<Boot>({ s: 'loading' });

  const start = async () => {
    try {
      const ses = await session();
      if (ses.mode === 'demo') return setBoot({ s: 'ready', mode: 'demo', initial: { data: loadDemo() } });
      if (!ses.authenticated) return setBoot({ s: 'login', auth: ses });
      const v = await fetchVault();
      setBoot({ s: 'ready', mode: 'remote', initial: v });
    } catch {
      setBoot({ s: 'error', message: 'Can’t reach the server.' });
    }
  };

  useEffect(() => {
    start();
    // Any request that finds the session gone sends you back to the lock screen.
    const onOut = () => setBoot({ s: 'login', auth: SIGNED_OUT });
    window.addEventListener('vault:signed-out', onOut);
    return () => window.removeEventListener('vault:signed-out', onOut);
  }, []);

  const signOut = async () => { await logout(); setBoot({ s: 'login', auth: SIGNED_OUT }); };

  if (boot.s === 'loading') return <div className="login-wrap"><span className="logo-mark pulse" /></div>;
  if (boot.s === 'error') return <div className="login-wrap"><p className="muted">{boot.message}</p></div>;
  if (boot.s === 'login') return <Login auth={boot.auth} onDone={start} />;
  return (
    <VaultProvider initial={boot.initial} mode={boot.mode}>
      <Shell onSignOut={signOut} />
    </VaultProvider>
  );
}
