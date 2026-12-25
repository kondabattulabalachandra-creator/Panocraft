import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Eye, EyeOff, Globe2, LockKeyhole, Server, ShieldCheck, Sparkles } from 'lucide-react';
import { api, ApiError, errorMessage, getApiBase, setApiBase, type AccountStats, type User } from '../lib/api';
import { PanocraftMark } from './brand';
import { Modal, Notice, Spinner } from './ui';

interface AuthContextValue {
  user: User | null;
  stats: AccountStats | null;
  loading: boolean;
  /** null while checking, false when the API cannot be reached. */
  reachable: boolean | null;
  refresh: () => Promise<void>;
  logout: () => Promise<void>;
  openAuth: (mode?: 'login' | 'register') => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside <AuthProvider>.');
  return value;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [stats, setStats] = useState<AccountStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [reachable, setReachable] = useState<boolean | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogMode, setDialogMode] = useState<'login' | 'register'>('login');

  const refresh = useCallback(async () => {
    try {
      const result = await api.auth.me();
      setUser(result.user);
      setStats(result.stats);
      setReachable(true);
    } catch (error) {
      if (error instanceof ApiError && (error.status === 0 || error.status === 404 || error.code === 'invalid_response' || error.code === 'http_error')) {
        setReachable(false);
        setUser(null);
        setStats(null);
      } else {
        setReachable(true);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const openAuth = useCallback((mode: 'login' | 'register' = 'login') => {
    setDialogMode(mode);
    setDialogOpen(true);
  }, []);

  const logout = useCallback(async () => {
    try { await api.auth.logout(); } catch { /* clear local state regardless */ }
    setUser(null);
    setStats(null);
  }, []);

  const value = useMemo<AuthContextValue>(() => ({ user, stats, loading, reachable, refresh, logout, openAuth }), [user, stats, loading, reachable, refresh, logout, openAuth]);

  return (
    <AuthContext.Provider value={value}>
      {children}
      <AuthDialog
        open={dialogOpen}
        initialMode={dialogMode}
        onClose={() => setDialogOpen(false)}
        onAuthenticated={(nextUser, nextStats) => {
          setUser(nextUser);
          setStats(nextStats);
          setReachable(true);
          setDialogOpen(false);
        }}
        onApiStatus={(ok) => setReachable(ok)}
      />
    </AuthContext.Provider>
  );
}

function AuthDialog({
  open,
  initialMode,
  onClose,
  onAuthenticated,
  onApiStatus,
}: {
  open: boolean;
  initialMode: 'login' | 'register';
  onClose: () => void;
  onAuthenticated: (user: User, stats: AccountStats) => void;
  onApiStatus: (ok: boolean) => void;
}) {
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [serverUrl, setServerUrl] = useState('');
  const [serverNote, setServerNote] = useState('');
  const [checkingServer, setCheckingServer] = useState(false);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setError('');
    setServerNote('');
    setPassword('');
    setServerUrl(getApiBase());
  }, [open, initialMode]);

  const saveServer = async () => {
    setCheckingServer(true);
    setServerNote('');
    try {
      setApiBase(serverUrl);
      const me = await api.auth.me();
      onApiStatus(true);
      setServerNote(`Connected to ${getApiBase() || 'this site'} (${me.user ? `signed in as ${me.user.email}` : 'server online, not signed in'}).`);
    } catch (err) {
      onApiStatus(false);
      setServerNote(err instanceof ApiError && err.code === 'network_error' ? 'Could not connect to that server address.' : `That address did not answer like a Panocraft API server. ${errorMessage(err)}`);
    } finally {
      setCheckingServer(false);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    if (mode === 'register' && !name.trim()) {
      setError('Tell us what to call you.');
      return;
    }
    setBusy(true);
    try {
      const result = mode === 'login'
        ? await api.auth.login(email.trim(), password)
        : await api.auth.register(email.trim(), name.trim(), password);
      onAuthenticated(result.user, result.stats);
      setPassword('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} size="lg" bare>
      <div className="pc-auth">
        <aside className="pc-auth-aside">
          <div className="pc-auth-aside-top">
            <span className="pc-auth-mark"><PanocraftMark size={44} /></span>
            <span className="pc-auth-brand">Panocraft <em>Cloud</em></span>
          </div>
          <div>
            <h3>Your 360° tours, hosted and shared.</h3>
            <ul>
              <li><Globe2 size={16} /> Hosted viewer pages and embeds</li>
              <li><LockKeyhole size={16} /> Password-protected tours</li>
              <li><Sparkles size={16} /> Explore gallery and view stats</li>
            </ul>
          </div>
          <p className="pc-auth-aside-foot"><ShieldCheck size={14} /> Local files stay in your browser until you publish.</p>
        </aside>
        <div className="pc-auth-main">
          <div className="pc-auth-tabs" role="tablist" aria-label="Account">
            <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'active' : ''} onClick={() => { setMode('login'); setError(''); }}>Sign in</button>
            <button type="button" role="tab" aria-selected={mode === 'register'} className={mode === 'register' ? 'active' : ''} onClick={() => { setMode('register'); setError(''); }}>Create account</button>
          </div>
          <h2>{mode === 'login' ? 'Welcome back' : 'Create your Panocraft account'}</h2>
          <p className="pc-auth-lede">
            {mode === 'login' ? 'Sign in to publish, manage hosted tours and sync your workspace across devices.' : 'One account for hosted tours, embeds, Explore and Publisher sync.'}
          </p>
          <form onSubmit={(event) => void submit(event)} className="pc-auth-form" noValidate>
            {mode === 'register' && (
              <label className="pc-field">
                <span>Name</span>
                <input className="pc-input" name="name" autoComplete="name" placeholder="Your name" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} />
              </label>
            )}
            <label className="pc-field">
              <span>Email</span>
              <input className="pc-input" name="email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} maxLength={254} />
            </label>
            <label className="pc-field">
              <span>Password</span>
              <span className="pc-password-wrap">
                <input
                  className="pc-input"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  placeholder={mode === 'register' ? 'At least 8 characters, with a letter and a number' : 'Your password'}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  maxLength={200}
                />
                <button type="button" className="pc-password-toggle" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? 'Hide password' : 'Show password'}>
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </span>
            </label>
            {error && <Notice kind="error">{error}</Notice>}
            <button type="submit" className="pc-btn pc-btn-primary pc-btn-lg pc-btn-block" disabled={busy}>
              {busy && <Spinner size={16} />}
              {busy ? (mode === 'login' ? 'Signing in…' : 'Creating account…') : (mode === 'login' ? 'Sign in' : 'Create account')}
            </button>
          </form>
          <div className="pc-auth-switch">
            {mode === 'login' ? 'New to Panocraft?' : 'Already have an account?'}{' '}
            <button type="button" className="pc-link-btn" onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(''); }}>
              {mode === 'login' ? 'Create an account' : 'Sign in instead'}
            </button>
          </div>
          <details className="pc-auth-server">
            <summary><Server size={14} /> Cloud server address</summary>
            <p>By default the app talks to this site. In development Vite forwards <code>/api</code> to the local Panocraft server; a separately hosted server can be entered here.</p>
            <div className="pc-auth-server-row">
              <input className="pc-input" value={serverUrl} onChange={(event) => setServerUrl(event.target.value)} placeholder="http://127.0.0.1:8787" aria-label="Panocraft API server address" />
              <button type="button" className="pc-btn pc-btn-ghost" onClick={() => void saveServer()} disabled={checkingServer}>
                {checkingServer ? <Spinner size={14} /> : null} Connect
              </button>
            </div>
            {serverNote && <p className="pc-auth-server-note">{serverNote}</p>}
          </details>
        </div>
      </div>
    </Modal>
  );
}
