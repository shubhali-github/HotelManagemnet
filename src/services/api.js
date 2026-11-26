// All writes to Firebase live here, so pages stay simple.
// Hotel data: hotels/main/... (hotel-wide) and hotels/main/branches/<branchId>/... (per branch). See docs/DATA_MODEL.md
import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  increment,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { createUserWithEmailAndPassword, signInAnonymously, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { auth, db, createAuthAccount } from '../firebase.js';
import { HOTEL_ID, tenant, hotelPath, loginIdToEmail } from '../tenant.js';
import { toItems } from './sync.js';
import { store } from '../store/index.js';
import { billLabel, computeBill, fyOf } from '../billing.js';

const now = () => serverTimestamp();
const hcol = (name) => collection(db, ...hotelPath(name));
const hdoc = (name, id) => doc(db, ...hotelPath(name, id));

const newKey = () => Math.random().toString(36).slice(2, 10);
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

/* ---------------- audit log (create-only, nobody can edit or delete it) ---------------- */
function auditData(type, data = {}) {
  const p = store.getState().auth.profile || {};
  return clean({ type, ...data, by: auth.currentUser?.uid, byName: p.name || '', role: p.role || '', at: now() });
}
/** Writes one audit line. tx = optional transaction / batch to write it together with the change. */
export function logAudit(type, data, tx) {
  const ref = doc(hcol('audit'));
  if (tx) return tx.set(ref, auditData(type, data));
  return setDoc(ref, auditData(type, data)).catch((e) => console.warn('audit', e));
}

/* ---------------- auth ---------------- */
export const login = (loginId, password) => signInWithEmailAndPassword(auth, loginIdToEmail(loginId), password);
export const logout = () => signOut(auth);
export const guestLogin = () => (auth.currentUser ? Promise.resolve(auth.currentUser) : signInAnonymously(auth).then((c) => c.user));

/** First run on the main URL: create the SUPER ADMIN (the software owner). */
export async function setupSuperAdmin({ name, email, password }) {
  let user = auth.currentUser;
  if (!user || user.isAnonymous) user = (await createUserWithEmailAndPassword(auth, email.trim(), password)).user;
  const batch = writeBatch(db);
  batch.set(doc(db, 'superadmins', user.uid), { name, email: user.email, createdAt: now() });
  batch.set(doc(db, 'settings', 'setup'), { done: true, by: user.uid, at: now() });
  await batch.commit();
}

/* ---------------- super admin: the hotel ---------------- */
/** Fields only the super admin may change. */
export const SUPER_FIELDS = ['name', 'logo', 'headerColor', 'brandColor', 'bgColor', 'footerText', 'footerColor', 'features', 'screens', 'screensKnown', 'perms', 'active', 'validTill', 'branchMode', 'billSeries', 'maxBranches'];
/** Kept in hotelPrivate/main – only the super admin can read them (the hotel document itself is public). */
export const PRIVATE_FIELDS = ['plan', 'ownerName', 'ownerPhone', 'notes'];

/** Super admin creates THE hotel (once) + first branch + owner (admin) login. */
export async function createHotel({ admin, priv, firstBranch, ...hotel }) {
  await setDoc(doc(db, 'hotels', HOTEL_ID), { ...hotel, createdAt: now() });
  if (priv) await setDoc(doc(db, 'hotelPrivate', HOTEL_ID), { ...priv, updatedAt: now() });
  await setDoc(doc(db, 'hotels', HOTEL_ID, 'branches', 'b1'), { name: firstBranch?.name || 'Main branch', code: firstBranch?.code || '', active: true, sort: 1, createdAt: now() });
  if (admin?.loginId && admin?.password) await addHotelAdmin(admin);
  return HOTEL_ID;
}

export async function updateHotel(data, priv) {
  const batch = writeBatch(db);
  batch.update(doc(db, 'hotels', HOTEL_ID), { ...data, ...Object.fromEntries(PRIVATE_FIELDS.map((k) => [k, deleteField()])), updatedAt: now() });
  if (priv) batch.set(doc(db, 'hotelPrivate', HOTEL_ID), { ...priv, updatedAt: now() }, { merge: true });
  await batch.commit();
}
export const fetchHotelPrivate = async () => (await getDoc(doc(db, 'hotelPrivate', HOTEL_ID))).data() || {};

/** Owner (admin) login: manages every branch. */
export async function addHotelAdmin({ name, loginId, password, phone = '' }) {
  const uid = await createAuthAccount(loginIdToEmail(loginId), password);
  await setDoc(doc(db, 'hotels', HOTEL_ID, 'staff', uid), {
    name: name || 'Owner',
    loginId: loginId.trim().toLowerCase(),
    phone,
    role: 'admin',
    designation: 'Owner',
    branchId: '',
    hasLogin: true,
    active: true,
    joinedOn: new Date().toISOString().slice(0, 10),
    createdAt: now(),
  });
  return uid;
}

/* ---------------- hotel settings (owner) & branch details ---------------- */
export const saveHotel = (data) => updateDoc(doc(db, 'hotels', HOTEL_ID), { ...data, updatedAt: now() });

/* ---------------- branches ---------------- */
export async function saveBranch(id, data) {
  if (id) return updateDoc(hdoc('branches', id), { ...data, updatedAt: now() });
  const ref = doc(hcol('branches'));
  await setDoc(ref, { active: true, ...data, createdAt: now() });
  return ref.id;
}

/* ---------------- staff ---------------- */
/** hasLogin=false -> just a name in the staff list (e.g. waiter on a shared login, cleaner). */
export async function createStaff({ loginId, password, hasLogin = true, ...profile }) {
  if (!hasLogin) {
    const ref = await addDoc(hcol('staff'), { ...profile, hasLogin: false, active: true, createdAt: now() });
    return ref.id;
  }
  const uid = await createAuthAccount(loginIdToEmail(loginId), password);
  await setDoc(hdoc('staff', uid), {
    ...profile,
    loginId: loginId.trim().toLowerCase(),
    hasLogin: true,
    active: true,
    createdAt: now(),
  });
  return uid;
}
export const updateStaff = (id, data) => updateDoc(hdoc('staff', id), { ...data, updatedAt: now() });

/* ---------------- leaves ---------------- */
export const addLeave = (data) => addDoc(hcol('leaves'), { ...data, createdAt: now() });
export const updateLeave = (id, data) => updateDoc(hdoc('leaves', id), { ...data, updatedAt: now() });
export const deleteLeave = (id) => deleteDoc(hdoc('leaves', id));

/* ---------------- menu ---------------- */
export const saveDish = (id, data) =>
  id
    ? updateDoc(hdoc('dishes', id), { ...data, updatedAt: now() })
    : addDoc(hcol('dishes'), { orderCount: 0, available: true, ...data, createdAt: now() });
export const deleteDish = (id) => deleteDoc(hdoc('dishes', id));
export const setDishAvailable = (id, available) => updateDoc(hdoc('dishes', id), { available, updatedAt: now() });

export const saveIngredient = (id, data) =>
  id
    ? updateDoc(hdoc('ingredients', id), { ...data, updatedAt: now() })
    : addDoc(hcol('ingredients'), { available: true, ...data, createdAt: now() });
export const deleteIngredient = (id) => deleteDoc(hdoc('ingredients', id));
export const setIngredientAvailable = (id, available) => updateDoc(hdoc('ingredients', id), { available, offByStock: false, updatedAt: now() });

/* ---------------- inventory (raw material stock) ---------------- */
// inventory/{id}: name, localNames, category, unit, qty (current), minQty (low alert), cost (₹ per unit, last purchase),
//                 ingredientId (optional link: dishes switch off at 0), autoOff
// stockMoves/{id}: every change – in / use / waste / adjust / opening. Never edited or deleted.

/** Add or edit a stock item. A new item with opening stock also writes an "opening" entry. */
export async function saveStockItem(id, data, { opening = 0 } = {}) {
  const p = store.getState().auth.profile || {};
  if (id) return updateDoc(hdoc('inventory', id), { ...data, updatedAt: now() });
  const batch = writeBatch(db);
  const ref = doc(hcol('inventory'));
  const qty = Math.max(0, Number(opening) || 0);
  batch.set(ref, { ...data, qty, createdAt: now(), updatedAt: now() });
  if (qty > 0)
    batch.set(doc(hcol('stockMoves')), {
      itemId: ref.id, name: data.name, unit: data.unit, type: 'opening', qty, rate: Number(data.cost) || 0,
      amount: qty * (Number(data.cost) || 0), before: 0, after: qty, by: p.name || '', byUid: auth.currentUser?.uid || '', createdAt: now(),
    });
  await batch.commit();
  return ref.id;
}
export const deleteStockItem = (id) => deleteDoc(hdoc('inventory', id));

/**
 * Stock in / used / wasted / counted. Updates the item's quantity and keeps a history line.
 * If the item is linked to a dish ingredient: at 0 the ingredient (and every dish using it) switches off,
 * and new stock switches it back on – unless someone switched it off by hand.
 */
export async function addStockMove(item, { type, qty, rate, supplier = '', billNo = '', reason = '', note = '' }) {
  const p = store.getState().auth.profile || {};
  const n = Math.round((Number(qty) || 0) * 1000) / 1000;
  if (type !== 'adjust' && !(n > 0)) throw new Error('Enter a quantity more than 0');
  if (type === 'adjust' && !(n >= 0)) throw new Error('Enter the quantity you counted');
  const before = Number(item.qty) || 0;
  const delta = type === 'in' ? n : type === 'adjust' ? Math.round((n - before) * 1000) / 1000 : -n;
  if (type === 'adjust' && delta === 0) throw new Error('Stock already matches – nothing to change');
  const after = Math.round((before + delta) * 1000) / 1000;
  const unitRate = type === 'in' ? Number(rate) || 0 : Number(item.cost) || 0;
  const batch = writeBatch(db);
  batch.set(doc(hcol('stockMoves')), {
    itemId: item.id, name: item.name, unit: item.unit, type, qty: type === 'adjust' ? delta : n, rate: unitRate,
    amount: Math.round(Math.abs(type === 'adjust' ? delta : n) * unitRate * 100) / 100, before, after,
    supplier: String(supplier).slice(0, 80), billNo: String(billNo).slice(0, 40), reason, note: String(note).slice(0, 200),
    by: p.name || '', byUid: auth.currentUser?.uid || '', createdAt: now(),
  });
  batch.update(hdoc('inventory', item.id), {
    qty: increment(delta),
    ...(type === 'in' ? { cost: unitRate || item.cost || 0, lastInAt: now(), ...(supplier ? { lastSupplier: supplier } : {}) } : {}),
    updatedAt: now(),
  });
  const ing = item.ingredientId && item.autoOff !== false && store.getState().data.ingredients.find((i) => i.id === item.ingredientId);
  if (ing) {
    if (after <= 0 && ing.available !== false) batch.update(hdoc('ingredients', ing.id), { available: false, offByStock: true, updatedAt: now() });
    if (after > 0 && ing.available === false && ing.offByStock) batch.update(hdoc('ingredients', ing.id), { available: true, offByStock: false, updatedAt: now() });
  }
  await batch.commit();
  return { after, switchedOff: !!ing && after <= 0 && ing.available !== false, switchedOn: !!ing && after > 0 && ing.available === false && !!ing.offByStock };
}
export const fetchStockMoves = (from, to) => fetchRange('stockMoves', from, to);

/* ---------------- tables ---------------- */
export const saveTable = (id, data) =>
  id ? updateDoc(hdoc('tables', id), { ...data, updatedAt: now() }) : addDoc(hcol('tables'), { status: 'free', ...data, createdAt: now() });
export const deleteTable = (id) => deleteDoc(hdoc('tables', id));

/* ---------------- rooms (table layout: rows x columns) ---------------- */
export const saveRoom = (id, data) =>
  id ? updateDoc(hdoc('rooms', id), { ...data, updatedAt: now() }) : addDoc(hcol('rooms'), { ...data, createdAt: now() });

/** Deletes a room; its tables stay but become "not placed". */
export async function deleteRoom(id, tables) {
  const batch = writeBatch(db);
  for (const t of tables.filter((x) => x.roomId === id)) batch.update(hdoc('tables', t.id), { roomId: '', row: null, col: null, updatedAt: now() });
  batch.delete(hdoc('rooms', id));
  await batch.commit();
}

/** Creates a table in every empty cell of a room. cells = [{row, col, name}] */
export async function fillRoom(room, cells, seats = 4) {
  const batch = writeBatch(db);
  for (const c of cells)
    batch.set(doc(hcol('tables')), { name: c.name, seats, roomId: room.id, area: room.name, row: c.row, col: c.col, status: 'free', createdAt: now() });
  await batch.commit();
}
export const setTableStatus = (id, status) => updateDoc(hdoc('tables', id), { status, updatedAt: now() });

/* ---------------- orders ---------------- */
/**
 * Sends an order (KOT) to the kitchen and increases each dish's orderCount
 * so we can rank the most ordered dishes.
 * `waiter` = { id, name } of who took the order (on a shared login: the name picked on the phone).
 */
export async function placeOrder({ table, items, note, waiter, source = 'waiter', guestOrderId = null }, batch = writeBatch(db)) {
  const ref = doc(hcol('orders'));
  const t = Date.now();
  batch.set(ref, {
    tableId: table.id,
    tableName: table.name,
    waiterId: waiter.id,
    waiterName: waiter.name,
    note: note || '',
    source,
    guestOrderId,
    status: items.every((i) => i.direct) ? 'served' : 'open',
    items: items.map((i) => ({
      key: i.key,
      dishId: i.dishId,
      name: i.name,
      price: Number(i.price) || 0,
      qty: i.qty,
      veg: !!i.veg,
      spice: i.spice || '',
      tags: i.tags || [],
      note: i.note || '',
      // packaged items (water bottle, cold drink) skip the kitchen
      status: i.direct ? 'served' : 'new',
      ...(i.direct ? { direct: true } : {}),
      cookMsg: '',
      etaMin: 0,
      updatedAt: t,
    })),
    createdAt: now(),
    updatedAt: now(),
  });
  const perDish = {};
  for (const i of items) perDish[i.dishId] = (perDish[i.dishId] || 0) + i.qty;
  for (const [dishId, qty] of Object.entries(perDish)) batch.update(hdoc('dishes', dishId), { orderCount: increment(qty) });
  batch.update(hdoc('tables', table.id), { status: 'occupied', updatedAt: now() });
  const done = batch.commit();
  // Offline: the order is saved on this phone and goes to the kitchen as soon as the internet is back.
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    done.catch((e) => console.warn('queued order failed', e));
    return ref.id;
  }
  await done;
  return ref.id;
}

