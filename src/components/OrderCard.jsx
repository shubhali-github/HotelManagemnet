import { useState } from 'react';
import { Badge, Modal } from './ui.jsx';
import ReasonModal from './ReasonModal.jsx';
import { useActingWaiter } from './WaiterPicker.jsx';
import { cancelItem, changeOrderItem, updateAllItems, updateOrderItem } from '../services/api.js';
import { SPICE, TAGS } from '../menuOptions.js';
import { CANCEL_REASONS, can } from '../billing.js';
import { fmtTime, friendlyError, rupee, timeAgo } from '../services/utils.js';
import { orderTotal } from '../store/selectors.js';
import { toast } from '../store/index.js';
import { useSelector } from 'react-redux';
import { useT, useLang, localName } from '../i18n.js';

export function itemExtras(i, t = (x) => x) {
  return [i.spice && t(i.spice), ...(i.tags || []).map((x) => t(x)), i.note].filter(Boolean);
}
/** Name of an order line in the chosen language (looks the dish up in the menu). */
export function useItemName() {
  const dishes = useSelector((s) => s.data.dishes);
  const lang = useLang();
  return (i) => (lang === 'en' ? i.name : localName(dishes.find((d) => d.id === i.dishId) || i, lang));
}

/** Waiter view of one order (KOT): live status from kitchen + serve / cancel buttons. */
export default function OrderCard({ order, showTable = true }) {
  const t = useT();
  const nameOf = useItemName();
  const run = (p) => p.catch((e) => toast(friendlyError(e), 'error'));
  const hasReady = order.items.some((i) => i.status === 'ready');
  const mayCancelCooked = useSelector((s) => can(s.data.hotel, s.auth.profile, 'cancelCooked'));
  const acting = useActingWaiter();
  const [ask, setAsk] = useState(null);
  const [change, setChange] = useState(null);
  const closed = order.status === 'closed';
  // Before the kitchen starts: anyone may cancel. After: only roles allowed by the owner.
  const canCancel = (i) => !closed && (['new', 'delayed'].includes(i.status) || (mayCancelCooked && ['cooking', 'ready', 'served'].includes(i.status)));
  function askCancel(i) {
    setAsk({
      title: t('Cancel item') + ' · ' + nameOf(i),
      text: !['new', 'delayed'].includes(i.status) ? t('The kitchen already made this. It will show in the owner’s report as “cancelled after kitchen”.') : '',
      maxQty: i.qty,
      reasons: CANCEL_REASONS,
      okLabel: 'Cancel item',
      onConfirm: ({ reason, qty }) => cancelItem(order.id, i.key, { qty, reason, actor: acting?.name }).catch((e) => { toast(friendlyError(e), 'error'); throw e; }),
    });
  }

  return (
    <div className={`card order-card status-${order.status}`}>
      <div className="row between">
        <div>
          {showTable && <strong className="order-table">{order.tableName}</strong>}
          <span className="muted small"> · {fmtTime(order.createdAt)} · {timeAgo(order.createdAt)}</span>
        </div>
        <Badge status={order.status} />
      </div>
      <ul className="order-items">
        {order.items.map((i) => (
          <li key={i.key} className={`oi oi-${i.status}`}>
            <div className="row between">
              <span>
                <b>{i.qty}×</b> {nameOf(i)}
              </span>
              <Badge status={i.status}>
                {i.status === 'delayed' ? `⏳ ${i.etaMin || '?'} ${t('min')}` : undefined}
              </Badge>
            </div>
            {itemExtras(i).length > 0 && <div className="oi-note">✎ {itemExtras(i, t).join(' · ')}</div>}
            {i.cookMsg && <div className="oi-cook">👨‍🍳 {i.cookMsg}</div>}
            <div className="oi-actions">
              {i.status === 'ready' && (
                <button className="btn btn-sm btn-success" onClick={() => run(updateOrderItem(order.id, i.key, { status: 'served' }))}>
                  {t('Served')}
                </button>
              )}
              {i.status === 'unavailable' && !closed && (
                <button className="btn btn-sm btn-ghost" onClick={() => run(updateOrderItem(order.id, i.key, { status: 'cancelled' }))}>{t('Remove')}</button>
              )}
              {!closed && ['new', 'delayed'].includes(i.status) && !i.direct && (
                <button className="btn btn-sm" onClick={() => setChange(i)}>✎ {t('Change')}</button>
              )}
              {canCancel(i) && (
                <button className="btn btn-sm btn-ghost" onClick={() => askCancel(i)}>{t('Cancel item')}</button>
              )}
              {i.changed && ['new', 'delayed'].includes(i.status) && <span className="muted small">✎ {t('Changed')}</span>}
              {i.status === 'cancelled' && i.cancelReason && <span className="muted small">✕ {t(i.cancelReason)} · {i.cancelledBy}</span>}
            </div>
          </li>
        ))}
      </ul>
      {ask && <ReasonModal {...ask} onClose={() => setAsk(null)} />}
      {change && <ChangeItemModal order={order} item={change} actor={acting?.name} onClose={() => setChange(null)} />}
      {order.note && <div className="oi-note">{t('Order note')}: {order.note}</div>}
      <div className="row between order-foot">
        <span className="muted small">{t('by')} {order.waiterName}</span>
        <div className="row gap">
          {hasReady && (
            <button className="btn btn-sm btn-success" onClick={() => run(updateAllItems(order.id, ['ready'], 'served'))}>
              {t('All served')}
            </button>
          )}
          <b>{rupee(orderTotal(order))}</b>
        </div>
      </div>
    </div>
  );
}

