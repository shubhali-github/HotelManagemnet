// Owner's anti-theft view ("leakage report"): cancels after kitchen, bill changes after print,
// reprints, discounts, voids, unbilled orders, bill-number gaps and totals that don't match the orders.
// One line is not proof – look for the same person repeating it.
import { useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { Empty, Loader, PageHead } from '../../components/ui.jsx';
import { fetchOrders, fetchRange, fetchUnbilled } from '../../services/api.js';
import { businessDayStart } from '../../services/sync.js';
import { computeBill } from '../../billing.js';
import { fmtTime, friendlyError, rupee, todayISO } from '../../services/utils.js';

const TYPE_LABEL = {
  cancel: 'Item cancelled',
  discount: 'Discount',
  billEdit: 'Bill changed',
  reprint: 'Bill reprinted',
  void: 'Bill voided',
  paid: 'Bill paid',
  addAtBill: 'Item added at bill',
  move: 'Items moved to another table',
  change: 'Dish changed before kitchen',
};

export default function Activity() {
  const dishes = useSelector((s) => s.data.dishes);
  const hotel = useSelector((s) => s.data.hotel);
  const [from, setFrom] = useState(todayISO());
  const [to, setTo] = useState(todayISO());
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('flags');

  useEffect(() => {
    setData(null);
    setError('');
    const start = businessDayStart(new Date(`${from}T12:00:00`));
    const end = businessDayStart(new Date(`${to < from ? from : to}T12:00:00`));
    end.setDate(end.getDate() + 1);
    Promise.all([fetchRange('audit', start, end, 'at'), fetchRange('bills', start, end), fetchOrders(start, end), fetchUnbilled(businessDayStart())])
      .then(([audit, bills, orders, unbilled]) => setData({ audit, bills, orders, unbilled }))
      .catch((e) => setError(friendlyError(e)));
  }, [from, to]);

  const report = useMemo(() => {
    if (!data) return null;
    const flags = [];
    const people = {};
    const P = (name) => (people[name || '—'] ||= { name: name || '—', cancelAfter: 0, cancelAfterAmt: 0, cancelBefore: 0, discount: 0, edits: 0, reprints: 0, voids: 0, bills: 0, sales: 0 });

    // cancels – read from the orders themselves (the line is never deleted)
    for (const o of data.orders)
      for (const i of o.items)
        if (i.status === 'cancelled') {
          const who = i.cancelledBy || o.waiterName;
          const amt = i.qty * i.price;
          if (i.cancelStage === 'afterKitchen' || i.cancelStage === 'packaged') {
            P(who).cancelAfter += 1;
            P(who).cancelAfterAmt += amt;
            flags.push({ level: 'high', at: i.cancelledAt || o.updatedAt, who, text: `${i.qty}× ${i.name} cancelled after ${i.cancelStage === 'packaged' ? 'serving' : 'kitchen'} · ${o.tableName}`, amt, reason: i.cancelReason });
          } else if (i.cancelStage === 'beforeKitchen') P(who).cancelBefore += 1;
          else if (!i.cancelReason && i.prevStatus !== 'unavailable')
            flags.push({ level: 'mid', at: o.updatedAt, who, text: `${i.qty}× ${i.name} cancelled without a reason · ${o.tableName}`, amt });
        }

    for (const a of data.audit) {
      const who = a.actor || a.byName;
      if (a.type === 'discount') {
        P(who).discount += a.amount || 0;
        flags.push({ level: 'mid', at: a.at, who, text: `Discount on ${a.billNo} · ${a.tableName}`, amt: a.amount, reason: a.reason });
      }
      if (a.type === 'billEdit' && a.afterPrint) {
        P(who).edits += 1;
        const less = (a.before || 0) - (a.after || 0);
        flags.push({ level: less > 0 ? 'high' : 'low', at: a.at, who, text: `Bill ${a.billNo} changed after printing: ${rupee(a.before)} → ${rupee(a.after)}`, amt: less > 0 ? less : 0 });
      }
      if (a.type === 'reprint') {
        P(a.byName).reprints += 1;
        flags.push({ level: a.count > 2 ? 'high' : 'low', at: a.at, who: a.byName, text: `Bill ${a.billNo} printed ${a.count} times`, amt: a.amount });
      }
      if (a.type === 'void') {
        P(a.byName).voids += 1;
        flags.push({ level: 'high', at: a.at, who: a.byName, text: `Bill ${a.billNo} VOID · ${a.tableName}`, amt: a.amount, reason: a.reason });
      }
    }

    // bills: totals must match the orders; numbers must not have gaps
    const orderById = Object.fromEntries(data.orders.map((o) => [o.id, o]));
    const seqByFy = {};
    for (const b of data.bills) {
      (seqByFy[b.fy] ||= []).push(b.seq);
      if (b.status !== 'paid') continue;
      P(b.paidByName).bills += 1;
      P(b.paidByName).sales += b.total;
      const os = (b.orderIds || []).map((id) => orderById[id]).filter(Boolean);
      if (os.length === (b.orderIds || []).length && os.length) {
        const re = computeBill(os, { ...hotel, taxMode: b.taxMode, gstPercent: b.rate }, { type: 'amt', value: b.discount });
        if (Math.abs(re.total - b.total) > 1)
          flags.push({ level: 'high', at: b.paidAt, who: b.paidByName, text: `Bill ${b.billNo}: paid ${rupee(b.total)} but its orders add up to ${rupee(re.total)}`, amt: Math.abs(re.total - b.total) });
      }
    }
    for (const [fy, seqs] of Object.entries(seqByFy)) {
      const sorted = [...new Set(seqs)].sort((a, b) => a - b);
      for (let k = 1; k < sorted.length; k++)
        for (let n = sorted[k - 1] + 1; n < sorted[k]; n++) flags.push({ level: 'mid', at: 0, who: '', text: `Bill number ${fy.slice(2)}/${n} missing in this period (check the next/previous day)` });
    }

    // prices different from the menu
    const price = Object.fromEntries(dishes.map((d) => [d.id, Number(d.price)]));
    for (const o of data.orders)
      for (const i of o.items)
        if (i.status !== 'cancelled' && price[i.dishId] !== undefined && Number(i.price) < price[i.dishId])
          flags.push({ level: 'mid', at: o.createdAt, who: o.waiterName, text: `${i.name} billed at ${rupee(i.price)}, menu price ${rupee(price[i.dishId])} · ${o.tableName}`, amt: (price[i.dishId] - i.price) * i.qty });

    // orders from earlier days that were never billed
    for (const o of data.unbilled)
      flags.push({ level: 'high', at: o.createdAt, who: o.waiterName, text: `Order on ${o.tableName} from ${new Date(o.createdAt).toLocaleDateString('en-IN')} never billed`, amt: o.items.filter((i) => !['cancelled', 'unavailable'].includes(i.status)).reduce((s, i) => s + i.price * i.qty, 0) });

    const rank = { high: 0, mid: 1, low: 2 };
    flags.sort((a, b) => rank[a.level] - rank[b.level] || (b.at || 0) - (a.at || 0));
    return { flags, people: Object.values(people).filter((p) => p.name !== '—' || p.cancelAfter || p.discount) };
  }, [data, dishes, hotel]);

  return (
    <div>
      <PageHead title="Activity & leakage" sub="Cancels, discounts, bill changes, reprints and voids – with who did it. One line is not proof; watch for the same person repeating it." />
      <div className="toolbar">
        <label className="inline">From <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="inline">To <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label>
        <div className="seg">
          {[['flags', 'Things to check'], ['people', 'By person'], ['log', 'Full log']].map(([k, l]) => (
            <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l}</button>
          ))}
        </div>
      </div>
      {error && <div className="alert alert-error">{error}</div>}
      {!data && !error && <Loader />}

      {report && filter === 'flags' && (
        <>
          <div className="stats">
            <div className="stat stat-accent"><span>To check</span><strong>{report.flags.filter((f) => f.level === 'high').length}</strong><small>serious</small></div>
            <div className="stat"><span>Cancelled after kitchen</span><strong>{rupee(report.people.reduce((s, p) => s + p.cancelAfterAmt, 0))}</strong></div>
            <div className="stat"><span>Discounts given</span><strong>{rupee(report.people.reduce((s, p) => s + p.discount, 0))}</strong></div>
            <div className="stat"><span>Voids</span><strong>{report.people.reduce((s, p) => s + p.voids, 0)}</strong></div>
          </div>
          {report.flags.length === 0 ? (
            <Empty icon="✅" title="Nothing unusual in this period" />
          ) : (
            <div className="card">
              <ul className="flag-list">
                {report.flags.map((f, n) => (
                  <li key={n} className={`flag flag-${f.level}`}>
                    <span className="flag-dot" />
                    <div className="grow">
                      <div>{f.text}</div>
                      <div className="muted small">
                        {f.who && <>👤 {f.who} · </>}
                        {f.at ? `${new Date(f.at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })} ${fmtTime(f.at)}` : ''}
                        {f.reason && <> · “{f.reason}”</>}
                      </div>
                    </div>
                    {f.amt > 0 && <b>{rupee(f.amt)}</b>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      {report && filter === 'people' && (
        <div className="card table-wrap">
          <table className="table">
            <thead>
              <tr><th>Person</th><th>Bills</th><th>Sales</th><th>Cancel after kitchen</th><th>Cancel before</th><th>Discount</th><th>Changed after print</th><th>Reprints</th><th>Voids</th></tr>
            </thead>
            <tbody>
              {report.people.map((p) => (
                <tr key={p.name}>
                  <td><b>{p.name}</b></td><td>{p.bills}</td><td>{rupee(p.sales)}</td>
                  <td className={p.cancelAfter > 2 ? 'text-danger' : ''}>{p.cancelAfter} · {rupee(p.cancelAfterAmt)}</td>
                  <td>{p.cancelBefore}</td><td>{rupee(p.discount)}</td>
                  <td className={p.edits > 1 ? 'text-danger' : ''}>{p.edits}</td><td>{p.reprints}</td><td className={p.voids ? 'text-danger' : ''}>{p.voids}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data && filter === 'log' && (
        <div className="card table-wrap">
          <table className="table">
            <thead><tr><th>Time</th><th>What</th><th>Details</th><th>Amount</th><th>By</th></tr></thead>
            <tbody>
              {data.audit.map((a) => (
                <tr key={a.id}>
                  <td>{fmtTime(a.at)}</td>
                  <td>{TYPE_LABEL[a.type] || a.type}</td>
                  <td className="small">{[a.billNo, a.tableName, a.toTable && `→ ${a.toTable}`, a.item, a.from && `${a.from.qty}→${a.to.qty}`, a.method, a.reason && `“${a.reason}”`].filter(Boolean).join(' · ')}</td>
                  <td>{a.amount ? rupee(a.amount) : ''}</td>
                  <td className="small">{a.actor && a.actor !== a.byName ? `${a.actor} (${a.byName})` : a.byName}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