function overallStatus(items, current) {
  if (current === 'closed' || current === 'cancelled') return current;
  const live = items.filter((i) => !['unavailable', 'cancelled', 'moved'].includes(i.status));
  if (live.length === 0) return 'cancelled';
  if (live.every((i) => i.status === 'served')) return 'served';
  if (live.every((i) => i.status === 'ready' || i.status === 'served')) return 'ready';
  return 'open';
}

/**
 * Change one item inside an order (cook: cooking / ready / delayed / unavailable,
 * waiter: served / cancelled). Runs in a transaction so two people can't overwrite each other.
 * If an item becomes unavailable or cancelled, its orderCount is taken back.
 */
export async function updateOrderItem(orderId, itemKey, patch, { alsoDisableDish = false } = {}) {
  await runTransaction(db, async (tx) => {
    const ref = hdoc('orders', orderId);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('Order not found');
    const order = snap.data();
    let changed = null;
    const items = order.items.map((i) => {
      if (i.key !== itemKey) return i;
      changed = i;
      return { ...i, ...patch, updatedAt: Date.now() };
    });
    if (!changed) return;
    const takesBack = (s) => s === 'unavailable' || s === 'cancelled';
    if (patch.status && takesBack(patch.status) && !takesBack(changed.status)) {
      tx.update(hdoc('dishes', changed.dishId), {
        orderCount: increment(-changed.qty),
        ...(alsoDisableDish && patch.status === 'unavailable' ? { available: false, updatedAt: now() } : {}),
      });
    }
    tx.update(ref, { items, status: overallStatus(items, order.status), updatedAt: now() });
  });
}

