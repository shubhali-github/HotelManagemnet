// Keeps Redux in sync with Firebase: login state, hotel branding/features and live collections.
import { onAuthStateChanged } from 'firebase/auth';
import { collection, doc, getDoc, onSnapshot, query, where, Timestamp } from 'firebase/firestore';
import { auth, db } from '../firebase.js';
import { HOTEL_ID, hotelPath, rememberBranch, savedBranch, tenant } from '../tenant.js';
import { store } from '../store/index.js';
import { resetBranchData, resetData, setAuth, setBranchId, setCollection, setHotel } from '../store/slices.js';
import { can } from '../billing.js';
import { canSee } from '../screens.js';

/** Firestore Timestamps -> milliseconds, so Redux only holds plain data. */
function plain(value) {
  if (value instanceof Timestamp) return value.toMillis();
  if (Array.isArray(value)) return value.map(plain);
  if (value && typeof value === 'object') {
    const out = {};
    for (const k of Object.keys(value)) out[k] = plain(value[k]);
    return out;
  }
  return value;
}
export const toItems = (snap) =>
  snap.docs.map((d) => ({ id: d.id, ...plain(d.data({ serverTimestamps: 'estimate' })) }));
export const toItem = (snap) => (snap.exists() ? { id: snap.id, ...plain(snap.data({ serverTimestamps: 'estimate' })) } : null);

/** Business day starts at 4 AM, so late-night orders stay on the same day. */
export function businessDayStart(date = new Date()) {
  const d = new Date(date);
  if (d.getHours() < 4) d.setDate(d.getDate() - 1);
  d.setHours(4, 0, 0, 0);
  return d;
}

const hcol = (name) => collection(db, ...hotelPath(name));

/* Two groups of live listeners: hotel-wide (branches, staff, leaves) and the current branch (menu, tables, orders…). */
let hotelUnsubs = [];
let branchUnsubs = [];
function stopHotelData() {
  hotelUnsubs.forEach((u) => u());
  hotelUnsubs = [];
}
function stopBranchData() {
  branchUnsubs.forEach((u) => u());
  branchUnsubs = [];
}
function stopData() {
  stopHotelData();
  stopBranchData();
}
function listen(group, name, ref, after) {
  group.push(
    onSnapshot(
      ref,
      (snap) => {
        const items = toItems(snap);
        store.dispatch(setCollection({ name, items }));
        after?.(items);
      },
      (err) => console.error(`[${name}]`, err)
    )
  );
}

const isOwner = (p) => p?.role === 'super' || p?.role === 'admin';
const isBranchAdmin = (p) => isOwner(p) || p?.role === 'manager';

/** Which branch this person works in. Staff: their own. Owner / super: last picked, else the first branch. */
function pickBranch(profile, branches) {
  const active = branches.filter((b) => b.active !== false);
  if (!isOwner(profile)) return profile.branchId || '';
  const saved = savedBranch();
  if (active.some((b) => b.id === saved)) return saved;
  return active[0]?.id || branches[0]?.id || '';
}

let currentProfile = null;

function startHotelData(profile) {
  stopData();
  currentProfile = profile;
  listen(hotelUnsubs, 'branches', hcol('branches'), (branches) => {
    const want = pickBranch(currentProfile, branches);
    if (want !== tenant.branchId || branchUnsubs.length === 0) selectBranch(want);
  });
  if (profile.role !== 'super') listen(hotelUnsubs, 'myLeaves', query(hcol('leaves'), where('staffId', '==', profile.uid)));
  // Admins manage staff; a shared waiter login needs the staff list to pick "who is ordering".
  if (isBranchAdmin(profile) || profile.shared) listen(hotelUnsubs, 'staff', hcol('staff'));
  // owner: every leave; branch manager: leaves of their branch only
  if (isOwner(profile)) listen(hotelUnsubs, 'leaves', hcol('leaves'));
  else if (profile.role === 'manager') listen(hotelUnsubs, 'leaves', query(hcol('leaves'), where('branchId', '==', profile.branchId || '')));
}