/** Change a dish the kitchen has not started: plates, spice, requests – in one step. */
function ChangeItemModal({ order, item, actor, onClose }) {
  const t = useT();
  const nameOf = useItemName();
  const [qty, setQty] = useState(item.qty);
  const [spice, setSpice] = useState(item.spice || '');
  const [tags, setTags] = useState(item.tags || []);
  const [note, setNote] = useState(item.note || '');
  const [busy, setBusy] = useState(false);
  const toggle = (tag) => setTags(tags.includes(tag) ? tags.filter((x) => x !== tag) : [...tags, tag]);
  async function save() {
    setBusy(true);
    try {
      await changeOrderItem(order.id, item.key, { qty, spice, tags, note: note.trim() }, actor);
      toast(t('Changed. The kitchen sees it in orange.'), 'success');
      onClose();
    } catch (e) {
      toast(friendlyError(e), 'error', 7000);
      setBusy(false);
    }
  }
  return (
    <Modal
      title={`${t('Change')} · ${order.tableName} · ${nameOf(item)}`}
      onClose={onClose}
      footer={
        <button className="btn btn-primary btn-block btn-lg" disabled={busy} onClick={save}>
          {busy ? t('Saving…') : `${t('Save change')} · ${rupee(qty * item.price)}`}
        </button>
      }
    >
      <p className="muted small">{t('The kitchen has not started this dish yet, so you can change it. The cook gets a sound and sees “CHANGED”.')}</p>
      <div className="label">{t('Plates')}</div>
      <div className="stepper">
        <button onClick={() => setQty(Math.max(1, qty - 1))}>−</button>
        <span>{qty}</span>
        <button onClick={() => setQty(Math.min(50, qty + 1))}>+</button>
      </div>
      <div className="label">{t('Spice level')}</div>
      <div className="chips">
        {SPICE.map((s) => (
          <button key={s} className={`chip ${spice === s ? 'on' : ''}`} onClick={() => setSpice(spice === s ? '' : s)}>🌶 {t(s)}</button>
        ))}
      </div>
      <div className="label">{t('Requests')}</div>
      <div className="chips">
        {TAGS.map((tag) => (
          <button key={tag} className={`chip ${tags.includes(tag) ? 'on' : ''}`} onClick={() => toggle(tag)}>{t(tag)}</button>
        ))}
      </div>
      <label className="form">
        {t('Other instructions')}
        <input value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
    </Modal>
  );
}