/** Update every active item of an order at once (e.g. "All ready", "Served"). */
export async function updateAllItems(orderId, fromStatuses, toStatus) {
  await runTransaction(db, async (tx) => {
    const ref = hdoc('orders', orderId);
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const order = snap.data();
    const items = order.items.map((i) => (fromStatuses.includes(i.status) ? { ...i, status: toStatus, updatedAt: Date.now() } : i));
    tx.update(ref, { items, status: overallStatus(items, order.status), updatedAt: now() });
  });
}

/**
 * Cancel an item (or part of its quantity) with a reason. The line is never deleted:
 * it stays in the order as "cancelled" with who / when / why, and an audit line is written.
 */
export async function cancelItem(orderId, itemKey, { qty, reason, actor = '' }) {
  if (!reason) throw new Error('Choose a reason');
  await runTransaction(db, async (tx) => {
    const ref = hdoc('orders', orderId);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('Order not found');
    const order = snap.data();
    if (order.status === 'closed') throw new Error('This bill is already paid. Only the admin can void it.');
    const item = order.items.find((i) => i.key === itemKey);
    if (!item || item.status === 'cancelled') return;
    const n = Math.max(1, Math.min(item.qty, Number(qty) || item.qty));
    const stage = item.direct ? 'packaged' : ['new', 'delayed'].includes(item.status) ? 'beforeKitchen' : item.status === 'unavailable' ? 'unavailable' : 'afterKitchen';
    const p = store.getState().auth.profile || {};
    const mark = { status: 'cancelled', cancelReason: reason, cancelledBy: actor || p.name || '', cancelledAt: Date.now(), cancelStage: stage, prevStatus: item.status, updatedAt: Date.now() };
    let items;
    if (n < item.qty) {
      items = order.items.map((i) => (i.key === itemKey ? { ...i, qty: i.qty - n, updatedAt: Date.now() } : i));
      items.push({ ...item, key: newKey(), qty: n, ...mark });
    } else items = order.items.map((i) => (i.key === itemKey ? { ...i, ...mark } : i));
    if (item.status !== 'unavailable') tx.update(hdoc('dishes', item.dishId), { orderCount: increment(-n) });
    tx.update(ref, { items, status: overallStatus(items, order.status), updatedAt: now() });
    logAudit('cancel', { orderId, tableName: order.tableName, item: item.name, qty: n, amount: n * item.price, reason, stage, actor }, tx);
  });
}

