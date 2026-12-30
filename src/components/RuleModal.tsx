import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Transaction } from '../types';
import { RuleEditor } from '../pages/Rules';
import { ruleFromTx } from '../logic/ruleFromTx';

/** The rule editor in a pop-up, so you can make a rule without leaving the page you're on. */
export function RuleModal({ tx, onClose }: { tx: Transaction; onClose: () => void }) {
  const [rule] = useState(() => ruleFromTx(tx));
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return createPortal(
    <>
      <div className="modal-wrap" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
        <div className="modal" role="dialog" aria-modal="true" aria-label="New rule">
          <RuleEditor rule={rule} onClose={onClose} onApplied={setToast} />
        </div>
      </div>
      {toast && <div className="toast" onAnimationEnd={() => setToast(null)}>{toast}</div>}
    </>,
    document.body,
  );
}
