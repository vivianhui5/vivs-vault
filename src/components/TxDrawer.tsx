import { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { useVault } from '../store';
import { TransactionDetail } from './TransactionDetail';

const OpenTx = createContext<(id: string) => void>(() => {});

/** Lets any transaction row, on any page, open the edit panel. */
export function TxDrawerProvider({ children }: { children: ReactNode }) {
  const { data } = useVault();
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    const close = () => setId(null);
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('hashchange', close);
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('hashchange', close); window.removeEventListener('keydown', esc); };
  }, []);
  const tx = id ? data.transactions.find((t) => t.id === id) : undefined;
  return (
    <OpenTx.Provider value={setId}>
      {children}
      {tx && (
        <div className="drawer-wrap" onMouseDown={(e) => { if (e.target === e.currentTarget) setId(null); }}>
          <TransactionDetail key={tx.id} tx={tx} onClose={() => setId(null)} />
        </div>
      )}
    </OpenTx.Provider>
  );
}

export function useOpenTx() {
  return useContext(OpenTx);
}