/**
 * Move items to another table: table transfer, merging two tables, or splitting one bill
 * (move some items to an empty table and bill it separately).
 * picks = [{ orderId, itemKey, qty }]. Lines stay in the old order as "moved" (never deleted).
 */
export async function moveItems({ fromTable, orders, picks, toTable, actor = '' }) {
  if (fromTable.id === toTable.id) throw new Error('Choose another table');
  const p = store.getState().auth.profile || {};
  await runTransaction(db, async (tx) => {
    const snaps = await Promise.all(orders.map((o) => tx.get(hdoc('orders', o.id))));
    const toSnap = await tx.get(hdoc('tables', toTable.id));
    if (!toSnap.exists()) throw new Error('Table not found');
    const moved = [];
    const updated = {};
    for (const s of snaps) {
      if (!s.exists()) continue;
      const o = s.data();
      if (o.status === 'closed') throw new Error('This table was already billed.');
      let items = o.items;
      for (const pk of picks.filter((x) => x.orderId === s.id)) {
        const it = items.find((i) => i.key === pk.itemKey);
        if (!it || ['cancelled', 'moved', 'unavailable'].includes(it.status)) continue;
        const n = Math.max(1, Math.min(it.qty, Number(pk.qty) || it.qty));
        const mark = { status: 'moved', prevStatus: it.status, movedTo: toTable.name, movedBy: actor || p.name || '', movedAt: Date.now(), updatedAt: Date.now() };
        if (n < it.qty) items = [...items.map((i) => (i.key === it.key ? { ...i, qty: i.qty - n } : i)), { ...it, key: newKey(), qty: n, ...mark }];
        else items = items.map((i) => (i.key === it.key ? { ...i, ...mark } : i));
        moved.push({ ...it, key: newKey(), qty: n, movedFrom: fromTable.name, updatedAt: Date.now() });
      }
      updated[s.id] = { items, order: o };
    }
    if (!moved.length) throw new Error('Nothing to move');
    for (const [id, { items, order }] of Object.entries(updated)) tx.update(hdoc('orders', id), { items, status: overallStatus(items, order.status), updatedAt: now() });
    const first = snaps.find((s) => s.exists())?.data() || {};
    tx.set(doc(hcol('orders')), {
      tableId: toTable.id,
      tableName: toTable.name,
      waiterId: first.waiterId || '',
      waiterName: first.waiterName || '',
      note: `↪ ${fromTable.name}`,
      source: 'move',
      guestOrderId: null,
      status: moved.every((i) => i.status === 'served') ? 'served' : 'open',
      items: moved,
      createdAt: now(),
      updatedAt: now(),
    });
    tx.update(hdoc('tables', toTable.id), { status: 'occupied', updatedAt: now() });
    const left = Object.entries(updated).some(([, { items }]) => items.some((i) => !['unavailable', 'cancelled', 'moved'].includes(i.status)))
      || orders.some((o) => !updated[o.id] && o.items.some((i) => !['unavailable', 'cancelled', 'moved'].includes(i.status)));
    if (!left) tx.update(hdoc('tables', fromTable.id), { status: 'free', billId: '', updatedAt: now() });
    logAudit('move', { tableName: fromTable.name, item: moved.map((i) => `${i.qty}× ${i.name}`).join(', '), toTable: toTable.name, amount: moved.reduce((s2, i) => s2 + i.qty * i.price, 0), actor }, tx);
  });
}

