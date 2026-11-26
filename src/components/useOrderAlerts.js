// Sound + popup alerts:
//  - cook/admin: a new order arrives in the kitchen
//  - waiter: the kitchen replies on one of their items (ready / not available / will take time)
import { useEffect, useRef } from 'react';
import { useSelector } from 'react-redux';
import { toast } from '../store/index.js';
import { ding } from '../services/utils.js';

export function useOrderAlerts(profile, actingWaiterId) {
  const orders = useSelector((s) => s.data.orders);
  const loaded = useSelector((s) => s.data.loaded.orders);
  const guestOrders = useSelector((s) => s.data.guestOrders);
  const guestLoaded = useSelector((s) => s.data.loaded.guestOrders);
  const prev = useRef(null);
  const prevGuest = useRef(null);
  const myId = actingWaiterId || profile.uid;

  // New QR order from a guest -> waiters & admin
  useEffect(() => {
    if (!guestLoaded || profile.role === 'cook') return;
    const ids = new Set(guestOrders.map((g) => g.id));
    if (prevGuest.current) {
      const fresh = guestOrders.filter((g) => !prevGuest.current.has(g.id));
      const reqs = fresh.filter((g) => g.kind === 'request');
      const ords = fresh.filter((g) => g.kind !== 'request');
      if (ords.length) {
        ding(3);
        toast(`📱 New QR order · ${ords.map((g) => g.tableName).join(', ')} — please confirm`, 'warn', 8000);
      }
      for (const r of reqs) {
        ding(3);
        toast(`🙋 ${r.tableName}: ${r.note || 'Please come to the table'}`, 'warn', 12000);
      }
    }
    prevGuest.current = ids;
  }, [guestOrders, guestLoaded, profile.role]);

  useEffect(() => {
    if (!loaded) return;
    const map = Object.fromEntries(orders.map((o) => [o.id, o]));
    if (prev.current === null) {
      prev.current = map;
      return;
    }
    const before = prev.current;
    prev.current = map;
    const role = profile.role === 'super' ? 'admin' : profile.role;

    for (const o of orders) {
      const old = before[o.id];
      // Waiter cancelled / changed a dish -> warn the kitchen loudly (they may be cooking it)
      if (old && (role === 'cook' || role === 'admin' || role === 'manager')) {
        for (const it of o.items) {
          const was = old.items.find((x) => x.key === it.key);
          if (it.direct) continue;
          if (it.status === 'cancelled' && (!was || was.status !== 'cancelled') && ['new', 'delayed', 'cooking'].includes(it.prevStatus)) {
            ding(4);
            toast(`❌ ${o.tableName}: ${it.qty}× ${it.name} CANCELLED — stop`, 'error', 12000);
          } else if (it.changed && was && it.changedAt !== was.changedAt) {
            ding(3);
            toast(`✎ ${o.tableName}: ${it.name} CHANGED — check the new request`, 'warn', 10000);
          }
        }
      }
      // New order -> kitchen
      if (!old && (role === 'cook' || role === 'admin' || role === 'manager') && o.waiterId !== myId) {
        ding(3);
        toast(`🔔 New order · ${o.tableName} · ${o.items.length} item(s) by ${o.waiterName}`, 'warn', 6000);
        continue;
      }
      // Kitchen reply -> waiter
      if (old && o.waiterId === myId) {
        for (const it of o.items) {
          const was = old.items.find((x) => x.key === it.key);
          if (!was || was.status === it.status) continue;
          if (it.status === 'ready') {
            ding(2);
            toast(`✅ ${o.tableName}: ${it.name} is ready to serve`, 'success', 6000);
          } else if (it.status === 'unavailable') {
            ding(3);
            toast(`❌ ${o.tableName}: ${it.name} not available${it.cookMsg ? ' – ' + it.cookMsg : ''}`, 'error', 9000);
          } else if (it.status === 'delayed') {
            ding(2);
            toast(
              `⏳ ${o.tableName}: ${it.name} will take ${it.etaMin || '?'} min${it.cookMsg ? ' – ' + it.cookMsg : ''}`,
              'warn',
              9000
            );
          }
        }
      }
    }
  }, [orders, loaded, profile, myId]);
}
