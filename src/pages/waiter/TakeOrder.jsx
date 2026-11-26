import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { DishImage, Empty, Modal, VegMark } from '../../components/ui.jsx';
import OrderCard from '../../components/OrderCard.jsx';
import { SPICE, TAGS } from '../../menuOptions.js';
import BillModal from '../../components/BillModal.jsx';
import { can } from '../../billing.js';
import { matchDish } from '../../services/utils.js';
import { useActingWaiter, WaiterPickerModal } from '../../components/WaiterPicker.jsx';
import { useT, useLang, localName, reasonText } from '../../i18n.js';
import { selectCategories, selectMenu, selectOrdersByTable, selectRankMap } from '../../store/selectors.js';
import { addItem, clearCart, removeItem, setCartNote, startCart, updateItem } from '../../store/slices.js';
import { placeOrder } from '../../services/api.js';
import { friendlyError, rupee } from '../../services/utils.js';
import { toast } from '../../store/index.js';


export default function TakeOrder() {
  const { tableId } = useParams();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const table = useSelector((s) => s.data.tables.find((t) => t.id === tableId));
  const tablesLoaded = useSelector((s) => s.data.loaded.tables);
  const menu = useSelector(selectMenu);
  const categories = useSelector(selectCategories);
  const ranks = useSelector(selectRankMap);
  const cart = useSelector((s) => s.cart);
  const t = useT();
  const lang = useLang();
  const waiter = useActingWaiter();
  const billing = useSelector((s) => s.data.hotel.features.billing);
  const canBill = useSelector((s) => can(s.data.hotel, s.auth.profile, 'bill'));
  const [pickWaiter, setPickWaiter] = useState(false);
  const running = useSelector(selectOrdersByTable)[tableId] || [];

  const [cat, setCat] = useState('All');
  const [q, setQ] = useState('');
  const [vegOnly, setVegOnly] = useState(false);
  const [custom, setCustom] = useState(null); // dish being customized
  const [cartOpen, setCartOpen] = useState(false);
  const [tab, setTab] = useState('menu');
  const [sending, setSending] = useState(false);
  const [bill, setBill] = useState(false);

  useEffect(() => {
    dispatch(startCart(tableId));
  }, [tableId, dispatch]);

  if (!table) return tablesLoaded ? <Empty icon="🪑" title="Table not found"><Link to="/waiter">{t('Back to tables')}</Link></Empty> : null;

  const popular = Object.keys(ranks).length > 0;
  const list = menu.filter((d) => {
    if (vegOnly && !d.veg) return false;
    if (q && !matchDish(d, q)) return false;
    if (cat === '⭐ Popular') return ranks[d.id] && ranks[d.id] <= 12;
    return cat === 'All' || d.category === cat;
  });
  if (cat === '⭐ Popular') list.sort((a, b) => ranks[a.id] - ranks[b.id]);

  const count = cart.items.reduce((s, i) => s + i.qty, 0);
  const total = cart.items.reduce((s, i) => s + i.qty * i.price, 0);
  const inCart = (id) => cart.items.filter((i) => i.dishId === id).reduce((s, i) => s + i.qty, 0);

  const quickAdd = (d) =>
    dispatch(addItem({ dishId: d.id, name: d.name, price: Number(d.price), veg: d.veg, qty: 1, spice: '', tags: [], note: '' }));

  async function send() {
    // Re-check availability right before sending (cook may have switched something off)
    const blocked = cart.items.filter((i) => !menu.find((d) => d.id === i.dishId)?.isAvailable);
    if (blocked.length) {
      toast(`${blocked.map((b) => b.name).join(', ')} — ${t('Not available')}`, 'error', 6000);
      return;
    }
    if (!waiter) {
      setPickWaiter(true);
      return;
    }
    setSending(true);
    try {
      // price + "no kitchen" flag always from the current menu
      const items = cart.items.map((i) => {
        const d = menu.find((x) => x.id === i.dishId);
        return { ...i, price: Number(d?.price ?? i.price), direct: !!d?.direct };
      });
      await placeOrder({ table, items, note: cart.note, waiter });
      dispatch(clearCart());
      setCartOpen(false);
      setTab('running');
      toast(t('Order sent to kitchen · {t}', { t: table.name }), 'success');
    } catch (e) {
      toast(friendlyError(e), 'error');
    }
    setSending(false);
  }

  return (
    <div className="take-order">
      <div className="order-top">
        <button className="icon-btn" onClick={() => navigate('/waiter')} aria-label="Back">←</button>
        <div className="grow">
          <h1>{table.name}</h1>
          <span className="muted small">{table.seats} {t('seats')}{table.area ? ` · ${table.area}` : ''}</span>
        </div>
        {billing && canBill && running.length > 0 && <button className="btn btn-sm" onClick={() => setBill(true)}>🧾 {t('Bill')}</button>}
      </div>

      <div className="seg seg-full" style={{ marginBottom: 12 }}>
        <button className={tab === 'menu' ? 'on' : ''} onClick={() => setTab('menu')}>{t('Menu')}</button>
        <button className={tab === 'running' ? 'on' : ''} onClick={() => setTab('running')}>
          {t('Running orders')} {running.length > 0 && <span className="dot-count">{running.length}</span>}
        </button>
      </div>

      {tab === 'running' ? (
        running.length === 0 ? (
          <Empty icon="🧾" title="No running orders on this table" />
        ) : (
          <div className="orders-col">{[...running].sort((a, b) => b.createdAt - a.createdAt).map((o) => <OrderCard key={o.id} order={o} showTable={false} />)}</div>
        )
      ) : (
        <>
          <div className="toolbar sticky-tools">
            <input className="search" placeholder={t('Search dish…')} value={q} onChange={(e) => setQ(e.target.value)} />
            <button className={`chip ${vegOnly ? 'on veg-on' : ''}`} onClick={() => setVegOnly(!vegOnly)}>🟢 {t('Veg only')}</button>
          </div>
          <div className="chips scroll-x">
            {['All', ...(popular ? ['⭐ Popular'] : []), ...categories].map((c) => (
              <button key={c} className={`chip ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>{t(c)}</button>
            ))}
          </div>

          {list.length === 0 ? (
            <Empty icon="🔍" title="No dishes found" />
          ) : (
            <div className="menu-grid">
              {list.map((d) => {
                const n = inCart(d.id);
                return (
                  <div key={d.id} className={`menu-card ${d.isAvailable ? '' : 'is-off'}`}>
                    <div className="menu-media" onClick={() => d.isAvailable && quickAdd(d)}>
                      <DishImage dish={d} />
                      {ranks[d.id] && ranks[d.id] <= 5 && <span className="rank-pill">🔥 #{ranks[d.id]}</span>}
                      {!d.isAvailable && <span className="off-ribbon">{reasonText(d, t, lang)}</span>}
                      {n > 0 && <span className="qty-bubble">{n}</span>}
                    </div>
                    <div className="menu-body">
                      <div className="menu-name"><VegMark veg={d.veg} /> {localName(d, lang)}</div>
                      <div className="row between">
                        <b>{rupee(d.price)}</b>
                        {d.isAvailable ? (
                          <div className="row gap-sm">
                            <button className="btn btn-sm btn-ghost" title={t('Customize')} onClick={() => setCustom(d)}>✎</button>
                            <button className="btn btn-sm btn-primary" onClick={() => quickAdd(d)}>{t('Add')}</button>
                          </div>
                        ) : (
                          <span className="muted small">{t('Unavailable')}</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {count > 0 && (
        <button className="cart-bar" onClick={() => setCartOpen(true)}>
          <span>🛒 {t('{n} item(s)', { n: count })}</span>
          <span>{rupee(total)} · {t('View & send →')}</span>
        </button>
      )}

      {custom && <CustomizeModal dish={custom} onClose={() => setCustom(null)} onAdd={(item) => { dispatch(addItem(item)); setCustom(null); }} />}

      {cartOpen && (
        <Modal
          title={`${t('New order')} · ${table.name}`}
          onClose={() => setCartOpen(false)}
          footer={
            <>
              <button className="btn btn-ghost mr-auto" onClick={() => confirm(t('Clear all items?')) && (dispatch(clearCart()), setCartOpen(false))}>{t('Clear')}</button>
              <button className="btn btn-primary btn-lg" onClick={send} disabled={sending || count === 0}>
                {sending ? t('Sending…') : `${t('Send to kitchen')} · ${rupee(total)}`}
              </button>
            </>
          }
        >
          <ul className="cart-list">
            {cart.items.map((i) => (
              <li key={i.key}>
                <div className="grow">
                  <div><VegMark veg={i.veg} /> <b>{localName(menu.find((d) => d.id === i.dishId) || i, lang)}</b></div>
                  {[i.spice, ...(i.tags || []), i.note].filter(Boolean).length > 0 && (
                    <div className="oi-note">✎ {[i.spice, ...(i.tags || []), i.note].filter(Boolean).join(' · ')}</div>
                  )}
                  <div className="muted small">{rupee(i.price)} {t('each')}</div>
                </div>
                <div className="stepper">
                  <button onClick={() => (i.qty > 1 ? dispatch(updateItem({ key: i.key, qty: i.qty - 1 })) : dispatch(removeItem(i.key)))}>−</button>
                  <span>{i.qty}</span>
                  <button onClick={() => dispatch(updateItem({ key: i.key, qty: i.qty + 1 }))}>+</button>
                </div>
              </li>
            ))}
          </ul>
          <label className="form">
            {t('Note for kitchen (whole order)')}
            <input value={cart.note} onChange={(e) => dispatch(setCartNote(e.target.value))} placeholder="e.g. Serve starters first, kids at table" />
          </label>
        </Modal>
      )}

      {pickWaiter && <WaiterPickerModal onClose={() => setPickWaiter(false)} />}

      {bill && <BillModal table={table} orders={running} onClose={(closed) => { setBill(false); if (closed) navigate('/waiter'); }} />}
    </div>
  );
}

function CustomizeModal({ dish, onClose, onAdd }) {
  const t = useT();
  const lang = useLang();
  const [qty, setQty] = useState(1);
  const [spice, setSpice] = useState('');
  const [tags, setTags] = useState([]);
  const [note, setNote] = useState('');
  const toggle = (tag) => setTags(tags.includes(tag) ? tags.filter((x) => x !== tag) : [...tags, tag]);
  return (
    <Modal
      title={`${t('Customize')} · ${localName(dish, lang)}`}
      onClose={onClose}
      footer={
        <button className="btn btn-primary btn-block btn-lg" onClick={() => onAdd({ dishId: dish.id, name: dish.name, price: Number(dish.price), veg: dish.veg, qty, spice, tags, note: note.trim() })}>
          {t('Add')} {qty} · {rupee(qty * dish.price)}
        </button>
      }
    >
      <div className="custom-head">
        <DishImage dish={dish} className="thumb-lg" />
        <div>
          <div><VegMark veg={dish.veg} /> <b>{localName(dish, lang)}</b></div>
          <div className="muted small">{dish.description || dish.category}</div>
          <div className="stepper" style={{ marginTop: 8 }}>
            <button onClick={() => setQty(Math.max(1, qty - 1))}>−</button>
            <span>{qty}</span>
            <button onClick={() => setQty(qty + 1)}>+</button>
          </div>
        </div>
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
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Gravy separate, well done" />
      </label>
    </Modal>
  );
}