/** Read current bill of a table inside a transaction (null if none / already paid). */
async function readOpenBill(tx, tableSnap) {
  const id = tableSnap.data()?.billId;
  if (!id) return null;
  const b = await tx.get(hdoc('bills', id));
  return b.exists() && b.data().status === 'unpaid' ? { id: b.id, ...b.data() } : null;
}

/**
 * Makes / updates the bill of a table, and optionally takes the payment.
 * - First time: gets the next bill number of the financial year (1, 2, 3 … no gaps, no repeats).
 * - Bill already printed and something changed (water bottle added, qty reduced): same number, revision +1, logged.
 * - payment = { method }  -> bill paid, orders closed, table free.
 */
export async function saveBill({ table, orders, calc, discountReason = '', payment = null, actor = '', customer = null }) {
  const hotel = store.getState().data.hotel;
  const p = store.getState().auth.profile || {};
  const fy = fyOf();
  return runTransaction(db, async (tx) => {
    const tRef = hdoc('tables', table.id);
    const tSnap = await tx.get(tRef);
    const snaps = await Promise.all(orders.map((o) => tx.get(hdoc('orders', o.id))));
    for (const s of snaps) if (!s.exists() || s.data().status === 'closed') throw new Error('This table was already billed on another phone.');
    const fresh = computeBill(snaps.map((s) => ({ id: s.id, ...s.data() })), hotel, { type: 'amt', value: calc.discount });
    if (fresh.sig !== calc.sig) throw new Error('The order changed on another phone just now. Check the bill again.');
    const bill = await readOpenBill(tx, tSnap);
    // Bill numbers: one series for the whole hotel, or one per branch (super admin decides)
    const raw = store.getState().data.hotelRaw;
    const perBranch = raw.billSeries === 'branch';
    const counterRef = perBranch ? hdoc('counters', fy) : doc(db, ...hotelPath('hotelCounters', fy));
    const prefix = String((perBranch ? hotel.billPrefix : raw.billPrefix) || '').toUpperCase().slice(0, 4);
    const counter = bill ? null : await tx.get(counterRef);

    const body = {
      tableId: table.id,
      tableName: table.name,
      orderIds: orders.map((o) => o.id),
      lines: calc.lines,
      subtotal: calc.subtotal,
      discount: calc.discount,
      discountReason: calc.discount > 0 ? discountReason : '',
      taxable: calc.taxable,
      taxMode: calc.taxMode,
      rate: calc.rate,
      cgst: calc.cgst,
      sgst: calc.sgst,
      tax: calc.tax,
      roundOff: calc.roundOff,
      total: calc.total,
      sig: calc.sig,
      ...(customer?.phone ? { customer: { phone: customer.phone, name: customer.name || '' } } : {}),
      updatedAt: now(),
    };
    const payInfo = payment ? { method: payment.method, ...(payment.parts ? { parts: payment.parts } : {}) } : null;
    const custRef = payment && customer?.phone ? hdoc('customers', customer.phone) : null;
    const custSnap = custRef ? await tx.get(custRef) : null;
    const paid = payment
      ? { status: 'paid', payment: payInfo, paidAt: now(), paidBy: auth.currentUser.uid, paidByName: actor || p.name || '' }
      : {};
    let id;
    let label;
    if (!bill) {
      const seq = counter.exists() ? counter.data().next : 1;
      id = `${fy}_${seq}`;
      label = billLabel({ fy, seq, prefix }, hotel);
      tx.set(counterRef, { next: seq + 1, lastBranch: tenant.branchId, updatedAt: now() });
      tx.set(hdoc('bills', id), {
        ...body,
        fy,
        seq,
        prefix,
        branchId: tenant.branchId,
        branchName: hotel.branchName || '',
        billNo: label,
        status: 'unpaid',
        rev: 1,
        printCount: 0,
        createdAt: now(),
        createdBy: auth.currentUser.uid,
        createdByName: actor || p.name || '',
        ...paid,
      });
      if (!payment) tx.update(tRef, { billId: id, updatedAt: now() });
      if (calc.discount > 0) logAudit('discount', { billId: id, billNo: label, tableName: table.name, amount: calc.discount, reason: discountReason, actor }, tx);
    } else {
      id = bill.id;
      label = bill.billNo;
      const changed = bill.sig !== calc.sig;
      tx.update(hdoc('bills', id), { ...body, ...(changed ? { rev: (bill.rev || 1) + 1 } : {}), ...paid });
      if (changed)
        logAudit('billEdit', { billId: id, billNo: label, tableName: table.name, before: bill.total, after: calc.total, afterPrint: (bill.printCount || 0) > 0, actor }, tx);
      if (calc.discount > 0 && calc.discount !== bill.discount)
        logAudit('discount', { billId: id, billNo: label, tableName: table.name, amount: calc.discount, reason: discountReason, actor }, tx);
    }
    if (payment) {
      for (const o of orders)
        tx.update(hdoc('orders', o.id), { status: 'closed', billId: id, billNo: label, payment: { ...payInfo, total: calc.total }, closedAt: now(), updatedAt: now() });
      tx.update(tRef, { status: 'free', billId: '', updatedAt: now() });
      // customer book: visits and spend per phone number
      if (custRef) {
        const c = custSnap.exists() ? custSnap.data() : null;
        tx.set(
          custRef,
          {
            phone: customer.phone,
            name: customer.name || c?.name || '',
            visits: increment(1),
            spent: increment(calc.total),
            lastVisit: now(),
            lastBillNo: label,
            ...(c ? {} : { firstVisit: now() }),
          },
          { merge: true }
        );
      }
      logAudit('paid', { billId: id, billNo: label, tableName: table.name, amount: calc.total, method: payment.method, actor }, tx);
    }
    return { id, billNo: label };
  });
}

