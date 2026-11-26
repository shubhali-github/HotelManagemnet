import { Fragment, useEffect, useMemo, useState } from 'react';
import { Badge, Empty, Loader, PageHead } from '../../components/ui.jsx';
import { fetchOrders } from '../../services/api.js';
import { businessDayStart } from '../../services/sync.js';
import { orderTotal } from '../../store/selectors.js';
import { fmtTime, friendlyError, rupee, todayISO } from '../../services/utils.js';

export default function Orders() {
  const [from, setFrom] = useState(todayISO());
  const [to, setTo] = useState(todayISO());
  const [orders, setOrders] = useState(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(null);

  useEffect(() => {
    setOrders(null);
    setError('');
    const start = businessDayStart(new Date(`${from}T12:00:00`));
    const end = businessDayStart(new Date(`${to < from ? from : to}T12:00:00`));
    end.setDate(end.getDate() + 1);
    fetchOrders(start, end)
      .then(setOrders)
      .catch((e) => setError(friendlyError(e)));
  }, [from, to]);

  const summary = useMemo(() => {
    if (!orders) return null;
    const valid = orders.filter((o) => o.status !== 'cancelled');
    const byPay = {};
    // one bill can close several orders (KOTs) – count each bill once
    const seen = new Set();
    for (const o of valid.filter((o) => o.status === 'closed')) {
      const key = o.billId || `${o.tableId}|${o.closedAt}`;
      if (seen.has(key)) continue;
      seen.add(key);
      if (o.payment?.parts?.length) for (const x of o.payment.parts) byPay[x.method] = (byPay[x.method] || 0) + x.amount;
      else {
        const m = o.payment?.method || 'Cash';
        byPay[m] = (byPay[m] || 0) + (o.payment?.total ?? orderTotal(o));
      }
    }
    const byWaiter = {};
    for (const o of valid) byWaiter[o.waiterName] = (byWaiter[o.waiterName] || 0) + orderTotal(o);
    const unavailable = orders.flatMap((o) => o.items).filter((i) => i.status === 'unavailable');
    return { count: valid.length, food: valid.reduce((s, o) => s + orderTotal(o), 0), byPay, byWaiter, unavailable };
  }, [orders]);

  function exportCsv() {
    const rows = [['Date', 'Time', 'Table', 'Waiter', 'Item', 'Qty', 'Price', 'Item status', 'Cancel reason', 'Cancelled by', 'Note', 'Order status', 'Bill No', 'Payment']];
    for (const o of orders)
      for (const i of o.items)
        rows.push([
          new Date(o.createdAt).toLocaleDateString('en-IN'),
          fmtTime(o.createdAt),
          o.tableName,
          o.waiterName,
          i.name,
          i.qty,
          i.price,
          i.status,
          i.cancelReason || '',
          i.cancelledBy || '',
          [i.spice, ...(i.tags || []), i.note].filter(Boolean).join('; '),
          o.status,
          o.billNo || '',
          o.payment?.method || '',
        ]);
    const csv = rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' }));
    a.download = `orders_${from}_to_${to}.csv`;
    a.click();
  }

  return (
    <div>
      <PageHead title="Orders & sales" sub="Order history, payments and waiter-wise sales.">
        {orders?.length > 0 && <button className="btn" onClick={exportCsv}>⬇ Excel (CSV)</button>}
      </PageHead>
      <div className="toolbar">
        <label className="inline">From <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="inline">To <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {!orders && !error && <Loader />}

      {summary && (
        <div className="stats">
          <div className="stat stat-accent"><span>Food sales</span><strong>{rupee(summary.food)}</strong><small>{summary.count} orders</small></div>
          {Object.entries(summary.byPay).map(([m, v]) => (
            <div key={m} className="stat"><span>{m} collected</span><strong>{rupee(v)}</strong><small>incl. GST, after discount</small></div>
          ))}
          <div className="stat"><span>Items not available</span><strong>{summary.unavailable.length}</strong><small>lost orders</small></div>
        </div>
      )}

      {summary && Object.keys(summary.byWaiter).length > 0 && (
        <div className="card">
          <h3>Waiter-wise sales</h3>
          <div className="chips-list">
            {Object.entries(summary.byWaiter).sort((a, b) => b[1] - a[1]).map(([w, v]) => (
              <div key={w} className="mini-dish"><span>🧑‍🍳 {w}</span><b>{rupee(v)}</b></div>
            ))}
          </div>
        </div>
      )}

      {orders && orders.length === 0 && <Empty icon="🧾" title="No orders in this period" />}
      {orders && orders.length > 0 && (
        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>Time</th><th>Table</th><th>Waiter</th><th>Items</th><th>Amount</th><th>Payment</th><th>Status</th></tr></thead>
            <tbody>
              {orders.map((o) => (
                <Fragment key={o.id}>
                  <tr className="clickable" onClick={() => setOpen(open === o.id ? null : o.id)}>
                    <td>{from !== to && new Date(o.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })} {fmtTime(o.createdAt)}</td>
                    <td><b>{o.tableName}</b></td>
                    <td>{o.waiterName}</td>
                    <td>{o.items.reduce((s, i) => s + i.qty, 0)}</td>
                    <td>{rupee(orderTotal(o))}</td>
                    <td>{o.payment?.method || '—'}</td>
                    <td><Badge status={o.status} /></td>
                  </tr>
                  {open === o.id && (
                    <tr className="detail-row">
                      <td colSpan={7}>
                        {o.items.map((i) => (
                          <div key={i.key} className="row between item-line">
                            <span>{i.qty} × {i.name} {[i.spice, ...(i.tags || []), i.note].filter(Boolean).length > 0 && <em className="muted"> ({[i.spice, ...(i.tags || []), i.note].filter(Boolean).join(', ')})</em>}</span>
                            <Badge status={i.status} />
                          </div>
                        ))}
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
