import { useState } from 'react';
import { APP_NAME, backend } from '../services';
import { LOCAL_PROFILES } from '../services/localBackend';
import { useSession } from '../stores/sessionStore';
import { Button, Field, inputCls, toast } from '../components/ui';

export function SignInPage() {
  const setProfile = useSession((s) => s.setProfile);
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const local = backend.mode === 'local';

  const submit = async (e?: React.FormEvent, asEmail?: string) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === 'up' && !asEmail) {
        const r = await backend.signUp(email, password, name);
        if (r.needsConfirmation) {
          toast('Check your email to confirm the account, then sign in.', 'success');
          setMode('in');
          return;
        }
      }
      setProfile(await backend.signIn(asEmail ?? email, password));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-full items-center justify-center bg-gradient-to-br from-stone-100 via-stone-50 to-amber-50 p-4">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl ring-1 ring-stone-200">
        <div className="mb-5 flex items-center gap-3">
          <img src="/favicon.svg" alt="" className="h-10 w-10" />
          <div>
            <h1 className="text-lg font-semibold">{APP_NAME}</h1>
            <p className="text-xs text-stone-500">3D interior design preview</p>
          </div>
        </div>

        {local && (
          <div className="mb-4 rounded-lg bg-amber-50 p-3 text-xs text-amber-900 ring-1 ring-amber-200">
            <b>Local demo mode.</b> No cloud backend is configured, so designs are stored only in this browser and there are no real
            accounts. Pick a demo profile:
            <div className="mt-2 grid gap-1.5">
              {LOCAL_PROFILES.map((p) => (
                <Button key={p.id} disabled={busy} onClick={() => void submit(undefined, p.email)} className="justify-between">
                  <span>{p.fullName}</span>
                  <span className="text-[11px] text-stone-500">{p.role === 'client' ? 'client' : 'designer / admin'}</span>
                </Button>
              ))}
            </div>
          </div>
        )}

        {!local && (
          <form onSubmit={submit} className="space-y-3">
            {mode === 'up' && (
              <Field label="Full name"><input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" /></Field>
            )}
            <Field label="Email"><input className={inputCls} type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" /></Field>
            <Field label="Password">
              <input className={inputCls} type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8}
                autoComplete={mode === 'in' ? 'current-password' : 'new-password'} />
            </Field>
            {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
            <Button variant="primary" type="submit" disabled={busy} className="w-full">{busy ? 'Please wait…' : mode === 'in' ? 'Sign in' : 'Create account'}</Button>
            <p className="text-center text-xs text-stone-500">
              {mode === 'in' ? 'New client?' : 'Already have an account?'}{' '}
              <button type="button" className="font-medium text-amber-700 underline" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>
                {mode === 'in' ? 'Create an account' : 'Sign in'}
              </button>
            </p>
          </form>
        )}
        {local && error && <p className="text-sm text-red-700" role="alert">{error}</p>}
      </div>
    </div>
  );
}
