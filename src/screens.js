// Every screen of the hotel app, and which roles may open it.
// The super admin decides per hotel which role sees which screen (hotel.screens).
//   allowed  = roles that CAN be given this screen
//   defaults = roles that get it when the super admin has not changed anything
export const ROLES = [
  { key: 'admin', label: 'Owner (admin)' },
  { key: 'manager', label: 'Branch manager' },
  { key: 'biller', label: 'Biller' },
  { key: 'waiter', label: 'Waiter' },
  { key: 'cook', label: 'Cook' },
];

export const SCREENS = [
  { key: 'dashboard', path: '/admin', end: true, icon: '📊', label: 'Dashboard', allowed: ['admin'], defaults: ['admin'] },
  { key: 'billing', path: '/billing', icon: '💰', label: 'Billing', feature: 'billing', allowed: ['admin', 'biller', 'waiter'], defaults: ['admin', 'biller'] },
  { key: 'takeOrder', path: '/waiter', end: true, icon: '🪑', label: 'Take Order', waiterLabel: 'Tables', allowed: ['admin', 'biller', 'waiter', 'cook'], defaults: ['admin', 'biller', 'waiter'] },
  { key: 'kitchen', path: '/kitchen', icon: '👨‍🍳', label: 'Kitchen', allowed: ['admin', 'biller', 'waiter', 'cook'], defaults: ['admin', 'cook'] },
  { key: 'qrOrders', path: '/waiter/qr', icon: '📱', label: 'QR Orders', feature: 'qrOrdering', allowed: ['admin', 'biller', 'waiter'], defaults: ['admin', 'waiter'] },
  { key: 'myOrders', path: '/waiter/orders', icon: '🧾', label: 'My Orders', allowed: ['admin', 'waiter'], defaults: ['waiter'] },
  { key: 'orders', path: '/admin/orders', icon: '🧾', label: 'Orders', feature: 'reports', allowed: ['admin'], defaults: ['admin'] },
  { key: 'dayEnd', path: '/day-end', icon: '📅', label: 'Day end', feature: 'billing', allowed: ['admin', 'biller'], defaults: ['admin', 'biller'] },
  { key: 'customers', path: '/admin/customers', icon: '⭐', label: 'Customers', feature: 'crm', allowed: ['admin', 'biller'], defaults: ['admin'] },
  { key: 'activity', path: '/admin/activity', icon: '🛡️', label: 'Activity & leakage', allowed: ['admin'], defaults: ['admin'] },
  { key: 'menu', path: '/admin/menu', icon: '🍛', label: 'Menu', allowed: ['admin'], defaults: ['admin'] },
  { key: 'availability', path: '/stock', icon: '✅', label: 'Availability', feature: 'availability', allowed: ['admin', 'biller', 'waiter', 'cook'], defaults: ['admin', 'biller', 'waiter', 'cook'] },
  { key: 'inventory', path: '/inventory', icon: '📦', label: 'Inventory', feature: 'inventory', allowed: ['admin', 'biller', 'cook'], defaults: ['admin'] },
  { key: 'tables', path: '/admin/tables', icon: '🍽️', label: 'Tables', allowed: ['admin'], defaults: ['admin'] },
  { key: 'staff', path: '/admin/staff', icon: '👥', label: 'Staff', allowed: ['admin'], defaults: ['admin'] },
  { key: 'leaves', path: '/admin/leaves', icon: '🗓️', label: 'Leaves', feature: 'leave', allowed: ['admin'], defaults: ['admin'] },
  { key: 'myLeave', path: '/my-leaves', icon: '🗓️', label: 'My Leave', feature: 'leave', allowed: ['biller', 'waiter', 'cook'], defaults: ['biller', 'waiter', 'cook'] },
  { key: 'settings', path: '/admin/settings', icon: '⚙️', label: 'Settings', allowed: ['admin'], defaults: ['admin'] },
  { key: 'branches', path: '/admin/branches', icon: '🏢', label: 'Branches', allowed: ['admin'], defaults: ['admin'], ownerOnly: true },
].map((s) =>
  // A Branch manager can get every owner screen for their own branch (except Branches).
  s.allowed.includes('admin') && !s.ownerOnly ? { ...s, allowed: [...s.allowed, 'manager'], defaults: s.defaults.includes('admin') ? [...s.defaults, 'manager'] : s.defaults } : s
);

export const SCREEN_BY_KEY = Object.fromEntries(SCREENS.map((s) => [s.key, s]));

// Screens that existed before "screensKnown" was saved. A screen added later that the super admin
// has never seen in the Screen-access tab uses its default, instead of looking "switched off".
const LEGACY_KEYS = ['dashboard', 'takeOrder', 'kitchen', 'qrOrders', 'myOrders', 'orders', 'menu', 'availability', 'tables', 'staff', 'leaves', 'myLeave', 'settings'];
export const ALL_SCREEN_KEYS = SCREENS.map((s) => s.key);

/** Default screen access: { admin: [...keys], waiter: [...], cook: [...] } */
export function defaultScreens() {
  const out = Object.fromEntries(ROLES.map((r) => [r.key, []]));
  for (const s of SCREENS) for (const r of s.defaults) out[r].push(s.key);
  return out;
}

/** Can this role open this screen in this hotel? Super admin can open everything. */
export function canSee(hotel, role, key) {
  const s = SCREEN_BY_KEY[key];
  if (!s) return false;
  if (s.feature && !hotel.features?.[s.feature]) return false;
  if (role === 'super') return true;
  if (!s.allowed.includes(role)) return false;
  const list = hotel.screens?.[role];
  const known = hotel.screensKnown || LEGACY_KEYS;
  if (!Array.isArray(list) || !known.includes(key)) return s.defaults.includes(role);
  return list.includes(key);
}

/** Screens shown in the menu for this person, in order. */
export function visibleScreens(hotel, profile) {
  const role = profile.role;
  return SCREENS.filter((s) => canSee(hotel, role, s.key))
    .filter((s) => !(s.key === 'myLeave' && profile.shared))
    .map((s) => ({ ...s, label: role === 'waiter' && s.waiterLabel ? s.waiterLabel : s.label }));
}

/** Where a person lands after login. */
export function homePath(hotel, profile) {
  return visibleScreens(hotel, profile)[0]?.path || '/no-access';
}

/** What each role really gets (saved choices + defaults for screens added later). Used by the super admin form. */
export function effectiveScreens(hotel) {
  const out = {};
  for (const r of ROLES) out[r.key] = SCREENS.filter((s) => s.allowed.includes(r.key) && canSee({ ...hotel, features: Object.fromEntries(SCREENS.map((x) => [x.feature, true])) }, r.key, s.key)).map((s) => s.key);
  return out;
}
