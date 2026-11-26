// Public page opened by scanning the QR code on a table: /t/<branchId>/<tableId>
// Guests see the menu with photos, place an order, and a waiter confirms it.
import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../../firebase.js';
import { hotelPath, tenant } from '../../tenant.js';
import { DishImage, LangSwitch, Loader, Modal, VegMark } from '../../components/ui.jsx';
import { LANGS, useT, useLang, localName } from '../../i18n.js';
import { setLang } from '../../store/slices.js';
import { buildMenu, byCategory } from '../../store/selectors.js';
import { toItems, toItem } from '../../services/sync.js';
import { createGuestOrder, createGuestRequest, guestLogin, withdrawGuestOrder } from '../../services/api.js';
import { friendlyError, rupee, timeAgo } from '../../services/utils.js';

export default function GuestOrder() {
  const { branchId, tableId } = useParams();
  // the guest works inside the branch of the QR code
  tenant.branchId = branchId;
  const t = useT();
  const lang = useLang();
  const dispatch = useDispatch();
  const [langChosen, setLangChosen] = useState(() => {
    try {
      return !!sessionStorage.getItem('hm-guest-lang');
    } catch {
      return false;
    }
  });
  function chooseLang(code) {
    dispatch(setLang(code));
    try {
      sessionStorage.setItem('hm-guest-lang', code);
    } catch {
      /* ignore */
    }
    setLangChosen(true);
  }
  const hotel = useSelector((s) => s.data.hotel);
  const hotelLoaded = useSelector((s) => s.data.hotelLoaded);
  const [uid, setUid] = useState(null);
  const [table, setTable] = useState(undefined);
  const [dishes, setDishes] = useState([]);
  const [ingredients, setIngredients] = useState([]);
  const [myOrders, setMyOrders] = useState([]);
  const [cart, setCart] = useState({}); // dishId -> { qty, note }
  const [cat, setCat] = useState('All');
  const [vegOnly, setVegOnly] = useState(false);
  const [q, setQ] = useState('');
  const [cartOpen, setCartOpen] = useState(false);
  const [guestName, setGuestName] = useState('');
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [callOpen, setCallOpen] = useState(false);

  const enabled = hotel.features?.qrOrdering && hotel.active !== false;

  // Anonymous login + live menu
  useEffect(() => {
    if (!hotelLoaded || !enabled) return undefined;
    let unsubs = [];
    guestLogin()
      .then((user) => {
        setUid(user.uid);
        unsubs = [
          onSnapshot(doc(db, ...hotelPath('tables', tableId)), (s) => setTable(toItem(s)), () => setTable(null)),
          onSnapshot(collection(db, ...hotelPath('dishes')), (s) => setDishes(toItems(s))),
          onSnapshot(collection(db, ...hotelPath('ingredients')), (s) => setIngredients(toItems(s))),
          onSnapshot(
            query(collection(db, ...hotelPath('guestOrders')), where('guestUid', '==', user.uid), where('tableId', '==', tableId)),
            (s) => setMyOrders(toItems(s).filter((o) => Date.now() - (o.createdAt || 0) < 6 * 3600000))
          ),
        ];
      })
      .catch((e) => setError(friendlyError(e)));
    return () => unsubs.forEach((u) => u());
  }, [hotelLoaded, enabled, tableId]);

  const menu = useMemo(() => buildMenu(dishes, ingredients), [dishes, ingredients]);
  const categories = useMemo(() => [...new Set(dishes.map((d) => d.category).filter(Boolean))].sort(byCategory), [dishes]);
  const list = menu.filter(
    (d) =>
      (cat === 'All' || d.category === cat) &&
      (!vegOnly || d.veg) &&
      `${d.name} ${d.nameHi || ''} ${d.nameMr || ''}`.toLowerCase().includes(q.toLowerCase())
  );
  const lines = Object.entries(cart)
    .map(([id, v]) => ({ dish: menu.find((d) => d.id === id), ...v }))
    .filter((l) => l.dish && l.qty > 0);
  const count = lines.reduce((s, l) => s + l.qty, 0);
  const total = lines.reduce((s, l) => s + l.qty * l.dish.price, 0);

  const setQty = (id, qty) => setCart((c) => ({ ...c, [id]: { ...(c[id] || { note: '' }), qty: Math.max(0, qty) } }));

  async function send() {
    if (lines.some((l) => !l.dish.isAvailable)) {
      setError(t('Some items just became unavailable. Please remove them.'));
      return;
    }
    setSending(true);
    setError('');
    try {
      await createGuestOrder({
        table,
        guestName: guestName.trim(),
        note: note.trim(),
        items: lines.map((l) => ({ dishId: l.dish.id, name: l.dish.name, price: l.dish.price, veg: l.dish.veg, qty: l.qty, note: l.note || '' })),
      });
      setCart({});
      setNote('');
      setCartOpen(false);
    } catch (e) {
      setError(friendlyError(e));
    }
    setSending(false);
  }

  /* ---------- states ---------- */
  const header = (
    <header className="guest-head" style={{ background: hotel.headerColor }}>
      {hotel.logo ? <img src={hotel.logo} alt="" /> : <div className="hotel-initial" style={{ background: hotel.brandColor }}>{(hotel.name || 'H').slice(0, 1)}</div>}
      <div className="grow">
        <strong>{hotel.name}</strong>
        <span>{table ? `${t('Table')} ${table.name}` : hotel.address}</span>
      </div>
      {langChosen && <LangSwitch dark />}
    </header>
  );
  if (!hotelLoaded) return <Loader text="Opening menu…" />;
  if (hotel.id && !langChosen)
    return (
      <div className="guest">
        {header}
        <div className="lang-pick">
          {hotel.logo && <img src={hotel.logo} alt="" className="lang-pick-logo" />}
          <h2>{hotel.name}</h2>
          <p className="muted">Choose your language · अपनी भाषा चुनें · तुमची भाषा निवडा</p>
          <div className="lang-pick-btns">
            {LANGS.map((l) => (
              <button key={l.code} className="lang-btn" style={{ borderColor: hotel.brandColor }} onClick={() => chooseLang(l.code)}>
                <span className="lang-btn-big">{l.code === 'en' ? 'A' : l.code === 'hi' ? 'अ' : 'म'}</span>
                <b>{l.label}</b>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  if (!hotel.id) return <div className="guest"><div className="guest-msg">{t('This QR code is not linked to a hotel.')}</div></div>;
  if (!enabled)
    return (
      <div className="guest">
        {header}
        <div className="guest-msg">{t('🙏 Ordering from the table is not available right now. Please call the waiter.')}</div>
      </div>
    );
  if (table === undefined || !uid) return <div className="guest">{header}<Loader text="Opening menu…" /></div>;
  if (table === null)
    return (
      <div className="guest">
        {header}
        <div className="guest-msg">{t('This table QR is not valid any more. Please call the waiter.')}</div>
      </div>
    );

  return (
    <div className="guest">
      {header}

      {myOrders.length > 0 && (
        <section className="guest-status">
          {[...myOrders].sort((a, b) => b.createdAt - a.createdAt).slice(0, 6).map((o) =>
            o.kind === 'request' ? (
              <div key={o.id} className={`gs gs-req gs-${o.status}`}>
                <div className="row between">
                  <b>{o.status === 'done' ? t('✅ Waiter has seen your request') : t('🙋 Waiter is called')}</b>
                  <span className="small muted">{timeAgo(o.createdAt)}</span>
                </div>
                <div className="small">“{o.note}”</div>
              </div>
            ) : (
            <div key={o.id} className={`gs gs-${o.status}`}>
              <div className="row between">
                <b>
                  {o.status === 'pending' && t('⏳ Waiting for waiter to confirm')}
                  {o.status === 'accepted' && t('✅ Confirmed — being prepared')}
                  {o.status === 'rejected' && t('❌ Not accepted')}
                  {o.status === 'withdrawn' && t('🚫 You cancelled this order')}
                </b>
                <span className="small muted">{timeAgo(o.createdAt)}</span>
              </div>
              <div className="small">{(o.finalItems || o.items).map((i) => `${i.qty}× ${localName(menu.find((d) => d.id === i.dishId) || i, lang)}`).join(', ')}</div>
              {o.edited && <div className="small">✎ {t('Updated by the waiter with you')}</div>}
              {o.status === 'rejected' && o.reason && <div className="small">{t('Message: {x}', { x: o.reason })}</div>}
              {o.status === 'accepted' && o.skipped?.length > 0 && <div className="small">{t('Not available: {x}', { x: o.skipped.join(', ') })}</div>}
              {o.status === 'pending' && (
                <button
                  className="btn btn-sm btn-ghost gs-cancel"
                  onClick={() => confirm(t('Cancel this order? It has not gone to the kitchen yet.')) && withdrawGuestOrder(o.id).catch((e) => setError(friendlyError(e)))}
                >
                  ✕ {t('Cancel order')}
                </button>
              )}
              {o.status === 'accepted' && <div className="small muted">{t('To change or remove a dish now, tap “Call waiter”.')}</div>}
            </div>
            )
          )}
        </section>
      )}

      <TableSoFar table={table} menu={menu} lang={lang} t={t} />

      <div className="guest-body">
        <div className="toolbar sticky-tools">
          <input className="search" placeholder={t('Search dish…')} value={q} onChange={(e) => setQ(e.target.value)} />
          <button className={`chip ${vegOnly ? 'on veg-on' : ''}`} onClick={() => setVegOnly(!vegOnly)}>🟢 {t('Veg')}</button>
        </div>
        <div className="chips scroll-x">
          {['All', ...categories].map((c) => (
            <button key={c} className={`chip ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>{t(c)}</button>
          ))}
        </div>
        <div className="menu-grid">
          {list.map((d) => {
            const n = cart[d.id]?.qty || 0;
            return (
              <div key={d.id} className={`menu-card ${d.isAvailable ? '' : 'is-off'}`}>
                <div className="menu-media">
                  <DishImage dish={d} />
                  {!d.isAvailable && <span className="off-ribbon">{t('Not available now')}</span>}
                </div>
                <div className="menu-body">
                  <div className="menu-name"><VegMark veg={d.veg} /> {localName(d, lang)}</div>
                  {d.description && <div className="muted small">{d.description}</div>}
                  <div className="row between">
                    <b>{rupee(d.price)}</b>
                    {d.isAvailable &&
                      (n > 0 ? (
                        <div className="stepper">
                          <button onClick={() => setQty(d.id, n - 1)}>−</button>
                          <span>{n}</span>
                          <button onClick={() => setQty(d.id, n + 1)}>+</button>
                        </div>
                      ) : (
                        <button className="btn btn-sm btn-primary" onClick={() => setQty(d.id, 1)}>{t('Add')}</button>
                      ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {hotel.footerText && (
        <footer className="app-footer guest-footer" style={{ background: hotel.footerColor || hotel.headerColor }}>
          {hotel.footerText}
        </footer>
      )}

      <button className={`call-waiter ${count > 0 ? 'with-cart' : ''}`} onClick={() => setCallOpen(true)}>🙋 {t('Call waiter')}</button>
      {callOpen && <CallWaiterModal table={table} myOrders={myOrders} onClose={() => setCallOpen(false)} />}

      {count > 0 && (
        <button className="cart-bar guest-cart" onClick={() => setCartOpen(true)}>
          <span>🛒 {t('{n} item(s)', { n: count })}</span>
          <span>{rupee(total)} · {t('Review order →')}</span>
        </button>
      )}

      {cartOpen && (
        <Modal
          title={t('Your order · {t}', { t: table.name })}
          onClose={() => setCartOpen(false)}
          footer={
            <button className="btn btn-primary btn-block btn-lg" onClick={send} disabled={sending || count === 0}>
              {sending ? t('Sending…') : t('Place order · {total}', { total: rupee(total) })}
            </button>
          }
        >
          <ul className="cart-list">
            {lines.map((l) => (
              <li key={l.dish.id}>
                <div className="grow">
                  <div><VegMark veg={l.dish.veg} /> <b>{localName(l.dish, lang)}</b></div>
                  <input
                    className="mini-input"
                    placeholder={t('Any request? e.g. less spicy, no onion')}
                    value={l.note || ''}
                    onChange={(e) => setCart((c) => ({ ...c, [l.dish.id]: { ...c[l.dish.id], note: e.target.value } }))}
                  />
                </div>
                <div className="stepper">
                  <button onClick={() => setQty(l.dish.id, l.qty - 1)}>−</button>
                  <span>{l.qty}</span>
                  <button onClick={() => setQty(l.dish.id, l.qty + 1)}>+</button>
                </div>
              </li>
            ))}
          </ul>
          <div className="form">
            <label>{t('Your name (optional)')}<input value={guestName} onChange={(e) => setGuestName(e.target.value)} /></label>
            <label>{t('Note for the waiter (optional)')}<input value={note} onChange={(e) => setNote(e.target.value)} /></label>
          </div>
          {error && <div className="alert alert-error" style={{ marginTop: 10 }}>{error}</div>}
          <p className="muted small" style={{ marginTop: 10 }}>{t('A waiter will confirm your order. Prices include food only; taxes are added on the bill.')}</p>
        </Modal>
      )}
      {error && !cartOpen && <div className="alert alert-error guest-error">{error}</div>}
    </div>
  );
}

const STAGES = [
  ['pending', '⏳ Waiting for waiter'],
  ['ordered', '📝 Sent to kitchen'],
  ['cooking', '🔥 Cooking'],
  ['ready', '✅ Ready'],
  ['served', '🍽 Served'],
];

/** Everything this table has ordered so far – from every phone and from the waiter. */
function TableSoFar({ table, menu, lang, t }) {
  const v = table?.guestView;
  if (!v || !v.items?.length || Date.now() - (v.since || 0) > 10 * 3600000) return null;
  const plates = v.items.reduce((s, i) => s + i.q, 0);
  return (
    <details className="table-sofar" open>
      <summary>
        <b>🧾 {t('Already ordered at this table')}</b> <span className="muted small">· {t('{n} plate(s)', { n: plates })}</span>
      </summary>
      <p className="muted small">{t('Ordered from any phone at this table or by the waiter. Check before ordering the same dish again.')}</p>
      {STAGES.map(([k, label]) => {
        const rows = v.items.filter((i) => i.s === k);
        if (!rows.length) return null;
        return (
          <div key={k} className={`sofar-row sofar-${k}`}>
            <span className="sofar-stage">{t(label)}</span>
            <span>{rows.map((i) => `${i.q}× ${localName(menu.find((d) => d.id === i.d) || { name: i.n }, lang)}`).join(', ')}</span>
          </div>
        );
      })}
    </details>
  );
}

const CALL_QUICK = ['Please come to the table', 'We want to add more', 'Please remove a dish', 'Make it less spicy', 'Water please', 'Bill please'];

/** Guest asks the waiter for something. The waiter makes any change – guests never change the bill. */
function CallWaiterModal({ table, myOrders, onClose }) {
  const t = useT();
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const recent = myOrders.some((o) => o.kind === 'request' && o.status === 'pending' && Date.now() - (o.createdAt || 0) < 45000);
  async function send() {
    setBusy(true);
    setErr('');
    try {
      await createGuestRequest({ table, message: msg.trim() || t('Please come to the table') });
      onClose();
    } catch (e) {
      setErr(friendlyError(e));
      setBusy(false);
    }
  }
  return (
    <Modal
      title={`🙋 ${t('Call waiter')} · ${table.name}`}
      onClose={onClose}
      footer={
        <button className="btn btn-primary btn-block btn-lg" disabled={busy || recent} onClick={send}>
          {recent ? t('Waiter is already called…') : busy ? t('Sending…') : t('Send to waiter')}
        </button>
      }
    >
      <p className="muted small">{t('Tell the waiter what you need – e.g. remove or change a dish. The waiter comes to your table.')}</p>
      <div className="chips">
        {CALL_QUICK.map((q) => (
          <button key={q} className={`chip ${msg === t(q) ? 'on' : ''}`} onClick={() => setMsg(t(q))}>{t(q)}</button>
        ))}
      </div>
      <input className="full" style={{ marginTop: 10 }} maxLength={200} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder={t('e.g. Remove 1 butter naan, make dal less spicy')} />
      {err && <div className="alert alert-error" style={{ marginTop: 10 }}>{err}</div>}
    </Modal>
  );
}
