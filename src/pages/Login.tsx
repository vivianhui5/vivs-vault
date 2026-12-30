import { useState } from 'react';
import type { FormEvent } from 'react';
import { ScanFace } from 'lucide-react';
import { enroll, login } from '../api';
import type { AuthState } from '../api';

export function Login({ auth, onDone }: { auth: AuthState; onDone: () => void }) {
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [addDevice, setAddDevice] = useState(false);
  const enrolling = auth.needsPasskey || addDevice;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (enrolling) await enroll(password, code);
      else await login(password);
      setPassword('');
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const body = () => {
    if (!auth.setupComplete) return (
      <p className="muted small">
        No login has been set up yet. On your computer, run <code>npm run owner:setup</code> against this server’s database, then come back.
      </p>
    );
    // Only for the very first passkey: adding another device checks its code when you submit,
    // since the code is made on your other device after this page has loaded.
    if (auth.needsPasskey && !auth.enrollOpen) return (
      <p className="muted small">
        Your setup code has expired or was already used. Run <code>npm run owner:setup</code> again for a fresh one.
      </p>
    );
    return (
      <>
        {auth.needsPasskey && <p className="muted small">One last step: create a passkey on this device so it unlocks with Face ID or Touch ID.</p>}
        {addDevice && <p className="muted small">On a device where you’re signed in, open <b>Accounts → Sign-in → Add another device</b> for a one-time code.</p>}
        <label className="field">
          <span>Password</span>
          <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} autoFocus required />
        </label>
        {enrolling && (
          <label className="field">
            <span>{addDevice ? 'One-time code' : 'Setup code from the terminal'}</span>
            <input className="num code-in" autoComplete="off" spellCheck={false} placeholder="XXXX-XXXX-XXXX" maxLength={24}
              value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ''))} required />
          </label>
        )}
        {error && <p className="login-error" role="alert">{error}</p>}
        <button className="btn primary wide" disabled={busy || !password || (enrolling && code.replace(/-/g, '').length !== 12)}>
          <ScanFace size={16} />
          {busy ? 'Waiting for Face ID…' : enrolling ? 'Set up Face ID' : 'Unlock with Face ID'}
        </button>
        <p className="muted tiny center">Touch ID or your device passcode works too.</p>
        {!auth.needsPasskey && (
          <p className="tiny center">
            <button type="button" className="linkish" onClick={() => { setAddDevice(!addDevice); setError(null); setCode(''); }}>
              {addDevice ? 'Back to unlock' : 'New device? Set up Face ID here'}
            </button>
          </p>
        )}
      </>
    );
  };

  return (
    <div className="login-wrap">
      <form className="login" onSubmit={submit}>
        <div className="login-logo"><span className="logo-mark" />Viv’s Vault</div>
        {body()}
      </form>
    </div>
  );
}
