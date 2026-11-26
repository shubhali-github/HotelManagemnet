import { useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { Badge, Empty, Modal, PageHead, VegMark } from '../../components/ui.jsx';
import { itemExtras } from '../../components/OrderCard.jsx';
import { ackKitchenItem, setIngredientAvailable, updateAllItems, updateOrderItem } from '../../services/api.js';
import { fmtTime, friendlyError } from '../../services/utils.js';
import { toast } from '../../store/index.js';
import { useT } from '../../i18n.js';
import { useItemName } from '../../components/OrderCard.jsx';
import { escposBytes, kotRows, printBrowser, printPrefs, printRawBT, printSerial } from '../../billing.js';
import { PrinterSetup } from '../../components/Receipt.jsx';

/** Print a kitchen ticket on this device's printer. */
async function printKot(order, hotel, setSlip) {
  const p = printPrefs(hotel);
  if (p.mode === 'browser') {
    setSlip(order);
    await new Promise((r) => setTimeout(r, 80));
    printBrowser(p.width);
    setSlip(null);
    return;
  }
  const bytes = escposBytes(kotRows(order, { width: p.width === 'a4' ? '80' : p.width }));
  if (p.mode === 'rawbt') printRawBT(bytes);
  else await printSerial(bytes);
}
const readAuto = () => {
  try {
    return localStorage.getItem('hm-kot-auto') === '1';
  } catch {
    return false;
  }
};

const ACTIVE = ['new', 'cooking', 'delayed'];
/** A dish the waiter cancelled while the kitchen may be making it: stays in red until the cook taps OK. */
const needsAck = (i) =>
  i.status === 'cancelled' && !i.cookSeen && !i.direct && ['new', 'delayed', 'cooking'].includes(i.prevStatus) && Date.now() - (i.cancelledAt || 0) < 3 * 3600000;
const QUICK_MSG = {
  unavailable: ['Out of stock', 'Paneer finished', 'Mushroom finished', 'Gas problem', 'Suggest another dish'],
  delayed: ['Tandoor heating up', 'Large order in queue', 'Fresh preparation', 'Will send with next round'],
};

function useTick(ms = 30000) {
  const [, set] = useState(0);
  useEffect(() => {
    const t = setInterval(() => set((x) => x + 1), ms);
    return () => clearInterval(t);
  }, [ms]);
}

export default function Kitchen() {
  useTick();
  const t = useT();
  const nameOf = useItemName();
  const orders = useSelector((s) => s.data.orders);
  const [reply, setReply] = useState(null); // { order, item, type }
  const [view, setView] = useState('orders');
  const hotel = useSelector((s) => s.data.hotel);
  const [slip, setSlip] = useState(null);
  const [printer, setPrinter] = useState(false);
  const [auto, setAuto] = useState(readAuto);
  const printed = useRef(new Set());

  const active = useMemo(
    () =>
      orders
        .filter((o) => o.status !== 'closed' && (o.items.some(needsAck) || (o.status !== 'cancelled' && o.items.some((i) => ACTIVE.includes(i.status)))))
        .sort((a, b) => a.createdAt - b.createdAt),
    [orders]
  );

  // "Dish count": how many of each dish the kitchen must make right now
  const dishCount = useMemo(() => {
    const m = {};
    for (const o of active)
      for (const i of o.items)
        if (ACTIVE.includes(i.status)) {
          m[i.dishId] ||= { name: nameOf(i), veg: i.veg, qty: 0, tables: new Set(), cooking: 0 };
          m[i.dishId].qty += i.qty;
          if (i.status === 'cooking') m[i.dishId].cooking += i.qty;
          m[i.dishId].tables.add(o.tableName);
        }
    return Object.values(m).sort((a, b) => b.qty - a.qty);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, nameOf]);

  // Auto-print KOT for new orders (only with a direct USB/Bluetooth printer on Chrome PC – no dialog needed)
  useEffect(() => {
    // orders already on screen when auto is switched on are not printed again
    active.forEach((o) => printed.current.add(o.id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto]);
  useEffect(() => {
    if (!auto || printPrefs(hotel).mode !== 'serial') return;
    for (const o of active) {
      if (printed.current.has(o.id)) continue;
      printed.current.add(o.id);
      printKot(o, hotel, setSlip).catch(() => {});
    }
  }, [active, auto, hotel]);

  const readyCount = orders.flatMap((o) => o.items).filter((i) => i.status === 'ready').length;
  const run = (p) => p.catch((e) => toast(friendlyError(e), 'error'));

  return (
    <div>
      <PageHead
        title="Kitchen"
        sub={t('{o} order(s) · {p} plates to make · {r} waiting for pickup', { o: active.length, p: dishCount.reduce((s, d) => s + d.qty, 0), r: readyCount })}
      >
        <button className="btn btn-sm" onClick={() => setPrinter(true)}>🖨 KOT</button>
        <div className="seg">
          <button className={view === 'orders' ? 'on' : ''} onClick={() => setView('orders')}>{t('Orders')}</button>
          <button className={view === 'dishes' ? 'on' : ''} onClick={() => setView('dishes')}>{t('Dish count')}</button>
        </div>
      </PageHead>

      {view === 'dishes' ? (
        dishCount.length === 0 ? (
          <Empty icon="😌" title="Nothing to cook right now" />
        ) : (
          <div className="dish-count-grid">
            {dishCount.map((d) => (
              <div key={d.name} className="card count-card">
                <div className="count-num">{d.qty}</div>
                <div>
                  <div className="count-name"><VegMark veg={d.veg} /> {d.name}</div>
                  <div className="muted small">{[...d.tables].join(', ')}</div>
                  {d.cooking > 0 && <div className="small">🔥 {t('{n} on the stove', { n: d.cooking })}</div>}
                </div>
              </div>
            ))}
          </div>
        )
      ) : active.length === 0 ? (
        <Empty icon="👨‍🍳" title="No orders in the kitchen">New orders appear here instantly with a sound. Keep this screen open.</Empty>
      ) : (
        <div className="kds-grid">
          {active.map((o) => {
            const mins = Math.floor((Date.now() - o.createdAt) / 60000);
            return (
              <div key={o.id} className={`kds-card ${mins >= 25 ? 'late' : mins >= 15 ? 'warn' : ''}`}>
                <div className="kds-head">
                  <strong>{o.tableName}</strong>
                  <span>{fmtTime(o.createdAt)} · {mins} min</span>
                  <button className="icon-btn kot-print" title="Print KOT" onClick={() => printKot(o, hotel, setSlip).catch((e) => toast(friendlyError(e), 'error'))}>🖨</button>
                </div>
                <div className="kds-sub">{t('by')} {o.waiterName}{o.note ? ` · 📝 ${o.note}` : ''}</div>
                <ul className="kds-items">
                  {o.items.filter((i) => !i.direct).map((i) =>
                    needsAck(i) ? (
                      <li key={i.key} className="kds-item kds-cancel-alert">
                        <div className="row between">
                          <span className="kds-name"><s><b>{i.qty}×</b> {nameOf(i)}</s></span>
                          <b className="kds-cancel-tag">❌ {t('CANCELLED – stop')}</b>
                        </div>
                        <div className="small">{[i.cancelReason && t(i.cancelReason), i.cancelledBy].filter(Boolean).join(' · ')}</div>
                        <button className="btn btn-sm btn-danger" onClick={() => run(ackKitchenItem(o.id, i.key))}>{t('OK, stopped')}</button>
                      </li>
                    ) : (
                    <li key={i.key} className={`kds-item kds-${i.status} ${i.changed && !i.cookSeen && ACTIVE.includes(i.status) ? 'kds-changed' : ''}`}>
                      {i.changed && !i.cookSeen && ACTIVE.includes(i.status) && (
                        <div className="kds-changed-tag row between">
                          <b>✎ {t('CHANGED by waiter')}</b>
                          <button className="btn btn-xs" onClick={() => run(ackKitchenItem(o.id, i.key))}>{t('OK')}</button>
                        </div>
                      )}
                      <div className="row between">
                        <span className="kds-name"><b>{i.qty}×</b> <VegMark veg={i.veg} /> {nameOf(i)}</span>
                        <Badge status={i.status}>{i.status === 'delayed' ? `⏳ ${i.etaMin} ${t('min')}` : undefined}</Badge>
                      </div>
                      {itemExtras(i).length > 0 && <div className="kds-note">⚠ {itemExtras(i, t).join(' · ')}</div>}
                      {i.cookMsg && <div className="oi-cook">{t('You')}: {i.cookMsg}</div>}
                      {ACTIVE.includes(i.status) && (
                        <div className="kds-actions">
                          {i.status !== 'cooking' && (
                            <button className="btn btn-sm" onClick={() => run(updateOrderItem(o.id, i.key, { status: 'cooking' }))}>{t('🔥 Start')}</button>
                          )}
                          <button className="btn btn-sm btn-success" onClick={() => run(updateOrderItem(o.id, i.key, { status: 'ready' }))}>{t('✓ Ready')}</button>
                          <button className="btn btn-sm btn-warn-soft" onClick={() => setReply({ order: o, item: i, type: 'delayed' })}>{t('⏳ Time')}</button>
                          <button className="btn btn-sm btn-danger-soft" onClick={() => setReply({ order: o, item: i, type: 'unavailable' })}>{t('✕ N/A')}</button>
                        </div>
                      )}
                    </li>
                    )
                  )}
                </ul>
                {o.items.some((i) => ACTIVE.includes(i.status)) && (
                  <button className="btn btn-success btn-block" onClick={() => run(updateAllItems(o.id, ACTIVE, 'ready'))}>
                    {t('All ready for {t}', { t: o.tableName })}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {reply && <ReplyModal {...reply} onClose={() => setReply(null)} />}
    {slip && (
        <div className="print-area print-only kot-slip">
          <div className="kot-title">KOT · {slip.tableName}</div>
          <div>{fmtTime(slip.createdAt)} · {slip.waiterName}</div>
          <hr />
          {slip.items.filter((i) => ACTIVE.includes(i.status)).map((i) => (
            <div key={i.key} className="kot-line"><b>{i.qty} × {nameOf(i)}</b>{itemExtras(i).length > 0 && <div>* {itemExtras(i, t).join(', ')}</div>}</div>
          ))}
          {slip.note && <div>📝 {slip.note}</div>}
        </div>
      )}
      {printer && (
        <PrinterSetup hotel={hotel} onClose={() => setPrinter(false)}>
          <label className="feature-row">
            <div className="grow">
              <b>{t('Auto-print KOT for new orders')}</b>
              <div className="muted small">{t('Works with “Direct USB / Bluetooth – Chrome on PC”. Other modes: tap 🖨 on each order.')}</div>
            </div>
            <input type="checkbox" checked={auto} onChange={(e) => { setAuto(e.target.checked); try { localStorage.setItem('hm-kot-auto', e.target.checked ? '1' : '0'); } catch { /* ignore */ } }} />
          </label>
        </PrinterSetup>
      )}
    </div>
  );
}

/** Cook tells the waiter: "not available" or "will take X minutes" with a message. */
function ReplyModal({ order, item, type, onClose }) {
  const t = useT();
  const nameOf = useItemName();
  const dishes = useSelector((s) => s.data.dishes);
  const ingredients = useSelector((s) => s.data.ingredients);
  const [msg, setMsg] = useState('');
  const [eta, setEta] = useState(15);
  const [disableDish, setDisableDish] = useState(true);
  const [outIngs, setOutIngs] = useState([]); // ingredient ids the cook says are finished
  const isNA = type === 'unavailable';

  // Ingredients of this dish (e.g. Mushroom). Marking one finished turns off EVERY dish that uses it.
  const dish = dishes.find((d) => d.id === item.dishId);
  const myIngs = (dish?.ingredientIds || []).map((id) => ingredients.find((i) => i.id === id)).filter((i) => i && i.available !== false);
  const usedBy = (ingId) => dishes.filter((d) => (d.ingredientIds || []).includes(ingId)).map((d) => d.name);
  const quick = isNA ? [...myIngs.map((i) => `${i.name} finished`), ...QUICK_MSG.unavailable.filter((m) => !/finished$/.test(m))] : QUICK_MSG.delayed;

  function pickMsg(m) {
    setMsg(t(m));
    const ing = myIngs.find((i) => m === `${i.name} finished`);
    if (ing && !outIngs.includes(ing.id)) setOutIngs([...outIngs, ing.id]);
  }

  async function send() {
    try {
      await updateOrderItem(
        order.id,
        item.key,
        isNA ? { status: 'unavailable', cookMsg: msg || 'Not available' } : { status: 'delayed', etaMin: Number(eta) || 0, cookMsg: msg },
        { alsoDisableDish: isNA && disableDish }
      );
      if (isNA) for (const id of outIngs) await setIngredientAvailable(id, false);
      const off = outIngs.length ? [...new Set(outIngs.flatMap(usedBy))].length : 0;
      toast(off ? t('Sent. {n} dishes switched off for new orders.', { n: off }) : t('Message sent to {n}', { n: order.waiterName }), 'success', 5000);
      onClose();
    } catch (e) {
      toast(friendlyError(e), 'error');
    }
  }

  return (
    <Modal
      title={isNA ? t('Not available: {d}', { d: nameOf(item) }) : t('Will take time: {d}', { d: nameOf(item) })}
      onClose={onClose}
      footer={<button className={`btn btn-block btn-lg ${isNA ? 'btn-danger' : 'btn-primary'}`} onClick={send}>{t('Send to {n}', { n: order.waiterName })}</button>}
    >
      <p className="muted">{order.tableName} · {item.qty}× {nameOf(item)}</p>
      {!isNA && (
        <>
          <div className="label">{t('How many minutes?')}</div>
          <div className="chips">
            {[5, 10, 15, 20, 30, 45].map((m) => (
              <button key={m} className={`chip ${Number(eta) === m ? 'on' : ''}`} onClick={() => setEta(m)}>{m} {t('min')}</button>
            ))}
          </div>
        </>
      )}
      <div className="label">{t('Message')}</div>
      <div className="chips">
        {quick.map((m) => (
          <button key={m} className={`chip ${msg === t(m) ? 'on' : ''}`} onClick={() => pickMsg(m)}>{t(m)}</button>
        ))}
      </div>
      <input className="full" value={msg} onChange={(e) => setMsg(e.target.value)} placeholder={t('Type a message…')} />
      {isNA && myIngs.length > 0 && (
        <div className="ing-out">
          <div className="label">{t('Is an ingredient finished?')}</div>
          {myIngs.map((i) => (
            <label key={i.id} className={`check ing-out-row ${outIngs.includes(i.id) ? 'on' : ''}`}>
              <input type="checkbox" checked={outIngs.includes(i.id)} onChange={(e) => setOutIngs(e.target.checked ? [...outIngs, i.id] : outIngs.filter((x) => x !== i.id))} />
              <span>
                <b>{t('{x} finished', { x: i.name })}</b>
                <span className="muted small"> → {t('turns off')}: {usedBy(i.id).join(', ')}</span>
              </span>
            </label>
          ))}
        </div>
      )}
      {isNA && (
        <label className="check" style={{ marginTop: 12 }}>
          <input type="checkbox" checked={disableDish} onChange={(e) => setDisableDish(e.target.checked)} />
          {t('Also mark “{d}” not available for new orders', { d: nameOf(item) })}
        </label>
      )}
      {isNA && myIngs.length === 0 && (
        <p className="muted small">{t('Tip: link ingredients to dishes (Menu → Edit dish). Then one tap here switches off every dish that uses it.')}</p>
      )}
    </Modal>
  );
}
