import { createSlice, nanoid } from '@reduxjs/toolkit';
import { savedLang } from '../i18n.js';
import { defaultScreens } from '../screens.js';

/* ---------- auth: who is logged in ---------- */
const authSlice = createSlice({
  name: 'auth',
  initialState: { status: 'loading', user: null, profile: null, setupDone: true },
  // status: loading | signedOut | needsSetup | noAccess | ready
  //         noHotel (wrong link) | paused (hotel switched off by super admin)
  reducers: {
    setAuth(state, { payload }) {
      Object.assign(state, payload);
    },
  },
});

/* ---------- data: live copies of Firestore collections ---------- */
// What a hotel can use. The super admin switches these per hotel.
export const DEFAULT_FEATURES = {
  staffLogin: 'individual', // 'individual' = every waiter has a login, 'shared' = one waiter login for all
  leave: true, // leave management
  qrOrdering: false, // guests order by scanning the table QR
  billing: true, // bill & close table
  reports: true, // order history & sales
  availability: true, // switch dishes / ingredients on-off
  crm: true, // customer mobile on bill, customer book, WhatsApp e-bill
  inventory: true, // raw material stock: stock in, used, wasted, low stock
};
export const DEFAULT_HOTEL = {
  name: 'Hotel Manager',
  logo: '',
  address: '',
  phone: '',
  gstPercent: 5,
  gstin: '',
  upi: '',
  footer: '',
  fssai: '',
  billPrefix: '',
  printWidth: '80',
  headerColor: '#1c1917',
  brandColor: '#ea580c',
  bgColor: '#faf7f2',
  footerText: '',
  footerColor: '#1c1917',
  active: true,
  features: DEFAULT_FEATURES,
  screens: defaultScreens(),
  // branches (set by super admin)
  branchMode: 'owner', // 'owner' = only the owner admin manages every branch | 'managers' = each branch may have a Branch Manager
  billSeries: 'single', // 'single' = one bill number series for the hotel | 'branch' = own series per branch (with branch prefix)
  maxBranches: 1,
};
/** Bill details a branch can set for itself (override the hotel's). */
export const BRANCH_BILL_FIELDS = ['address', 'phone', 'gstin', 'fssai', 'billPrefix', 'upi'];
const COLLECTIONS = ['dishes', 'ingredients', 'tables', 'orders', 'staff', 'leaves', 'myLeaves', 'guestOrders', 'branches', 'rooms', 'bills', 'inventory'];
function mergeBranch(hotel, branch) {
  if (!branch) return { ...hotel, branchName: '' };
  const out = { ...hotel, branchName: branch.name, branchId: branch.id };
  for (const k of BRANCH_BILL_FIELDS) if (branch[k]) out[k] = branch[k];
  return out;
}
const dataSlice = createSlice({
  name: 'data',
  initialState: {
    ...Object.fromEntries(COLLECTIONS.map((c) => [c, []])),
    loaded: {},
    hotel: { ...DEFAULT_HOTEL }, // hotel + current branch's bill details merged (what screens & bills use)
    hotelRaw: { ...DEFAULT_HOTEL }, // the hotel document as saved
    hotelLoaded: false,
    hotelExists: false,
    branchId: '',
  },
  reducers: {
    setCollection(state, { payload: { name, items } }) {
      state[name] = items;
      state.loaded[name] = true;
      if (name === 'branches') state.hotel = mergeBranch(state.hotelRaw, items.find((b) => b.id === state.branchId));
    },
    setHotel(state, { payload }) {
      const raw = {
        ...DEFAULT_HOTEL,
        ...payload,
        features: { ...DEFAULT_FEATURES, ...(payload?.features || {}) },
        screens: { ...defaultScreens(), ...(payload?.screens || {}) },
      };
      state.hotelRaw = raw;
      state.hotelExists = !!payload?.exists;
      state.hotel = mergeBranch(raw, state.branches.find((b) => b.id === state.branchId));
      state.hotelLoaded = true;
    },
    setBranchId(state, { payload }) {
      state.branchId = payload || '';
      state.hotel = mergeBranch(state.hotelRaw, state.branches.find((b) => b.id === state.branchId));
    },
    resetData(state) {
      // keep the hotel branding (it is public and needed on the login page)
      return { ...dataSlice.getInitialState(), hotel: state.hotelRaw, hotelRaw: state.hotelRaw, hotelLoaded: state.hotelLoaded, hotelExists: state.hotelExists };
    },
    resetBranchData(state) {
      for (const c of ['dishes', 'ingredients', 'tables', 'orders', 'guestOrders', 'rooms', 'bills', 'inventory']) {
        state[c] = [];
        state.loaded[c] = false;
      }
    },
  },
});

/* ---------- cart: waiter's order before it is sent to kitchen ---------- */
const cartSlice = createSlice({
  name: 'cart',
  initialState: { tableId: null, items: [], note: '' },
  reducers: {
    startCart(state, { payload: tableId }) {
      if (state.tableId !== tableId) {
        state.tableId = tableId;
        state.items = [];
        state.note = '';
      }
    },
    addItem(state, { payload }) {
      // Same dish + same customization => just increase quantity
      const sig = `${payload.dishId}|${payload.spice || ''}|${(payload.tags || []).join(',')}|${payload.note || ''}`;
      const existing = state.items.find((i) => i.sig === sig);
      if (existing) existing.qty += payload.qty;
      else state.items.push({ ...payload, sig, key: nanoid(8) });
    },
    updateItem(state, { payload: { key, ...changes } }) {
      const it = state.items.find((i) => i.key === key);
      if (it) Object.assign(it, changes);
      state.items = state.items.filter((i) => i.qty > 0);
    },
    removeItem(state, { payload: key }) {
      state.items = state.items.filter((i) => i.key !== key);
    },
    setCartNote(state, { payload }) {
      state.note = payload;
    },
    clearCart(state) {
      state.items = [];
      state.note = '';
    },
  },
});

/* ---------- ui: toasts ---------- */
const uiSlice = createSlice({
  name: 'ui',
  initialState: { toasts: [], lang: savedLang() },
  reducers: {
    setLang(state, { payload }) {
      state.lang = payload;
    },
    pushToast: {
      reducer(state, { payload }) {
        state.toasts.push(payload);
        state.toasts = state.toasts.slice(-4);
      },
      prepare(t) {
        const toast = typeof t === 'string' ? { text: t } : t;
        return { payload: { id: nanoid(6), type: 'info', ...toast } };
      },
    },
    dismissToast(state, { payload: id }) {
      state.toasts = state.toasts.filter((t) => t.id !== id);
    },
  },
});

export const { setAuth } = authSlice.actions;
export const { setCollection, setHotel, setBranchId, resetData, resetBranchData } = dataSlice.actions;
export const { startCart, addItem, updateItem, removeItem, setCartNote, clearCart } = cartSlice.actions;
export const { pushToast, dismissToast, setLang } = uiSlice.actions;

export const reducers = {
  auth: authSlice.reducer,
  data: dataSlice.reducer,
  cart: cartSlice.reducer,
  ui: uiSlice.reducer,
};
