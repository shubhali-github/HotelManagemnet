// Day-end (Z) report: everything the owner checks before closing – bill range, sales, GST, payment modes,
// voids, cancels, top dishes, category and waiter sales, hourly trend. Printable on thermal paper or A4.
import { useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { Empty, Loader, PageHead } from '../../components/ui.jsx';
import { fetchOrders, fetchRange } from '../../services/api.js';
import { businessDayStart } from '../../services/sync.js';
import { billableItems } from '../../store/selectors.js';
import { escposBytes, paymentParts, printBrowser, printPrefs, printRawBT, printSerial } from '../../billing.js';
import { friendlyError, rupee, todayISO } from '../../services/utils.js';
import { toast } from '../../store/index.js';
import { useT } from '../../i18n.js';

const r2 = (n) => Math.round(n * 100) / 100;

export function dayReport(bills, orders, dishes) {
  const paid = bills.filter((b) => b.status === 'paid').sort((a, b) => (a.branchId || '').localeCompare(b.branchId || '') || a.seq - b.seq);
  const voids = bills.filter((b) => b.status === 'void');
  const sum = (k) => r2(paid.reduce((s, b) => s + (Number(b[k]) || 0), 0));
  const pay = {};
  for (const b of paid) for (const x of paymentParts(b)) pay[x.method] = r2((pay[x.method] || 0) + x.amount);
  const cat = Object.fromEntries(dishes.map((d) => [d.id, d.category || 'Other']));
  const dish = {};
  const byCat = {};
  const byWaiter = {};
  const hours = {};
  let cancelAfter = 0;
  let cancelAfterAmt = 0;
  for (const o of orders) {
    for (const i of o.items)
      if (i.status === 'cancelled' && (i.cancelStage === 'afterKitchen' || i.cancelStage === 'packaged')) {
        cancelAfter += i.qty;
        cancelAfterAmt += i.qty * i.price;
      }
    if (o.status !== 'closed') continue;
    for (const i of billableItems(o)) {
      const amt = i.qty * i.price;
      dish[i.dishId] ||= { name: i.name, qty: 0, amt: 0 };
      dish[i.dishId].qty += i.qty;
      dish[i.dishId].amt += amt;
      const c = cat[i.dishId] || 'Other';
      byCat[c] = (byCat[c] || 0) + amt;
      byWaiter[o.waiterName || '—'] = (byWaiter[o.waiterName || '—'] || 0) + amt;
    }
  }
  for (const b of paid) {
    const h = new Date(b.paidAt || b.createdAt).getHours();
    hours[h] = (hours[h] || 0) + b.total;
  }
  return {
    paid,
    voids,
    first: paid[0]?.billNo,
    last: paid[paid.length - 1]?.billNo,
    gross: sum('subtotal'),
    discount: sum('discount'),
    taxable: sum('taxable'),
    cgst: sum('cgst'),
    sgst: sum('sgst'),
    roundOff: sum('roundOff'),
    net: sum('total'),
    avg: paid.length ? Math.round(sum('total') / paid.length) : 0,
    pay,
    voidAmt: r2(voids.reduce((s, b) => s + b.total, 0)),
    cancelAfter,
    cancelAfterAmt,
    top: Object.values(dish).sort((a, b) => b.qty - a.qty).slice(0, 10),
    byCat: Object.entries(byCat).sort((a, b) => b[1] - a[1]),
    byWaiter: Object.entries(byWaiter).sort((a, b) => b[1] - a[1]),
    hours: Object.entries(hours).map(([h, v]) => [Number(h), v]).sort((a, b) => a[0] - b[0]),
  };
}

export default function DayEnd() {
  const t = useT();
  const hotel = useSelector((s) => s.data.hotel);
  const dishes = useSelector((s) => s.data.dishes);
  const me = useSelector((s) => s.auth.profile);
  const [day, setDay] = useState(todayISO());
  const branches = useSelector((s) => s.data.branches);
  const isOwner = me.role === 'admin' || me.role === 'super';
  const [scope, setScope] = useState('this'); // owner: this branch or all branches
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setData(null);
    setError('');
    const start = businessDayStart(new Date(`${day}T12:00:00`));
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    const ids = scope === 'all' ? branches.filter((b) => b.active !== false).map((b) => b.id) : [undefined];
    Promise.all(ids.map((id) => Promise.all([fetchRange('bills', start, end, 'createdAt', id), fetchOrders(start, end, id)])))
      .then((parts) => setData({ bills: parts.flatMap((p) => p[0]), orders: parts.flatMap((p) => p[1]) }))
      .catch((e) => setError(friendlyError(e)));
  }, [day, scope]); // eslint-disable-line react-hooks/exhaustive-deps

  const r = useMemo(() => (data ? dayReport(data.bills, data.orders, dishes) : null), [data, dishes]);
  const maxHour = r ? Math.max(1, ...r.hours.map((h) => h[1])) : 1;
  const tax = r && (r.cgst > 0 || r.sgst > 0);

  async function print() {
    const p = printPrefs(hotel);
    if (p.mode === 'browser') return printBrowser(p.width);
    const cols = p.width === '58' ? 32 : 48;
    const kv = (k, v) => ({ t: (k + ' '.repeat(cols)).slice(0, cols - 12) + (' '.repeat(12) + v).slice(-12) });
    const rows = [
      { t: hotel.name, a: 'c', b: true },
      { t: `DAY END ${day}`, a: 'c', b: true },
      { t: '-'.repeat(cols) },
      kv('Bills', String(r.paid.length)),
      kv('Bill no', `${r.first || '-'}..`),
      kv('to', r.last || '-'),
      kv('Gross', r.gross.toFixed(2)),
      kv('Discount', r.discount.toFixed(2)),
      ...(tax ? [kv('CGST', r.cgst.toFixed(2)), kv('SGST', r.sgst.toFixed(2))] : []),
      kv('Round off', r.roundOff.toFixed(2)),
      { t: '-'.repeat(cols) },
      { ...kv('NET SALES', r.net.toFixed(2)), b: true },
      ...Object.entries(r.pay).map(([m, v]) => kv(m, v.toFixed(2))),
      kv('Voids', `${r.voids.length} / ${r.voidAmt}`),
      kv('Cancel after kitchen', `${r.cancelAfter} / ${r.cancelAfterAmt}`),
      { t: '-'.repeat(cols) },
      ...r.top.map((d) => kv(`${d.qty} x ${d.name}`, String(d.amt))),
    ].map((x) => ({ ...x, t: x.t.replace(/₹/g, 'Rs.') }));
    try {
      const bytes = escposBytes(rows);
      if (p.mode === 'rawbt') printRawBT(bytes);
      else await printSerial(bytes);
    } catch (e) {
      toast(friendlyError(e), 'error');
    }
  }

  return (
    <div>
      <PageHead title="Day end" sub={t('Closing report: sales, GST, payment modes, voids and top dishes.')}>
        {isOwner && branches.length > 1 && (
          <div className="seg">
            <button className={scope === 'this' ? 'on' : ''} onClick={() => setScope('this')}>{hotel.branchName || t('This branch')}</button>
            <button className={scope === 'all' ? 'on' : ''} onClick={() => setScope('all')}>{t('All branches')}</button>
          </div>
        )}
        <input type="date" value={day} max={todayISO()} onChange={(e) => setDay(e.target.value)} />
        {r && <button className="btn btn-primary" onClick={print}>🖨 {t('Print')}</button>}
      </PageHead>
      {error && <div className="alert alert-error">{error}</div>}
      {!r && !error && <Loader />}
      {r && r.paid.length === 0 && r.voids.length === 0 && <Empty icon="📅" title="No bills on this day" />}
      {r && (r.paid.length > 0 || r.voids.length > 0) && (
        <>
          <div className="stats">
            <div className="stat stat-accent"><span>{t('Net sales')}</span><strong>{rupee(r.net)}</strong><small>{r.paid.length} {t('bills')} · {t('avg')} {rupee(r.avg)}</small></div>
            {Object.entries(r.pay).map(([m, v]) => (
              <div key={m} className="stat"><span>{t(m)}</span><strong>{rupee(v)}</strong></div>
            ))}
          </div>
          <div className="grid-2">
            <div className="card print-area day-end">
              <div className="de-head">
                <b>{hotel.name}</b>
                <div>{scope === 'all' ? t('All branches') : hotel.branchName} · {t('Day end')} · {new Date(`${day}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' })}</div>
                <div className="muted small">{t('Printed')} {new Date().toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })} · {me.name}</div>
              </div>
              <table className="de-table">
                <tbody>
                  <tr><td>{t('Bills')}</td><td>{r.paid.length}</td></tr>
                  <tr><td>{t('Bill numbers')}</td><td>{r.first || '—'} → {r.last || '—'}</td></tr>
                  <tr><td>{t('Gross sales')}</td><td>{rupee(r.gross)}</td></tr>
                  <tr><td>{t('Discount')}</td><td>− {rupee(r.discount)}</td></tr>
                  {tax && <tr><td>{t('Taxable value')}</td><td>{rupee(r.taxable)}</td></tr>}
                  {tax && <tr><td>CGST</td><td>{rupee(r.cgst)}</td></tr>}
                  {tax && <tr><td>SGST</td><td>{rupee(r.sgst)}</td></tr>}
                  <tr><td>{t('Round off')}</td><td>{r.roundOff}</td></tr>
                  <tr className="de-total"><td>{t('Net sales')}</td><td>{rupee(r.net)}</td></tr>
                  {Object.entries(r.pay).map(([m, v]) => <tr key={m}><td>· {t(m)}</td><td>{rupee(v)}</td></tr>)}
                  <tr><td>{t('Void bills')}</td><td>{r.voids.length} · {rupee(r.voidAmt)}</td></tr>
                  <tr><td>{t('Cancelled after kitchen')}</td><td>{r.cancelAfter} · {rupee(r.cancelAfterAmt)}</td></tr>
                </tbody>
              </table>
              <h4>{t('Top dishes')}</h4>
              <table className="de-table">
                <tbody>
                  {r.top.map((d) => <tr key={d.name}><td>{d.qty} × {d.name}</td><td>{rupee(d.amt)}</td></tr>)}
                </tbody>
              </table>
            </div>
            <div className="stack">
              <section className="card">
                <h3>{t('Sales by hour')}</h3>
                <div className="hour-bars">
                  {r.hours.map(([h, v]) => (
                    <div key={h} className="hour-bar" title={rupee(v)}>
                      <span style={{ height: `${Math.max(4, (v / maxHour) * 100)}%` }} />
                      <small>{h % 12 || 12}{h < 12 ? 'a' : 'p'}</small>
                    </div>
                  ))}
                </div>
              </section>
              <section className="card">
                <h3>{t('By category')}</h3>
                {r.byCat.map(([c, v]) => <div key={c} className="row between de-row"><span>{c}</span><b>{rupee(v)}</b></div>)}
              </section>
              <section className="card">
                <h3>{t('By waiter')}</h3>
                {r.byWaiter.map(([w, v]) => <div key={w} className="row between de-row"><span>{w}</span><b>{rupee(v)}</b></div>)}
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
