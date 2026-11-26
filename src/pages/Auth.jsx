import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../firebase.js';
import { login, logout, setupSuperAdmin } from '../services/api.js';
import { friendlyError } from '../services/utils.js';
import { LangSwitch } from '../components/ui.jsx';
import { useT } from '../i18n.js';

function AuthShell({ title, sub, children, superMode }) {
  const t = useT();
  const hotel = useSelector((s) => s.data.hotel);
  const branded = !superMode && hotel.id;
  return (
    <div className="auth-page">
      <div className="auth-hero">
        <div className="auth-hero-inner">
          <img src={branded && hotel.logo ? hotel.logo : '/icons/icon-512.png'} alt="" className={branded && hotel.logo ? 'hotel-logo' : ''} />
          <h1>{branded ? hotel.name : superMode ? 'Hotel Manager' : 'Hotel Manager'}</h1>
          {branded ? (
            <p>{hotel.address || t('Staff login')}</p>
          ) : superMode ? (
            <p>Hotel &amp; restaurant manager — orders, kitchen, billing and branches.</p>
          ) : (
            <p>Orders, kitchen, menu, tables and staff — on every phone in your restaurant.</p>
          )}
          <ul>
            <li>🪑 Waiters take orders at the table</li>
            <li>👨‍🍳 Kitchen sees them instantly</li>
            <li>📊 Know your best-selling dishes</li>
          </ul>
        </div>
      </div>
      <div className="auth-card-wrap">
        <div className="auth-card">
          {!superMode && <div className="auth-lang"><LangSwitch /></div>}
          <h2>{superMode ? title : t(title)}</h2>
          {sub && <p className="muted">{superMode ? sub : t(sub)}</p>}
          {children}
          {!superMode && hotel.footerText && <p className="muted small auth-foot">{hotel.footerText}</p>}
        </div>
      </div>
    </div>
  );
}

export function Login({ superMode = false }) {
  const t = useT();
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [needsSetup, setNeedsSetup] = useState(false);

  useEffect(() => {
    if (!superMode) return;
    getDoc(doc(db, 'settings', 'setup'))
      .then((s) => setNeedsSetup(!s.exists()))
      .catch(() => {});
  }, [superMode]);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await login(loginId, password);
    } catch (err) {
      setError(t(friendlyError(err)));
      setBusy(false);
    }
  }

  return (
    <AuthShell
      superMode={superMode}
      title={superMode ? 'Super admin login' : 'Welcome back'}
      sub={superMode ? 'Log in with your email.' : 'Log in with the Login ID your manager gave you.'}
    >
      <form onSubmit={submit} className="form">
        <label>
          {superMode ? 'Email' : t('Login ID')}
          {!superMode && <span className="muted small"> ({t('super admin: email')})</span>}
          <input
            value={loginId}
            onChange={(e) => setLoginId(e.target.value)}
            placeholder={superMode ? 'you@example.com' : 'e.g. ravi'}
            type="text"
            autoCapitalize="none"
            required
          />
        </label>
        <label>
          {t('Password')}
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        {error && <div className="alert alert-error">{error}</div>}
        <button className="btn btn-primary btn-block btn-lg" disabled={busy}>
          {busy ? t('Logging in…') : t('Log in')}
        </button>
      </form>
      {needsSetup && (
        <div className="alert alert-info" style={{ marginTop: 16 }}>
          First time here? <Link to="/setup">Create the super admin account →</Link>
        </div>
      )}
    </AuthShell>
  );
}

/** First run on the main URL: the software owner's account. */
export function SetupSuper() {
  const signedIn = useSelector((s) => !!s.auth.user);
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await setupSuperAdmin(f);
      window.location.reload();
    } catch (err) {
      setError(friendlyError(err));
      setBusy(false);
    }
  }

  return (
    <AuthShell superMode title="Create super admin" sub="One-time setup. This account sets up the hotel: name, logo, features, branches and the owner login.">
      <form onSubmit={submit} className="form">
        <label>
          Your name
          <input value={f.name} onChange={set('name')} required />
        </label>
        {!signedIn && (
          <>
            <label>
              Email
              <input type="email" value={f.email} onChange={set('email')} autoCapitalize="none" required />
            </label>
            <label>
              Password (min 6 characters)
              <input type="password" value={f.password} onChange={set('password')} minLength={6} required />
            </label>
          </>
        )}
        {error && <div className="alert alert-error">{error}</div>}
        <button className="btn btn-primary btn-block btn-lg" disabled={busy}>
          {busy ? 'Creating…' : 'Create super admin'}
        </button>
        {!signedIn && (
          <Link to="/" className="muted center">
            Back to login
          </Link>
        )}
      </form>
    </AuthShell>
  );
}

export function NoAccess({ superMode }) {
  return (
    <AuthShell
      superMode={superMode}
      title="No access"
      sub={superMode ? 'This account is not a super admin.' : 'Your account is not active for this hotel. Ask your manager to add or re-activate you.'}
    >
      <button className="btn btn-block" onClick={logout}>
        Log out
      </button>
    </AuthShell>
  );
}

export function NoHotel() {
  return (
    <AuthShell superMode title="Hotel not set up yet" sub="The super admin must log in first and create the hotel.">
      <button className="btn btn-block" onClick={logout}>Log out</button>
    </AuthShell>
  );
}

export function Paused() {
  return (
    <AuthShell title="Service paused" sub="This hotel's account is currently inactive. Please contact your service provider to continue.">
      <button className="btn btn-block" onClick={logout}>
        Log out
      </button>
    </AuthShell>
  );
}

export function NotConfigured() {
  return (
    <AuthShell superMode title="Connect Firebase" sub="One-time setup">
      <ol className="steps">
        <li>Create a project at console.firebase.google.com</li>
        <li>Build → Authentication → enable <b>Email/Password</b> and <b>Anonymous</b></li>
        <li>Build → Firestore Database → Create database</li>
        <li>Project settings → Your apps → add a Web app and copy the config</li>
        <li>
          Paste it in <code>src/firebase-config.js</code> and the project id in <code>.firebaserc</code>
        </li>
        <li>Run <code>deploy-rules.bat</code>, then restart <code>dev.bat</code></li>
      </ol>
    </AuthShell>
  );
}
