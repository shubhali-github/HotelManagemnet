import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { logout } from '../services/api.js';
import { useOrderAlerts } from './useOrderAlerts.js';
import { useTableViewSync } from './useTableViewSync.js';
import { WaiterBadge, useActingWaiter } from './WaiterPicker.jsx';
import { LangSwitch, useOnline } from './ui.jsx';
import { useT } from '../i18n.js';
import { canSee, visibleScreens } from '../screens.js';
import { selectBranch } from '../services/sync.js';
import StockAlert from './StockAlert.jsx';

/** Branch name; the owner (and super admin) can switch branch here. */
function BranchSwitch() {
  const profile = useSelector((s) => s.auth.profile);
  const branches = useSelector((s) => s.data.branches);
  const branchId = useSelector((s) => s.data.branchId);
  const t = useT();
  const active = branches.filter((b) => b.active !== false).sort((a, b) => (a.sort || 0) - (b.sort || 0) || a.name.localeCompare(b.name));
  const current = branches.find((b) => b.id === branchId);
  const owner = profile.role === 'admin' || profile.role === 'super';
  if (!owner || active.length < 2) return current ? <div className="branch-name">🏢 {current.name}</div> : null;
  return (
    <label className="branch-switch" title={t('Branch')}>
      🏢
      <select value={branchId} onChange={(e) => selectBranch(e.target.value)}>
        {active.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
      </select>
    </label>
  );
}



export default function Layout() {
  const profile = useSelector((s) => s.auth.profile);
  const hotel = useSelector((s) => s.data.hotel);
  const [drawer, setDrawer] = useState(false);
  const location = useLocation();
  const t = useT();
  const online = useOnline();
  const acting = useActingWaiter();
  useOrderAlerts(profile, acting?.id);
  useTableViewSync(profile);

  const guestPending = useSelector((s) => s.data.guestOrders.length);
  const items = visibleScreens(hotel, profile).map((s) => ({ to: s.path, icon: s.icon, label: s.label, end: s.end }));
  if (profile.role === 'super') items.push({ to: '/super', icon: '👑', label: 'Super admin' });
  const seesQr = canSee(hotel, profile.role, 'qrOrders');
  const logo = hotel.logo || '/icons/icon-192.png';
  const bottom = items.slice(0, 4);
  const hasMore = items.length > 4;

  const links = (
    <nav className="side-nav">
      {items.map((n) => (
        <NavLink key={n.to} to={n.to} end={!!n.end} onClick={() => setDrawer(false)}>
          <span className="nav-icon">{n.icon}</span>
          {t(n.label)}
          {n.to === '/waiter/qr' && guestPending > 0 && <span className="dot-count">{guestPending}</span>}
        </NavLink>
      ))}
    </nav>
  );

  const profileBox = (
    <div className="side-profile">
      <div className="avatar">{(profile.name || '?').slice(0, 1).toUpperCase()}</div>
      <div className="side-profile-text">
        <strong>{profile.name}</strong>
        <span>{profile.shared ? t('Shared waiter login') : profile.designation || profile.role}</span>
      </div>
      <button className="icon-btn" title="Log out" onClick={() => confirm(t('Log out?')) && logout()}>🚪</button>
    </div>
  );

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <img src={logo} alt="" />
          <div>
            <strong>{hotel.name || 'Hotel Manager'}</strong>
            <span>{profile.role === 'super' ? 'Super admin view' : profile.role === 'admin' ? t('Admin panel') : profile.role === 'manager' ? t('Branch manager') : profile.role === 'cook' ? t('Kitchen') : t('Service')}</span>
          </div>
        </div>
        <BranchSwitch />
        {links}
        <div className="side-lang"><LangSwitch dark /></div>
        {profileBox}
      </aside>

      <header className="topbar">
        <img src={logo} alt="" />
        <strong className="topbar-title">{hotel.name || 'Hotel Manager'}{hotel.branchName && <small>{hotel.branchName}</small>}</strong>
        <LangSwitch dark />
        <button className="icon-btn" onClick={() => setDrawer(true)} aria-label="Menu">☰</button>
      </header>

      {drawer && (
        <div className="drawer-backdrop" onClick={() => setDrawer(false)}>
          <div className="drawer" onClick={(e) => e.stopPropagation()}>
            <BranchSwitch />
            {links}
            {profileBox}
          </div>
        </div>
      )}

      <main className="main" key={location.pathname}>
        {profile.role === 'super' && (
          <div className="super-strip">
            👑 Super admin · full access to every branch · <Link to="/super">Hotel settings →</Link>
          </div>
        )}
        {!online && <div className="offline-banner">📶 {t('No internet. New orders are saved on this phone and go to the kitchen when the internet is back. Billing needs internet.')}</div>}
        <StockAlert />
        {profile.shared && <WaiterBadge />}
        {guestPending > 0 && seesQr && location.pathname !== '/waiter/qr' && (
          <Link to="/waiter/qr" className="qr-banner">
            🔔 {t('{n} new QR order(s) / call(s) from guests — tap to see →', { n: guestPending })}
          </Link>
        )}
        <Outlet />
        {hotel.footerText && (
          <footer className="app-footer" style={{ background: hotel.footerColor || hotel.headerColor }}>
            {hotel.footerText}
          </footer>
        )}
      </main>

      <nav className="bottom-nav">
        {bottom.map((n) => (
          <NavLink key={n.to} to={n.to} end={!!n.end}>
            <span>{n.icon}</span>
            <small>{t(n.label)}</small>
          </NavLink>
        ))}
        {hasMore && (
          <button onClick={() => setDrawer(true)}>
            <span>☰</span>
            <small>{t('More')}</small>
          </button>
        )}
      </nav>
    </div>
  );
}
