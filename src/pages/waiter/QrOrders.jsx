// Orders sent by guests from the table QR. A waiter checks and sends them to the kitchen.
import { useState } from 'react';
import { useSelector } from 'react-redux';
import { Empty, Modal, PageHead, VegMark } from '../../components/ui.jsx';
import { useActingWaiter, WaiterPickerModal } from '../../components/WaiterPicker.jsx';
import { selectMenu } from '../../store/selectors.js';
import { acceptGuestOrder, markGuestRequestDone, rejectGuestOrder } from '../../services/api.js';
import { friendlyError, matchDish, rupee, timeAgo } from '../../services/utils.js';
import { toast } from '../../store/index.js';
import { useT, useLang, localName } from '../../i18n.js';

export default function QrOrders() {
  const guestOrders = useSelector((s) => s.data.guestOrders);
  const menu = useSelector(selectMenu);
  const tables = useSelector((s) => s.data.tables);
  const t = useT();
  const lang = useLang();
  const waiter = useActingWaiter();
  const [busy, setBusy] = useState('');
  const [reject, setReject] = useState(null);
  const [pick, setPick] = useState(false);
  const [edit, setEdit] = useState(null);

  const requests = guestOrders.filter((g) => g.kind === 'request').sort((a, b) => a.createdAt - b.createdAt);
  const list = guestOrders.filter((g) => g.kind !== 'request').sort((a, b) => a.createdAt - b.createdAt);
  // Several phones at one table: show their orders together so repeats are easy to spot.
  const groups = [];
  for (const g of list) {
    let grp = groups.find((x) => x.tableId === g.tableId);
    if (!grp) groups.push((grp = { tableId: g.tableId, tableName: g.tableName, orders: [] }));
    grp.orders.push(g);
  }

  async function accept(g, changes = {}, quiet = false) {
    if (!waiter) return setPick(true), false;
    setBusy(g.id);
    try {
      const skipped = await acceptGuestOrder(g, { menu, tables, waiter, ...changes });
      if (!quiet || skipped.length)
        toast(
          skipped.length ? `Sent to kitchen. Not available (removed): ${skipped.join(', ')} — tell the guest.` : `${g.tableName}: order sent to kitchen`,
          skipped.length ? 'warn' : 'success',
          7000
        );
      setBusy('');
      return true;
    } catch (e) {
      toast(friendlyError(e), 'error', 7000);
      setBusy('');
      return false;
    }
  }
  async function acceptAll(grp) {
    if (!waiter) return setPick(true);
    let ok = 0;
    for (const g of grp.orders) if (await accept(g, {}, true)) ok++;
    if (ok) toast(t('{t}: {n} order(s) sent to kitchen', { t: grp.tableName, n: ok }), 'success', 6000);
  }

  const card = (g, repeats) => {
    const total = g.items.reduce((s, i) => s + (menu.find((d) => d.id === i.dishId)?.price ?? i.price) * i.qty, 0);
    return (
      <div key={g.id} className="card order-card qr-order">
        <div className="row between">
          <div>
            <strong className="order-table">{g.tableName}</strong>
            <span className="muted small"> · {timeAgo(g.createdAt)}{g.guestName ? ` · ${g.guestName}` : ''}</span>
          </div>
          <span className="badge badge-new">📱 QR</span>
        </div>
        <ul className="order-items">
          {g.items.map((i, idx) => {
            const d = menu.find((x) => x.id === i.dishId);
            const na = !d || !d.isAvailable;
            return (
              <li key={idx} className={`oi ${na ? 'oi-unavailable' : ''}`}>
                <div className="row between">
                  <span><b>{i.qty}×</b> <VegMark veg={i.veg} /> {localName(d || i, lang)}</span>
                  {na ? <span className="badge badge-unavailable">{t('Not available')}</span> : <span className="muted small">{rupee((d?.price ?? i.price) * i.qty)}</span>}
                </div>
                {repeats?.has(i.dishId) && <div className="qr-repeat">⚠ {t('Also in another order from this table – ask if they want both')}</div>}
                {i.note && <div className="oi-note">✎ {i.note}</div>}
              </li>
            );
          })}
        </ul>
        {g.note && <div className="oi-note">{t('Guest note')}: {g.note}</div>}
        <div className="row between order-foot">
          <b>{rupee(total)}</b>
          <div className="row gap-sm">
            <button className="btn btn-sm btn-danger-soft" onClick={() => setReject(g)}>{t('Reject')}</button>
            <button className="btn btn-sm" onClick={() => setEdit(g)}>✎ {t('Edit')}</button>
            <button className="btn btn-sm btn-success" disabled={busy === g.id} onClick={() => accept(g)}>
              {busy === g.id ? t('Sending…') : t('✓ Confirm & send to kitchen')}
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div>
      <PageHead title="QR orders" sub="Orders guests placed by scanning the table QR. Check with the table, then send to kitchen." />
      {requests.length > 0 && (
        <div className="guest-requests">
          {requests.map((r) => (
            <div key={r.id} className="guest-req">
              <span className="guest-req-ic">🙋</span>
              <div className="grow">
                <b>{r.tableName}</b> <span className="muted small">· {timeAgo(r.createdAt)}</span>
                <div className="guest-req-msg">{r.note || t('Please come to the table')}</div>
              </div>
              <button className="btn btn-sm btn-success" onClick={() => (waiter ? markGuestRequestDone(r.id, waiter).catch((e) => toast(friendlyError(e), 'error')) : setPick(true))}>
                ✓ {t('Done')}
              </button>
            </div>
          ))}
        </div>
      )}
      {list.length === 0 ? (
        requests.length === 0 && <Empty icon="📱" title="No new QR orders">New orders appear here with a sound.</Empty>
      ) : (
        <div className="qr-groups">
          {groups.map((grp) => {
            if (grp.orders.length === 1) return <div key={grp.tableId} className="orders-grid">{card(grp.orders[0])}</div>;
            // dishes ordered from 2+ phones at the same table
            const seen = {};
            grp.orders.forEach((g) => new Set(g.items.map((i) => i.dishId)).forEach((id) => (seen[id] = (seen[id] || 0) + 1)));
            const repeats = new Set(Object.keys(seen).filter((id) => seen[id] > 1));
            return (
              <div key={grp.tableId} className="qr-group">
                <div className="qr-group-head">
                  <div>
                    <b>{t('{t} · {n} orders from guests', { t: grp.tableName, n: grp.orders.length })}</b>
                    <div className="small">{repeats.size ? t('⚠ Same dish ordered twice – check with the table for repeats') : t('Different phones at the same table – check with the table')}</div>
                  </div>
                  <button className="btn btn-sm btn-success" disabled={!!busy} onClick={() => acceptAll(grp)}>{t('✓ Confirm all {n}', { n: grp.orders.length })}</button>
                </div>
                <div className="orders-grid">{grp.orders.map((g) => card(g, repeats))}</div>
              </div>
            );
          })}
        </div>
      )}
      {edit && (
        <EditQrModal
          g={edit}
          busy={busy === edit.id}
          onClose={() => setEdit(null)}
          onConfirm={async (editedItems, note) => {
            await accept(edit, { editedItems, note });
            setEdit(null);
          }}
        />
      )}
      {reject && <RejectModal g={reject} waiter={waiter} onClose={() => setReject(null)} />}
      {pick && <WaiterPickerModal onClose={() => setPick(false)} />}
    </div>
  );
}

function RejectModal({ g, waiter, onClose }) {
  const t = useT();
  const [reason, setReason] = useState('');
  const quick = ['Please call the waiter', 'Kitchen closed', 'Wrong table', 'Duplicate order'];
  return (
    <Modal
      title={`${t('Reject order')} · ${g.tableName}`}
      onClose={onClose}
      footer={
        <button
          className="btn btn-danger btn-block"
          onClick={() =>
            rejectGuestOrder(g.id, reason, waiter)
              .then(() => (toast('Order rejected; guest sees your message', 'success'), onClose()))
              .catch((e) => toast(friendlyError(e), 'error'))
          }
        >
          {t('Reject order')}
        </button>
      }
    >
      <p className="muted small">{t('The guest sees this message on their phone.')}</p>
      <div className="chips">
        {quick.map((q) => (
          <button key={q} className={`chip ${reason === t(q) ? 'on' : ''}`} onClick={() => setReason(t(q))}>{t(q)}</button>
        ))}
      </div>
      <input className="full" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t('Reason…')} />
    </Modal>
  );
}