/** Count every print. A second print of a paid bill is a "DUPLICATE" and is logged. */
export async function markPrinted(bill) {
  await updateDoc(hdoc('bills', bill.id), { printCount: increment(1), lastPrintAt: now() });
  if ((bill.printCount || 0) >= 1) logAudit('reprint', { billId: bill.id, billNo: bill.billNo, tableName: bill.tableName, amount: bill.total, count: (bill.printCount || 0) + 1 });
}

/**
 * Admin only: void a paid bill. The number is kept (value shows as void), the orders open again
 * so the table can be billed correctly with a new number.
 */
export async function voidBill(bill, reason) {
  if (!reason) throw new Error('Choose a reason');
  const p = store.getState().auth.profile || {};
  const batch = writeBatch(db);
  batch.update(hdoc('bills', bill.id), { status: 'void', voidReason: reason, voidedBy: auth.currentUser.uid, voidedByName: p.name || '', voidedAt: now(), updatedAt: now() });
  for (const id of bill.orderIds || []) batch.update(hdoc('orders', id), { status: 'served', billId: '', billNo: '', payment: null, closedAt: null, updatedAt: now() });
  batch.update(hdoc('tables', bill.tableId), { status: 'occupied', billId: '', updatedAt: now() });
  logAudit('void', { billId: bill.id, billNo: bill.billNo, tableName: bill.tableName, amount: bill.total, reason }, batch);
  await batch.commit();
}

