import { useEffect, useMemo, useState } from 'react';
import { Archive } from './Archive';
import { createStore, type Store } from './store';

export function App({ store: given }: { store?: Store }) {
  const store = useMemo(() => given ?? createStore(), [given]);
  const [user, setUser] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    store.currentUser().then(setUser, () => setUser(null));
  }, [store]);

  if (user === undefined) return <div className="splash" aria-busy="true" />;
  if (!user) return <Login store={store} onIn={setUser} />;
  return (
    <Archive
      store={store}
      user={user}
      onSignOut={async () => {
        await store.signOut();
        setUser(null);
      }}
    />
  );
}

function Login({ store, onIn }: { store: Store; onIn: (email: string) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  return (
    <main className="login">
      <div className="login__card">
        <img className="login__logo" src="./logo.webp" alt="Arte Colore" width={240} height={161} />
        <p className="kicker">Area riservata</p>
        <h1 className="login__title">
          L'archivio <em>del negozio.</em>
        </h1>
        <p className="muted">Preventivi, documenti e foto, da PC e da telefono.</p>
        <form
          className="stack"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError('');
            try {
              onIn(await store.signIn(email, password));
            } catch (err) {
              setError((err as Error).message);
              setBusy(false);
            }
          }}
        >
          <label className="field">
            <span>Email</span>
            <input type="email" autoComplete="username" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </label>
          <label className="field">
            <span>Password</span>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required={store.mode === 'cloud'}
            />
          </label>
          {error ? <p className="form-error" role="alert">{error}</p> : null}
          <button className="btn btn--primary btn--block" disabled={busy}>
            {busy ? 'Accesso…' : 'Entra'}
          </button>
        </form>
        {store.mode === 'demo' ? (
          <p className="demo-note">
            <strong>Versione di prova.</strong> Scrivi una email qualsiasi: i file restano solo su questo dispositivo.
          </p>
        ) : null}
      </div>
      <span className="login__strip" aria-hidden="true" />
    </main>
  );
}