/** Waiter changes the QR order with the guest before confirming: qty, remove, add dishes, notes. */
function EditQrModal({ g, busy, onClose, onConfirm }) {
  const t = useT();
  const lang = useLang();
  const menu = useSelector(selectMenu);
  const [items, setItems] = useState(() => g.items.map((i, n) => ({ ...i, k: `g${n}` })));
  const [note, setNote] = useState(g.note || '');
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const dish = (id) => menu.find((d) => d.id === id);
  const setQty = (k, qty) => setItems(items.map((i) => (i.k === k ? { ...i, qty: Math.max(0, Math.min(50, qty)) } : i)).filter((i) => i.qty > 0));
  const add = (d) => {
    const ex = items.find((i) => i.dishId === d.id && !i.note);
    if (ex) setQty(ex.k, ex.qty + 1);
    else setItems([...items, { k: Math.random().toString(36).slice(2, 8), dishId: d.id, name: d.name, price: d.price, veg: d.veg, qty: 1, note: '' }]);
  };
  const live = items.filter((i) => dish(i.dishId)?.isAvailable);
  const total = live.reduce((s, i) => s + Number(dish(i.dishId)?.price || 0) * i.qty, 0);
  const results = q ? menu.filter((d) => d.isAvailable && matchDish(d, q)).slice(0, 8) : [];

  return (
    <Modal
      title={`${t('Edit QR order')} · ${g.tableName}`}
      onClose={onClose}
      footer={
        <>
          <span className="mr-auto"><b>{rupee(total)}</b></span>
          <button className="btn" onClick={onClose}>{t('Back')}</button>
          <button className="btn btn-success" disabled={busy || live.length === 0} onClick={() => onConfirm(items.map(({ k, ...i }) => i), note.trim())}>
            {busy ? t('Sending…') : t('✓ Confirm & send to kitchen')}
          </button>
        </>
      }
    >
      <p className="muted small">{t('Change the order with the guest. The guest sees the final order on their phone.')}</p>
      <ul className="add-list">
        {items.map((i) => {
          const d = dish(i.dishId);
          const na = !d || !d.isAvailable;
          return (
            <li key={i.k} className={na ? 'is-off' : ''}>
              <div className="grow">
                <div><VegMark veg={i.veg} /> <b>{localName(d || i, lang)}</b> <span className="muted small">{rupee(d?.price ?? i.price)}</span></div>
                {na && <span className="badge badge-unavailable">{t('Not available')}</span>}
                <input className="note-input" value={i.note || ''} placeholder={t('Note (less spicy, no onion…)')} onChange={(e) => setItems(items.map((x) => (x.k === i.k ? { ...x, note: e.target.value } : x)))} />
              </div>
              <span className="qty-ctrl">
                <button onClick={() => setQty(i.k, i.qty - 1)} aria-label="less">−</button>
                <b>{i.qty}</b>
                <button disabled={na} onClick={() => setQty(i.k, i.qty + 1)} aria-label="more">+</button>
                <button className="del" onClick={() => setQty(i.k, 0)} aria-label="remove">🗑</button>
              </span>
            </li>
          );
        })}
      </ul>
      {!adding ? (
        <button className="btn btn-sm" style={{ marginTop: 10 }} onClick={() => setAdding(true)}>+ {t('Add dish')}</button>
      ) : (
        <div style={{ marginTop: 10 }}>
          <input className="search block" autoFocus placeholder={t('Search dish…')} value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="chips" style={{ marginTop: 8 }}>
            {results.map((d) => (
              <button key={d.id} className="chip" onClick={() => add(d)}>+ {localName(d, lang)} · {rupee(d.price)}</button>
            ))}
          </div>
        </div>
      )}
      <label className="block-label">
        {t('Guest note')}
        <input value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
    </Modal>
  );
}
