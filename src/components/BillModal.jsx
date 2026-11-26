// Bill of one table: edit items (with reason), add items at the counter (water bottle…),
// discount within the limit, GST split, bill number, print (58/80 mm, A4, Bluetooth) and payment.
import { useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { Modal, useOnline } from './ui.jsx';
import Receipt, { PrinterSetup } from './Receipt.jsx';
import ReasonModal from './ReasonModal.jsx';
import { useActingWaiter } from './WaiterPicker.jsx';
import { cancelItem, getCustomer, logAudit, markPrinted, moveItems, placeOrder, saveBill } from '../services/api.js';
import { CANCEL_REASONS, DISCOUNT_REASONS, can, computeBill, maxDiscountPct, printPrefs, printReceipt, whatsappBillUrl } from '../billing.js';
import { selectMenu } from '../store/selectors.js';
import { friendlyError, matchDish, rupee } from '../services/utils.js';
import { toast } from '../store/index.js';
import { useT, useLang, localName } from '../i18n.js';

const nextFrame = () => new Promise((r) => setTimeout(r, 80));

export default function BillModal({ table: tableIn, orders, onClose }) {
  const t = useT();
  const hotel = useSelector((s) => s.data.hotel);
  const profile = useSelector((s) => s.auth.profile);
  const table = useSelector((s) => s.data.tables.find((x) => x.id === tableIn.id)) || tableIn;
  const openBill = useSelector((s) => s.data.bills.find((b) => b.id === table.billId && b.status === 'unpaid')) || null;
  const acting = useActingWaiter();
  const online = useOnline();
  const actor = acting?.name || profile.name;

  const mayEdit = can(hotel, profile, 'edit');
  const mayCancelCooked = can(hotel, profile, 'cancelCooked');
  const mayDiscount = can(hotel, profile, 'discount');
  const maxPct = maxDiscountPct(hotel, profile);

  const [discount, setDiscount] = useState({ type: 'amt', value: openBill?.discount || 0 });
  const [discReason, setDiscReason] = useState(openBill?.discountReason || '');
  const [payment, setPayment] = useState('Cash');
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(null); // reason modal
  const [adding, setAdding] = useState(false);
  const [printer, setPrinter] = useState(false);
  const [printing, setPrinting] = useState(null); // bill shown in the print area while printing
  const [editMode, setEditMode] = useState(false);
  const [moving, setMoving] = useState(false);
  const [cust, setCust] = useState({ phone: openBill?.customer?.phone || '', name: openBill?.customer?.name || '' });
  const [custInfo, setCustInfo] = useState(null);
  const [parts, setParts] = useState({ Cash: '', UPI: '', Card: '' });
  const [persons, setPersons] = useState(1);

  const calc = useMemo(() => computeBill(orders, hotel, discount), [orders, hotel, discount]);
  const prefs = printPrefs(hotel);
  const overLimit = calc.discount > 0 && (calc.discount / (calc.subtotal || 1)) * 100 > maxPct + 0.001;
  const needReason = calc.discount > 0 && !discReason;
  const changedAfterPrint = openBill && openBill.sig !== calc.sig && (openBill.printCount || 0) > 0;
  const stillCooking = orders.some((o) => o.items.some((i) => ['new', 'cooking', 'delayed'].includes(i.status)));
  const phoneOk = !cust.phone || /^[6-9]\d{9}$/.test(cust.phone);
  const partsSum = Object.values(parts).reduce((a, v) => a + (Number(v) || 0), 0);
  const splitOk = payment !== 'Split' || Math.abs(partsSum - calc.total) < 0.5;
  const blocked = overLimit || needReason || calc.lines.length === 0 || !phoneOk || !online;
  const customer = hotel.features.crm && cust.phone && phoneOk ? cust : null;
  const payObj = () =>
    payment === 'Split'
      ? { method: 'Split', parts: Object.entries(parts).filter(([, v]) => Number(v) > 0).map(([m, v]) => ({ method: m, amount: Number(v) })) }
      : { method: payment };

  async function lookup(phone) {
    if (!/^[6-9]\d{9}$/.test(phone)) return setCustInfo(null);
    try {
      const c = await getCustomer(phone);
      setCustInfo(c);
      if (c?.name && !cust.name) setCust((x) => ({ ...x, name: c.name }));
    } catch {
      setCustInfo(null);
    }
  }

  const preview = {
    ...calc,
    billNo: openBill?.billNo,
    tableName: table.name,
    createdAt: openBill?.createdAt || Date.now(),
  };

  /* ---------- edit lines ---------- */
  function askReduce(line, all) {
    // take from the newest order first
    const parts = [...line.parts].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
    const cooked = parts.some((p) => !['new', 'delayed'].includes(p.status) && !p.direct);
    if (cooked && !mayCancelCooked) {
      toast(t('This item already went to the kitchen. Ask the admin / biller to remove it.'), 'warn', 6000);
      return;
    }
    setAsk({
      title: all ? t('Remove {x}', { x: line.name }) : t('Reduce {x}', { x: line.name }),
      text: cooked ? t('The kitchen already made this. It will show in the owner’s report as “cancelled after kitchen”.') : '',
      maxQty: all ? 1 : line.qty,
      reasons: CANCEL_REASONS,
      okLabel: all ? 'Remove' : 'Reduce',
      onConfirm: async ({ reason, qty }) => {
        let left = all ? line.qty : qty;
        try {
          for (const p of parts) {
            if (left <= 0) break;
            const n = Math.min(left, p.qty);
            await cancelItem(p.orderId, p.itemKey, { qty: n, reason, actor });
            left -= n;
          }
          toast(t('Bill updated'), 'success');
        } catch (e) {
          toast(friendlyError(e), 'error');
          throw e;
        }
      },
    });
  }

  async function addItems(items) {
    try {
      await placeOrder({ table, items, note: t('Added at bill'), waiter: { id: acting?.id || profile.uid, name: actor }, source: 'bill' });
      if (openBill) logAudit('addAtBill', { billId: openBill.id, billNo: openBill.billNo, tableName: table.name, item: items.map((i) => `${i.qty}× ${i.name}`).join(', '), amount: items.reduce((s, i) => s + i.price * i.qty, 0), actor });
      const kitchen = items.filter((i) => !i.direct).length;
      toast(kitchen ? t('Added · sent to kitchen') : t('Added to bill'), 'success');
    } catch (e) {
      toast(friendlyError(e), 'error');
    }
  }

  /* ---------- print & pay ---------- */
  async function doPrint(billForPrint, saved) {
    const copy = (saved.printCount || 0) >= 1 && billForPrint.payment?.method ? 'DUPLICATE' : '';
    setPrinting({ bill: billForPrint, copy });
    await nextFrame();
    try {
      await printReceipt(billForPrint, hotel, { copy });
      await markPrinted({ ...saved, ...billForPrint });
    } catch (e) {
      toast(friendlyError(e), 'error', 6000);
    }
    setPrinting(null);
  }

  async function print() {
    if (blocked) return;
    setBusy(true);
    try {
      const res = await saveBill({ table, orders, calc, discountReason: discReason, actor, customer });
      await doPrint({ ...preview, billNo: res.billNo }, { id: res.id, printCount: openBill?.printCount || 0, tableName: table.name, total: calc.total, billNo: res.billNo });
    } catch (e) {
      toast(friendlyError(e), 'error', 6000);
    }
    setBusy(false);
  }

  async function settle(alsoPrint) {
    if (blocked) return;
    if (!splitOk) return toast(t('Split amounts must add up to {x}', { x: rupee(calc.total) }), 'error');
    if (stillCooking && !confirm(t('Some items are still in the kitchen. Close the table anyway?'))) return;
    setBusy(true);
    try {
      const pay = payObj();
      const res = await saveBill({ table, orders, calc, discountReason: discReason, payment: pay, actor, customer });
      toast(t('{x} closed · {y}', { x: table.name, y: `${rupee(calc.total)} · ${t(payment)} · ${res.billNo}` }), 'success', 5000);
      if (alsoPrint === 'wa' && customer) window.open(whatsappBillUrl({ ...preview, billNo: res.billNo, payment: pay, paidAt: Date.now() }, hotel, customer.phone), '_blank');
      else if (alsoPrint) await doPrint({ ...preview, billNo: res.billNo, payment: pay, paidAt: Date.now() }, { id: res.id, printCount: openBill?.printCount || 0, tableName: table.name, total: calc.total, billNo: res.billNo });
      onClose(true);
    } catch (e) {
      toast(friendlyError(e), 'error', 6000);
      setBusy(false);
    }
  }

  return (
    <Modal
      wide
      title={`${t('Bill')} · ${table.name}${openBill ? ` · ${openBill.billNo}` : ''}`}
      onClose={() => onClose(false)}
      footer={
        <>
          <button className="btn mr-auto" onClick={print} disabled={busy || blocked}>🖨 {openBill ? t('Print again') : t('Print bill')}</button>
          <button className="btn btn-primary" onClick={() => settle(false)} disabled={busy || blocked}>
            {busy ? t('Saving…') : t('Paid {total} · Close table', { total: rupee(calc.total) })}
          </button>
        </>
      }
    >
      <div className="bill-layout">
        <div className="bill-left">
          {!online && <div className="alert alert-error">📶 {t('No internet. Bill numbers must stay unique, so billing waits for the internet. Write a paper bill if urgent and enter it later.')}</div>}
          {changedAfterPrint && (
            <div className="alert alert-warn">⚠ {t('Bill changed after it was printed. Print again – the change is saved in the owner’s report.')}</div>
          )}
          <div className="row between">
            <h4 className="m0">{t('Items')}</h4>
            <div className="row gap-sm">
              {mayEdit && <button className={`btn btn-sm ${editMode ? 'btn-dark' : ''}`} onClick={() => setEditMode(!editMode)}>✎ {editMode ? t('Done') : t('Edit')}</button>}
              <button className="btn btn-sm" onClick={() => setMoving(true)}>↔ {t('Move / split')}</button>
              <button className="btn btn-sm btn-primary" onClick={() => setAdding(true)}>+ {t('Add item')}</button>
            </div>
          </div>
          <ul className="bill-lines">
            {calc.rawLines.map((l) => (
              <li key={l.k}>
                <span className="grow">{l.name} <span className="muted small">× {rupee(l.price)}</span></span>
                {editMode ? (
                  <span className="qty-ctrl">
                    <button onClick={() => askReduce(l, false)} aria-label="less">−</button>
                    <b>{l.qty}</b>
                    <button onClick={() => addItems([{ key: Math.random().toString(36).slice(2, 10), dishId: l.dishId, name: l.name, price: l.price, qty: 1, veg: false, direct: true }])} aria-label="more">+</button>
                    <button className="del" onClick={() => askReduce(l, true)} aria-label="remove">🗑</button>
                  </span>
                ) : (
                  <b>{l.qty}</b>
                )}
                <span className="amt">{rupee(l.price * l.qty)}</span>
              </li>
            ))}
          </ul>
          {editMode && <p className="muted small">{t('“+” adds one more straight to the bill (no kitchen ticket). Use “Add item” to send food to the kitchen.')}</p>}

          {mayDiscount ? (
            <div className="form form-2 discount-box">
              <label>
                {t('Discount')} {maxPct < 100 && <span className="muted small">({t('max {n}%', { n: maxPct })})</span>}
                <div className="row gap-sm">
                  <input type="number" min="0" value={discount.value} onChange={(e) => setDiscount({ ...discount, value: e.target.value })} />
                  <div className="seg">
                    {[['amt', '₹'], ['pct', '%']].map(([k, l]) => (
                      <button key={k} type="button" className={discount.type === k ? 'on' : ''} onClick={() => setDiscount({ ...discount, type: k })}>{l}</button>
                    ))}
                  </div>
                </div>
              </label>
              <label>
                {t('Discount reason')}
                <select value={discReason} onChange={(e) => setDiscReason(e.target.value)} disabled={!calc.discount}>
                  <option value="">—</option>
                  {DISCOUNT_REASONS.map((r) => <option key={r} value={r}>{t(r)}</option>)}
                </select>
              </label>
              {overLimit && <div className="alert alert-error span-2">{t('Discount is more than {n}%. Ask the admin.', { n: maxPct })}</div>}
              {!overLimit && needReason && <div className="alert alert-warn span-2">{t('Choose a discount reason.')}</div>}
            </div>
          ) : (
            openBill?.discount > 0 && <p className="muted small">{t('Discount')}: {rupee(openBill.discount)}</p>
          )}

          {hotel.features.crm && <div className="form form-2 cust-box">
            <label>
              📱 {t('Customer mobile')} <span className="muted small">({t('optional')})</span>
              <input inputMode="numeric" maxLength={10} value={cust.phone} placeholder="98xxxxxxxx"
                onChange={(e) => { const v = e.target.value.replace(/\D/g, '').slice(0, 10); setCust({ ...cust, phone: v }); if (v.length === 10) lookup(v); else setCustInfo(null); }} />
            </label>
            <label>{t('Name')}<input value={cust.name} onChange={(e) => setCust({ ...cust, name: e.target.value })} /></label>
            {!phoneOk && <div className="alert alert-warn span-2">{t('Enter a 10-digit mobile number.')}</div>}
            {custInfo && <div className="span-2 small cust-info">⭐ {t('Visit #{n}', { n: (custInfo.visits || 0) + 1 })} · {t('spent {x} so far', { x: rupee(custInfo.spent || 0) })}</div>}
          </div>}

          <label className="block-label">
            {t('Payment')}
            <div className="seg seg-full">
              {['Cash', 'UPI', 'Card', 'Split'].map((p) => (
                <button type="button" key={p} className={payment === p ? 'on' : ''} onClick={() => setPayment(p)}>{t(p)}</button>
              ))}
            </div>
          </label>
          {payment === 'Split' && (
            <div className="form split-pay">
              {['Cash', 'UPI', 'Card'].map((m) => (
                <label key={m} className="inline">{t(m)} ₹<input type="number" min="0" value={parts[m]} onChange={(e) => setParts({ ...parts, [m]: e.target.value })} /></label>
              ))}
              <div className={`small ${splitOk ? 'text-ok' : 'text-danger'}`}>{rupee(partsSum)} / {rupee(calc.total)} {splitOk ? '✓' : `· ${t('left')} ${rupee(calc.total - partsSum)}`}</div>
            </div>
          )}
          <div className="row gap-sm per-person">
            <span className="small muted">{t('Per person')}</span>
            <button className="btn btn-sm" onClick={() => setPersons(Math.max(1, persons - 1))}>−</button>
            <b>{persons}</b>
            <button className="btn btn-sm" onClick={() => setPersons(persons + 1)}>+</button>
            {persons > 1 && <b>= {rupee(Math.ceil(calc.total / persons))} {t('each')}</b>}
          </div>
          <div className="row gap-sm wrap">
            <button className="btn btn-sm" onClick={() => settle(true)} disabled={busy || blocked}>✓ {t('Paid + print receipt')}</button>
            {customer && <button className="btn btn-sm btn-wa" onClick={() => settle('wa')} disabled={busy || blocked}>✓ {t('Paid + WhatsApp bill')}</button>}
            {hotel.upi && payment !== 'Cash' && (
              <a className="btn btn-sm" href={`upi://pay?pa=${encodeURIComponent(hotel.upi)}&pn=${encodeURIComponent(hotel.name)}&am=${payment === 'Split' ? Number(parts.UPI) || calc.total : calc.total}&cu=INR`}>
                📱 {t('Open UPI app')}
              </a>
            )}
            <button className="btn btn-sm btn-ghost" onClick={() => setPrinter(true)}>⚙ {t('Printer')}: {prefs.width === 'a4' ? 'A4' : `${prefs.width} mm`}</button>
          </div>
        </div>

        <div className="bill-right">
          <div className={printing ? '' : 'print-area'}>
            <Receipt bill={preview} hotel={hotel} width={prefs.width} draft={!openBill} />
          </div>
        </div>
      </div>
      {printing && (
        <div className="print-area print-only">
          <Receipt bill={printing.bill} hotel={hotel} width={prefs.width} copy={printing.copy} />
        </div>
      )}

      {ask && <ReasonModal {...ask} onClose={() => setAsk(null)} />}
      {moving && <MoveModal table={table} orders={orders} actor={actor} onClose={(done) => { setMoving(false); if (done) onClose(false); }} />}
      {adding && <AddItemModal onClose={() => setAdding(false)} onAdd={addItems} />}
      {printer && <PrinterSetup hotel={hotel} onClose={() => setPrinter(false)} />}
    </Modal>
  );
}

/** Pick dishes to add at the counter. Packaged items (water, cold drink) skip the kitchen. */
function AddItemModal({ onClose, onAdd }) {
  const t = useT();
  const lang = useLang();
  const menu = useSelector(selectMenu);
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState({}); // dishId -> { qty, kitchen }
  const list = menu.filter((d) => matchDish(d, q) || (d.category || '').toLowerCase().includes(q.toLowerCase()));
  // packaged / quick items first
  list.sort((a, b) => (b.direct ? 1 : 0) - (a.direct ? 1 : 0));
  const count = Object.values(picked).reduce((s, x) => s + x.qty, 0);

  function bump(d, n) {
    const cur = picked[d.id] || { qty: 0, kitchen: !d.direct };
    const qty = Math.max(0, cur.qty + n);
    const next = { ...picked, [d.id]: { ...cur, qty } };
    if (!qty) delete next[d.id];
    setPicked(next);
  }

  async function add() {
    const items = Object.entries(picked).map(([id, x]) => {
      const d = menu.find((m) => m.id === id);
      return { key: Math.random().toString(36).slice(2, 10), dishId: d.id, name: d.name, price: Number(d.price), veg: !!d.veg, qty: x.qty, direct: !x.kitchen };
    });
    await onAdd(items);
    onClose();
  }

  return (
    <Modal
      title="Add item"
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>{t('Back')}</button>
          <button className="btn btn-primary" disabled={!count} onClick={add}>+ {t('Add {n} items', { n: count })}</button>
        </>
      }
    >
      <input className="search block" autoFocus placeholder={t('Search dish…')} value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="add-list">
        {list.map((d) => {
          const p = picked[d.id];
          return (
            <li key={d.id} className={d.isAvailable ? '' : 'is-off'}>
              <div className="grow">
                <b>{localName(d, lang)}</b> <span className="muted small">{rupee(d.price)}</span>
                {d.direct && <span className="tag-direct">{t('no kitchen')}</span>}
                {p && (
                  <label className="small kitchen-toggle">
                    <input type="checkbox" checked={p.kitchen} onChange={(e) => setPicked({ ...picked, [d.id]: { ...p, kitchen: e.target.checked } })} /> {t('Send to kitchen')}
                  </label>
                )}
              </div>
              {d.isAvailable ? (
                <span className="qty-ctrl">
                  {p && <button onClick={() => bump(d, -1)}>−</button>}
                  {p && <b>{p.qty}</b>}
                  <button onClick={() => bump(d, 1)}>+</button>
                </span>
              ) : (
                <span className="muted small">{t('Not available')}</span>
              )}
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}

/** Move some or all items to another table: transfer, merge or split the bill. */
function MoveModal({ table, orders, actor, onClose }) {
  const t = useT();
  const tables = useSelector((s) => s.data.tables);
  const allOrders = useSelector((s) => s.data.orders);
  const busyIds = useMemo(() => new Set(allOrders.filter((o) => !['closed', 'cancelled'].includes(o.status)).map((o) => o.tableId)), [allOrders]);
  const items = orders.flatMap((o) => o.items.filter((i) => !['cancelled', 'moved', 'unavailable'].includes(i.status)).map((i) => ({ ...i, orderId: o.id })));
  const [pick, setPick] = useState(() => Object.fromEntries(items.map((i) => [i.orderId + '|' + i.key, i.qty])));
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const chosen = items.filter((i) => pick[i.orderId + '|' + i.key] > 0);
  const others = [...tables].filter((x) => x.id !== table.id).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));

  async function go() {
    setBusy(true);
    try {
      const target = tables.find((x) => x.id === to);
      await moveItems({ fromTable: table, orders, picks: chosen.map((i) => ({ orderId: i.orderId, itemKey: i.key, qty: pick[i.orderId + '|' + i.key] })), toTable: target, actor });
      toast(t('Moved to {x}', { x: target.name }), 'success');
      onClose(true);
    } catch (e) {
      toast(friendlyError(e), 'error');
      setBusy(false);
    }
  }

  return (
    <Modal
      title={t('Move / split') + ' · ' + table.name}
      onClose={() => onClose(false)}
      footer={
        <>
          <button className="btn" onClick={() => onClose(false)}>{t('Back')}</button>
          <button className="btn btn-primary" disabled={busy || !to || !chosen.length} onClick={go}>↔ {t('Move')}</button>
        </>
      }
    >
      <p className="muted small">{t('All items = table transfer. Some items to an empty table = split bill. To a busy table = merge.')}</p>
      <ul className="add-list">
        {items.map((i) => {
          const k = i.orderId + '|' + i.key;
          return (
            <li key={k}>
              <span className="grow">{i.name} <span className="muted small">{rupee(i.price)}</span></span>
              <span className="qty-ctrl">
                <button onClick={() => setPick({ ...pick, [k]: Math.max(0, pick[k] - 1) })}>−</button>
                <b>{pick[k]}</b>
                <button onClick={() => setPick({ ...pick, [k]: Math.min(i.qty, pick[k] + 1) })}>+</button>
              </span>
            </li>
          );
        })}
      </ul>
      <label className="block-label">
        {t('Move to table')}
        <select value={to} onChange={(e) => setTo(e.target.value)}>
          <option value="">—</option>
          {others.map((x) => <option key={x.id} value={x.id}>{x.name}{x.area ? ` · ${x.area}` : ''} {busyIds.has(x.id) ? `(${t('busy – merge')})` : `(${t('free')})`}</option>)}
        </select>
      </label>
    </Modal>
  );
}
