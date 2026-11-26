import { useEffect } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useSelector } from 'react-redux';
import Layout from './components/Layout.jsx';
import { Loader, Toasts } from './components/ui.jsx';
import { isConfigured } from './firebase.js';
import { canSee, homePath } from './screens.js';
import { useT } from './i18n.js';
import { Login, SetupSuper, NoAccess, NotConfigured, NoHotel, Paused } from './pages/Auth.jsx';
import SuperConsole from './pages/super/SuperConsole.jsx';
import Branches from './pages/admin/Branches.jsx';
import { logout } from './services/api.js';
import GuestOrder from './pages/guest/GuestOrder.jsx';
import Dashboard from './pages/admin/Dashboard.jsx';
import Staff from './pages/admin/Staff.jsx';
import Leaves from './pages/admin/Leaves.jsx';
import Menu from './pages/admin/Menu.jsx';
import Tables from './pages/admin/Tables.jsx';
import Orders from './pages/admin/Orders.jsx';
import Settings from './pages/admin/Settings.jsx';
import Activity from './pages/admin/Activity.jsx';
import Billing from './pages/biller/Billing.jsx';
import DayEnd from './pages/biller/DayEnd.jsx';
import Customers from './pages/admin/Customers.jsx';
import TableList from './pages/waiter/TableList.jsx';
import TakeOrder from './pages/waiter/TakeOrder.jsx';
import MyOrders from './pages/waiter/MyOrders.jsx';
import QrOrders from './pages/waiter/QrOrders.jsx';
import Kitchen from './pages/kitchen/Kitchen.jsx';
import Stock from './pages/kitchen/Stock.jsx';
import Inventory from './pages/admin/Inventory.jsx';
import MyLeaves from './pages/MyLeaves.jsx';


/** Opens the page only if the super admin gave this role access to that screen. */
function Screen({ k, children }) {
  const profile = useSelector((s) => s.auth.profile);
  const hotel = useSelector((s) => s.data.hotel);
  if (!canSee(hotel, profile.role, k)) return <Navigate to="/" replace />;
  return children;
}

function Home() {
  const profile = useSelector((s) => s.auth.profile);
  const hotel = useSelector((s) => s.data.hotel);
  const t = useT();
  const path = homePath(hotel, profile);
  if (path === '/no-access')
    return (
      <div className="empty">
        <div className="empty-icon">🔒</div>
        <h3>{t('No screens are enabled for your role.')}</h3>
        <div className="muted">{t('Please contact your manager.')}</div>
      </div>
    );
  return <Navigate to={path} replace />;
}

/** Applies the hotel's colours, name and logo to the whole app. */
function useBranding() {
  const hotel = useSelector((s) => s.data.hotel);
  useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty('--dark', hotel.headerColor || '#1c1917');
    root.setProperty('--brand', hotel.brandColor || '#ea580c');
    root.setProperty('--bg', hotel.bgColor || '#faf7f2');
    document.title = hotel.name || 'Hotel Manager';
    const meta = document.querySelector('meta[name=theme-color]');
    if (meta) meta.setAttribute('content', hotel.headerColor || '#1c1917');
    if (hotel.logo) {
      const icon = document.querySelector('link[rel=icon]');
      if (icon) icon.href = hotel.logo;
    }
  }, [hotel]);
}

/** Super admin before the hotel exists: only the setup page. */
function SuperOnly() {
  return (
    <div className="super-shell">
      <header className="super-top">
        <img src="/icons/icon-192.png" alt="" />
        <div className="grow"><strong>Hotel Manager</strong><span>Super admin</span></div>
        <button className="btn btn-sm btn-ghost-light" onClick={() => confirm('Log out?') && logout()}>Log out</button>
      </header>
      <main className="super-main"><SuperConsole /></main>
    </div>
  );
}