/** Bills / audit lines between two dates (reports). */
/** Collection of a given branch (owner reports across branches). */
const bcol = (name, branchId) => (branchId ? collection(db, 'hotels', HOTEL_ID, 'branches', branchId, name) : hcol(name));
export async function fetchRange(name, from, to, field = 'createdAt', branchId) {
  const q = query(bcol(name, branchId), where(field, '>=', Timestamp.fromDate(from)), where(field, '<', Timestamp.fromDate(to)), orderBy(field, 'desc'));
  return toItems(await getDocs(q));
}
/** Customers book (admin). */
export async function fetchCustomers() {
  return toItems(await getDocs(query(hcol('customers'), orderBy('lastVisit', 'desc'))));
}
export async function getCustomer(phone) {
  const snap = await getDoc(hdoc('customers', phone));
  return snap.exists() ? snap.data() : null;
}
export const saveCustomer = (phone, data) => setDoc(hdoc('customers', phone), { ...data, phone, updatedAt: now() }, { merge: true });

/** Orders that were never billed (served or open) – checked by the admin activity page. */
export async function fetchUnbilled(before) {
  const q = query(hcol('orders'), where('status', 'in', ['open', 'ready', 'served']));
  return toItems(await getDocs(q)).filter((o) => (o.createdAt || 0) < before.getTime());
}

/** Orders between two dates (for history / reports). */
export async function fetchOrders(from, to, branchId) {
  const q = query(
    bcol('orders', branchId),
    where('createdAt', '>=', Timestamp.fromDate(from)),
    where('createdAt', '<', Timestamp.fromDate(to)),
    orderBy('createdAt', 'desc')
  );
  return toItems(await getDocs(q));
}

/* ---------------- QR (guest) orders ---------------- */
/** Guest on their phone: sends the order to waiters for confirmation. */
export async function createGuestOrder({ table, items, note, guestName }) {
  const user = await guestLogin();
  const ref = await addDoc(hcol('guestOrders'), {
    tableId: table.id,
    tableName: table.name,
    guestUid: user.uid,
    guestName: guestName || '',
    note: note || '',
    items: items.map((i) => ({ dishId: i.dishId, name: i.name, price: Number(i.price) || 0, qty: i.qty, veg: !!i.veg, note: i.note || '' })),
    status: 'pending',
    createdAt: now(),
  });
  return ref.id;
}

/**
 * Waiter accepts a QR order: it becomes a normal kitchen order.
 * Prices are taken from the CURRENT menu (never trust prices sent from a guest's phone).
 */
export async function acceptGuestOrder(guestOrder, { menu, tables, waiter, editedItems = null, note = null }) {
  const table = tables.find((t) => t.id === guestOrder.tableId);
  const edited = !!editedItems;
  const source = editedItems || guestOrder.items;
  const guestNote = note ?? guestOrder.note;
  if (!table) throw new Error('Table not found');
  const items = [];
  const skipped = [];
  for (const i of source) {
    const dish = menu.find((d) => d.id === i.dishId);
    if (!dish || !dish.isAvailable) skipped.push(i.name);
    else
      items.push({ key: Math.random().toString(36).slice(2, 10), dishId: dish.id, name: dish.name, price: Number(dish.price), veg: dish.veg, ...(dish.direct ? { direct: true } : {}), qty: Math.max(1, Math.min(50, Number(i.qty) || 1)), note: i.note || '' });
  }
  if (items.length === 0) throw new Error(`Nothing available: ${skipped.join(', ')}`);
  const orderRef = doc(hcol('orders'));
  const guestRef = hdoc('guestOrders', guestOrder.id);
  // Transaction: the guest may have cancelled it a second ago, or another waiter confirmed it.
  await runTransaction(db, async (tx) => {
    const g = await tx.get(guestRef);
    const st = g.exists() ? g.data().status : 'gone';
    if (st === 'withdrawn') throw new Error('The guest cancelled this order.');
    if (st !== 'pending') throw new Error('This order was already handled by another waiter.');
    tx.update(guestRef, {
      status: 'accepted',
      acceptedBy: waiter.name,
      skipped,
      orderId: orderRef.id,
      // waiter changed the order with the guest (qty, removed / added dishes): the guest sees the final list
      ...(edited ? { edited: true, finalItems: items.map((i) => ({ dishId: i.dishId, name: i.name, qty: i.qty, note: i.note })) } : {}),
      updatedAt: now(),
    });
    await placeOrderWithRef(orderRef, { table, items, note: `📱 QR order${edited ? ' (edited)' : ''}${guestOrder.guestName ? ' · ' + guestOrder.guestName : ''}${guestNote ? ' · ' + guestNote : ''}`, waiter, source: 'qr', guestOrderId: guestOrder.id }, tx, false);
  });
  return skipped;
}
async function placeOrderWithRef(ref, args, batch, commit = true) {
  // same as placeOrder but with a pre-made document id
  const t = Date.now();
  batch.set(ref, {
    tableId: args.table.id,
    tableName: args.table.name,
    waiterId: args.waiter.id,
    waiterName: args.waiter.name,
    note: args.note,
    source: args.source,
    guestOrderId: args.guestOrderId,
    status: args.items.every((i) => i.direct) ? 'served' : 'open',
    items: args.items.map((i) => ({ ...i, spice: '', tags: [], status: i.direct ? 'served' : 'new', cookMsg: '', etaMin: 0, updatedAt: t })),
    createdAt: now(),
    updatedAt: now(),
  });
  const perDish = {};
  for (const i of args.items) perDish[i.dishId] = (perDish[i.dishId] || 0) + i.qty;
  for (const [dishId, qty] of Object.entries(perDish)) batch.update(hdoc('dishes', dishId), { orderCount: increment(qty) });
  batch.update(hdoc('tables', args.table.id), { status: 'occupied', updatedAt: now() });
  if (commit) await batch.commit();
}

