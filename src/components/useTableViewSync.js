// Keeps a small public summary on each table doc ("guestView"), so every guest who scans the
// table QR sees what the table has already ordered (from any phone or from the waiter).
// Only dish, plates and status are shared – no names, prices or phone numbers.
// Written by staff devices (waiter / biller / owner); identical results are not written again.
import { useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import { saveTableView } from '../services/api.js';

const STAGE = { new: 'ordered', delayed: 'ordered', cooking: 'cooking', ready: 'ready', served: 'served' };
const ORDER = ['pending', 'ordered', 'cooking', 'ready', 'served'];

export function buildTableViews(orders, guestOrders) {
  const views = {};
  const add = (tableId, since, dishId, name, qty, s) => {
    const v = (views[tableId] ||= { since, items: {} });
    v.since = Math.min(v.since, since);
    const k = `${dishId}|${s}`;
    (v.items[k] ||= { d: dishId, n: name, q: 0, s }).q += qty;
  };
  for (const o of orders) {
    if (o.status === 'closed' || o.status === 'cancelled') continue;
    for (const i of o.items) {
      const s = STAGE[i.status];
      if (s) add(o.tableId, o.createdAt || Date.now(), i.dishId, i.name, i.qty, s);
    }
  }
  for (const g of guestOrders) {
    if (g.kind === 'request' || g.status !== 'pending') continue;
    for (const i of g.items) add(g.tableId, g.createdAt || Date.now(), i.dishId, i.name, i.qty, 'pending');
  }
  const out = {};
  for (const [tableId, v] of Object.entries(views)) {
    const items = Object.values(v.items)
      .sort((a, b) => ORDER.indexOf(a.s) - ORDER.indexOf(b.s) || a.n.localeCompare(b.n))
      .slice(0, 60);
    out[tableId] = { since: v.since, items };
  }
  return out;
}

const same = (a, b) => JSON.stringify(a?.items || []) === JSON.stringify(b?.items || []);

export function useTableViewSync(profile) {
  const orders = useSelector((s) => s.data.orders);
  const guestOrders = useSelector((s) => s.data.guestOrders);
  const tables = useSelector((s) => s.data.tables);
  const qr = useSelector((s) => !!s.data.hotel.features?.qrOrdering);
  const loaded = useSelector((s) => s.data.loaded.orders && s.data.loaded.tables);
  const timer = useRef(null);
  const enabled = qr && loaded && ['waiter', 'biller', 'admin', 'manager'].includes(profile.role);

  useEffect(() => {
    if (!enabled) return undefined;
    clearTimeout(timer.current);
    // small random wait so several staff phones don't all write the same thing at once
    timer.current = setTimeout(() => {
      if (!navigator.onLine) return;
      const views = buildTableViews(orders, guestOrders);
      for (const tb of tables) {
        const want = views[tb.id] || null;
        const have = tb.guestView || null;
        if (!want && !have) continue;
        if (want && have && same(want, have)) continue;
        saveTableView(tb.id, want).catch(() => {});
      }
    }, 700 + Math.random() * 1500);
    return () => clearTimeout(timer.current);
  }, [enabled, orders, guestOrders, tables]);
}