/** Switch the branch the app is working on (owner's branch switcher, or automatic for staff). */
export function selectBranch(branchId) {
  const profile = currentProfile;
  if (!profile) return;
  if (!isOwner(profile) && branchId !== profile.branchId) return;
  stopBranchData();
  store.dispatch(resetBranchData());
  rememberBranch(isOwner(profile) ? branchId : profile.branchId);
  store.dispatch(setBranchId(tenant.branchId));
  if (!tenant.branchId) return;
  const g = branchUnsubs;
  const f = store.getState().data.hotel.features;
  listen(g, 'dishes', hcol('dishes'));
  listen(g, 'ingredients', hcol('ingredients'));
  listen(g, 'tables', hcol('tables'));
  listen(g, 'rooms', hcol('rooms'));
  listen(g, 'orders', query(hcol('orders'), where('createdAt', '>=', Timestamp.fromDate(businessDayStart()))));
  // today's bills: bill numbers, "printed / changed after print", settled list
  if (f.billing && can(store.getState().data.hotel, profile, 'bill'))
    listen(g, 'bills', query(hcol('bills'), where('createdAt', '>=', Timestamp.fromDate(businessDayStart()))));
  if (f.inventory && canSee(store.getState().data.hotel, profile.role, 'inventory')) listen(g, 'inventory', hcol('inventory'));
  if (f.qrOrdering && profile.role !== 'cook') listen(g, 'guestOrders', query(hcol('guestOrders'), where('status', '==', 'pending')));
}

/** Public hotel document: name, logo, colours, features. Needed before login. */
let hotelUnsub = null;
export function startHotelSync() {
  return new Promise((resolve) => {
    let first = true;
    hotelUnsub?.();
    hotelUnsub = onSnapshot(
      doc(db, 'hotels', HOTEL_ID),
      (snap) => {
        const sigOf = (h) => JSON.stringify([h.features, h.perms?.billRoles, h.branchMode, h.billSeries, h.screens]);
        const before = sigOf(store.getState().data.hotelRaw);
        store.dispatch(setHotel(snap.exists() ? { id: snap.id, exists: true, ...plain(snap.data()) } : { exists: false }));
        const { auth: a, data } = store.getState();
        // Super admin switched a feature on/off: restart listeners so the change applies right away.
        if (!first && a.status === 'ready' && sigOf(data.hotelRaw) !== before && currentProfile) startHotelData(currentProfile);
        if (first) {
          first = false;
          resolve(snap.exists());
        }
      },
      () => first && resolve(false)
    );
  });
}

let profileUnsub = null;
let startedFor = '';

async function isSuperAdmin(uid) {
  try {
    return (await getDoc(doc(db, 'superadmins', uid))).exists();
  } catch {
    return false;
  }
}
export async function setupDone() {
  try {
    return (await getDoc(doc(db, 'settings', 'setup'))).exists();
  } catch {
    return true;
  }
}

export function startAuthSync() {
  return onAuthStateChanged(auth, async (user) => {
    profileUnsub?.();
    profileUnsub = null;
    stopData();
    currentProfile = null;
    startedFor = '';
    store.dispatch(resetData());

    // Guests (QR ordering) use an anonymous login. For the staff app that means "not logged in".
    if (!user || user.isAnonymous) {
      store.dispatch(setAuth({ status: (await setupDone()) ? 'signedOut' : 'needsSetup', user: null, profile: null }));
      return;
    }
    const basicUser = { uid: user.uid, email: user.email };

    /* ---------- super admin (software owner) ---------- */
    if (await isSuperAdmin(user.uid)) {
      const snap = await getDoc(doc(db, 'superadmins', user.uid));
      const profile = { uid: user.uid, email: user.email, role: 'super', name: snap.data()?.name || 'Super Admin', designation: 'Super Admin' };
      store.dispatch(setAuth({ status: 'ready', user: basicUser, profile }));
      if (store.getState().data.hotelExists) startHotelData(profile);
      return;
    }

    /* ---------- hotel staff ---------- */
    if (!store.getState().data.hotelExists) {
      store.dispatch(setAuth({ status: 'noHotel', user: basicUser, profile: null }));
      return;
    }
    profileUnsub = onSnapshot(
      doc(db, ...hotelPath('staff', user.uid)),
      (snap) => {
        const hotel = store.getState().data.hotelRaw;
        if (!snap.exists() || !snap.data().active) {
          stopData();
          store.dispatch(setAuth({ status: 'noAccess', user: basicUser, profile: null }));
          return;
        }
        if (hotel.active === false) {
          stopData();
          store.dispatch(setAuth({ status: 'paused', user: basicUser, profile: null }));
          return;
        }
        const profile = { uid: user.uid, email: user.email, ...plain(snap.data()) };
        store.dispatch(setAuth({ status: 'ready', user: basicUser, profile }));
        const key = `${profile.uid}|${profile.role}|${profile.shared ? 1 : 0}|${profile.branchId || ''}`;
        if (startedFor !== key || hotelUnsubs.length === 0) {
          startedFor = key;
          startHotelData(profile);
        } else currentProfile = profile;
      },
      () => store.dispatch(setAuth({ status: 'noAccess', user: basicUser, profile: null }))
    );
  });
}

/** Called by the super admin page right after creating the hotel. */
export function restartAfterHotelCreated() {
  const p = store.getState().auth.profile;
  if (p) startHotelData(p);
}