/** Guest takes back their own QR order – only while no waiter has confirmed it. */
export const withdrawGuestOrder = (id) => updateDoc(hdoc('guestOrders', id), { status: 'withdrawn', updatedAt: now() });

/** Guest asks the waiter for something ("Make dal less spicy", "Remove 1 naan", "Water please"). */
export async function createGuestRequest({ table, message }) {
  const user = await guestLogin();
  const ref = await addDoc(hcol('guestOrders'), {
    kind: 'request',
    tableId: table.id,
    tableName: table.name,
    guestUid: user.uid,
    guestName: '',
    note: String(message || '').slice(0, 200),
    items: [],
    status: 'pending',
    createdAt: now(),
  });
  return ref.id;
}
export const markGuestRequestDone = (id, waiter) =>
  updateDoc(hdoc('guestOrders', id), { status: 'done', doneBy: waiter?.name || '', updatedAt: now() });

/**
 * Waiter changes a line the kitchen has NOT started yet (qty, spice, requests) in one step.
 * The kitchen sees "CHANGED". Fewer plates = logged like a cancel before the kitchen.
 */
export async function changeOrderItem(orderId, itemKey, { qty, spice = '', tags = [], note = '' }, actor = '') {
  await runTransaction(db, async (tx) => {
    const ref = hdoc('orders', orderId);
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('Order not found');
    const order = snap.data();
    const item = order.items.find((i) => i.key === itemKey);
    if (!item) throw new Error('Item not found');
    if (!['new', 'delayed'].includes(item.status)) throw new Error('The kitchen already started this dish. Ask the cook first, or cancel it.');
    const n = Math.max(1, Math.min(50, Number(qty) || 1));
    const p = store.getState().auth.profile || {};
    const before = { qty: item.qty, spice: item.spice || '', tags: item.tags || [], note: item.note || '' };
    const items = order.items.map((i) =>
      i.key === itemKey ? { ...i, qty: n, spice, tags, note, changed: true, changedAt: Date.now(), changedBy: actor || p.name || '', cookSeen: false, updatedAt: Date.now() } : i
    );
    if (n !== item.qty) tx.update(hdoc('dishes', item.dishId), { orderCount: increment(n - item.qty) });
    tx.update(ref, { items, updatedAt: now() });
    logAudit('change', { orderId, tableName: order.tableName, item: item.name, from: before, to: { qty: n, spice, tags, note }, qty: Math.max(0, item.qty - n), amount: Math.max(0, (item.qty - n) * item.price), actor }, tx);
  });
}

/** Cook taps OK on a red CANCELLED / CHANGED line. */
export async function ackKitchenItem(orderId, itemKey) {
  await runTransaction(db, async (tx) => {
    const ref = hdoc('orders', orderId);
    const snap = await tx.get(ref);
    if (!snap.exists()) return;
    const order = snap.data();
    const items = order.items.map((i) => (i.key === itemKey ? { ...i, cookSeen: true } : i));
    tx.update(ref, { items, updatedAt: now() });
  });
}

/** Staff devices keep a small public summary on the table doc, so every guest at the table sees what was ordered. */
export const saveTableView = (tableId, guestView) => updateDoc(hdoc('tables', tableId), { guestView });

export const rejectGuestOrder = (id, reason, waiter) =>
  updateDoc(hdoc('guestOrders', id), { status: 'rejected', reason: reason || '', rejectedBy: waiter?.name || '', updatedAt: now() });