/** Owner with no branch yet → Branches page; staff without a branch → message. */
function NeedsBranch() {
  const profile = useSelector((s) => s.auth.profile);
  const t = useT();
  if (profile.role === 'admin' || profile.role === 'super') return <Branches first />;
  return (
    <div className="empty">
      <div className="empty-icon">🏢</div>
      <h3>{t('You are not linked to a branch yet.')}</h3>
      <div className="muted">{t('Please contact your manager.')}</div>
    </div>
  );
}

function StaffApp() {
  const { status, profile } = useSelector((s) => s.auth);
  const hotel = useSelector((s) => s.data.hotel);
  const exists = useSelector((s) => s.data.hotelExists);
  const branchId = useSelector((s) => s.data.branchId);
  const branchesLoaded = useSelector((s) => s.data.loaded.branches);

  if (status === 'loading') return <Loader text="Opening…" />;
  if (status === 'needsSetup')
    return (
      <Routes>
        <Route path="*" element={<SetupSuper />} />
      </Routes>
    );
  if (status === 'signedOut') return <Login />;
  if (status === 'noHotel') return <NoHotel />;
  if (status === 'noAccess') return <NoAccess />;
  if (status === 'paused' || (hotel.active === false && profile?.role !== 'super')) return <Paused />;
  if (profile.role === 'super' && !exists) return <SuperOnly />;
  if (!branchesLoaded) return <Loader text="Opening…" />;

  return (
    <Routes>
      <Route element={<Layout />}>
        {profile.role === 'super' && <Route path="/super" element={<SuperConsole />} />}
        <Route path="/admin/branches" element={<Screen k="branches"><Branches /></Screen>} />
        {!branchId ? (
          <Route path="*" element={<NeedsBranch />} />
        ) : (
          <>
            <Route path="/" element={<Home />} />
            <Route path="/admin" element={<Screen k="dashboard"><Dashboard /></Screen>} />
            <Route path="/admin/orders" element={<Screen k="orders"><Orders /></Screen>} />
            <Route path="/admin/menu" element={<Screen k="menu"><Menu /></Screen>} />
            <Route path="/admin/tables" element={<Screen k="tables"><Tables /></Screen>} />
            <Route path="/admin/staff" element={<Screen k="staff"><Staff /></Screen>} />
            <Route path="/admin/leaves" element={<Screen k="leaves"><Leaves /></Screen>} />
            <Route path="/admin/settings" element={<Screen k="settings"><Settings /></Screen>} />
            <Route path="/admin/activity" element={<Screen k="activity"><Activity /></Screen>} />
            <Route path="/billing" element={<Screen k="billing"><Billing /></Screen>} />
            <Route path="/day-end" element={<Screen k="dayEnd"><DayEnd /></Screen>} />
            <Route path="/admin/customers" element={<Screen k="customers"><Customers /></Screen>} />
            <Route path="/waiter" element={<Screen k="takeOrder"><TableList /></Screen>} />
            <Route path="/waiter/table/:tableId" element={<Screen k="takeOrder"><TakeOrder /></Screen>} />
            <Route path="/waiter/orders" element={<Screen k="myOrders"><MyOrders /></Screen>} />
            <Route path="/waiter/qr" element={<Screen k="qrOrders"><QrOrders /></Screen>} />
            <Route path="/kitchen" element={<Screen k="kitchen"><Kitchen /></Screen>} />
            <Route path="/stock" element={<Screen k="availability"><Stock /></Screen>} />
            <Route path="/inventory" element={<Screen k="inventory"><Inventory /></Screen>} />
            <Route path="/my-leaves" element={<Screen k="myLeave"><MyLeaves /></Screen>} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </>
        )}
      </Route>
    </Routes>
  );
}

export default function App() {
  useBranding();
  return (
    <>
      {!isConfigured ? (
        <NotConfigured />
      ) : (
        <Routes>
          {/* Guests scanning the table QR: no staff login needed */}
          <Route path="/t/:branchId/:tableId" element={<GuestOrder />} />
          <Route path="*" element={<StaffApp />} />
        </Routes>
      )}
      <Toasts />
    </>
  );
}
