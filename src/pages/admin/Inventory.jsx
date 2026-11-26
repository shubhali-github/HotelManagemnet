import { useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { Empty, Loader, Modal, PageHead, Switch } from '../../components/ui.jsx';
import { addStockMove, deleteStockItem, fetchStockMoves, saveIngredient, saveStockItem } from '../../services/api.js';
import { friendlyError, rupee } from '../../services/utils.js';
import { toast } from '../../store/index.js';
import { useT, useLang, localName } from '../../i18n.js';
import { CATEGORIES, MOVE_TYPES, UNITS, WASTE_REASONS, fmtQty, round3, stockStatus, stockValue } from '../../inventory.js';

const ymd = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const monthStart = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), 1);
};
const when = (ms) => new Date(ms).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

/** Raw material stock: what we have, what came in, what was used or wasted. */
export default function Inventory() {
  const items = useSelector((s) => s.data.inventory);
  const loaded = useSelector((s) => s.data.loaded.inventory);
  const ingredients = useSelector((s) => s.data.ingredients);
  const dishes = useSelector((s) => s.data.dishes);
  const role = useSelector((s) => s.auth.profile.role);
  const t = useT();
  const lang = useLang();
  const manage = ['admin', 'manager', 'super'].includes(role);
  const [tab, setTab] = useState('stock');
  const [q, setQ] = useState('');
  const [cat, setCat] = useState('');
  const [onlyLow, setOnlyLow] = useState(false);
  const [move, setMove] = useState(null); // {item, type}
  const [edit, setEdit] = useState(null); // item or {} for new
  const [month, setMonth] = useState(null);
  const [reload, setReload] = useState(0);

  // this month's purchases & wastage for the tiles
  useEffect(() => {
    const to = new Date(Date.now() + 864e5);
    fetchStockMoves(monthStart(), to).then(setMonth).catch(() => setMonth([]));
  }, [reload]);

  const sorted = useMemo(() => {
    const rank = { out: 0, low: 1, ok: 2 };
    return [...items].sort((a, b) => rank[stockStatus(a)] - rank[stockStatus(b)] || a.name.localeCompare(b.name));
  }, [items]);
  const low = items.filter((i) => stockStatus(i) === 'low');
  const out = items.filter((i) => stockStatus(i) === 'out');
  const value = items.reduce((s, i) => s + stockValue(i), 0);
  const bought = (month || []).filter((m) => m.type === 'in').reduce((s, m) => s + (m.amount || 0), 0);
  const wasted = (month || []).filter((m) => m.type === 'waste').reduce((s, m) => s + (m.amount || 0), 0);
  const cats = [...new Set(items.map((i) => i.category).filter(Boolean))];
  const list = sorted.filter(
    (i) =>
      (!cat || i.category === cat) &&
      (!onlyLow || stockStatus(i) !== 'ok') &&
      (!q || `${i.name} ${Object.values(i.localNames || {}).join(' ')}`.toLowerCase().includes(q.toLowerCase()))
  );
  const usedBy = (item) => (item.ingredientId ? dishes.filter((d) => (d.ingredientIds || []).includes(item.ingredientId)) : []);
  const done = () => setReload((n) => n + 1);

  async function fromIngredients() {
    const have = new Set(items.map((i) => i.ingredientId).filter(Boolean));
    const todo = ingredients.filter((i) => !have.has(i.id));
    try {
      for (const ing of todo)
        await saveStockItem(null, { name: ing.name, localNames: ing.localNames || {}, category: 'Other', unit: 'kg', minQty: 0, cost: 0, ingredientId: ing.id, autoOff: true });
      toast(t('{n} stock items created – set unit, minimum and opening stock', { n: todo.length }), 'success', 6000);
    } catch (e) {
      toast(friendlyError(e), 'error');
    }
  }

  if (!loaded) return <Loader />;
  return (
    <div>
      <PageHead title="Inventory" sub="Raw material stock: what came in, what was used or wasted, and what is running low.">
        {manage && <button className="btn btn-primary" onClick={() => setEdit({})}>+ {t('Add stock item')}</button>}
      </PageHead>

      <div className="stats">
        <div className="stat stat-accent">
          <span>{t('Stock value')}</span>
          <strong>{rupee(value)}</strong>
          <small>{t('{n} items', { n: items.length })}</small>
        </div>
        <div className={`stat ${low.length ? 'stat-warn' : ''}`}>
          <span>{t('Low stock')}</span>
          <strong>{low.length}</strong>
          <small>{low.slice(0, 3).map((i) => localName(i, lang)).join(', ') || t('All good')}</small>
        </div>
        <div className={`stat ${out.length ? 'stat-danger' : ''}`}>
          <span>{t('Out of stock')}</span>
          <strong>{out.length}</strong>
          <small>{out.slice(0, 3).map((i) => localName(i, lang)).join(', ') || t('All good')}</small>
        </div>
        <div className="stat">
          <span>{t('This month')}</span>
          <strong>{month ? rupee(bought) : '…'}</strong>
          <small>{t('bought')} · {month ? rupee(wasted) : '…'} {t('wasted')}</small>
        </div>
      </div>

      <div className="toolbar">
        <div className="seg">
          <button className={tab === 'stock' ? 'on' : ''} onClick={() => setTab('stock')}>📦 {t('Stock')}</button>
          <button className={tab === 'history' ? 'on' : ''} onClick={() => setTab('history')}>🕘 {t('History')}</button>
        </div>
        {tab === 'stock' && (
          <>
            <input className="search" placeholder={t('Search item…')} value={q} onChange={(e) => setQ(e.target.value)} />
            <Switch checked={onlyLow} onChange={setOnlyLow} label={t('Low / out only')} />
          </>
        )}
      </div>

      {tab === 'stock' && (
        <>
          {cats.length > 1 && (
            <div className="chips" style={{ marginBottom: 12 }}>
              <button className={`chip ${!cat ? 'on' : ''}`} onClick={() => setCat('')}>{t('All')}</button>
              {cats.map((c) => (
                <button key={c} className={`chip ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>{t(c)}</button>
              ))}
            </div>
          )}
          {items.length === 0 ? (
            <Empty icon="📦" title="No stock items yet">
              {manage && (
                <>
                  {t('Add what you buy: Paneer, Oil, Rice, Onion, Gas cylinder…')}
                  <div className="row gap-sm" style={{ justifyContent: 'center', marginTop: 12 }}>
                    <button className="btn btn-primary" onClick={() => setEdit({})}>+ {t('Add stock item')}</button>
                    {ingredients.length > 0 && <button className="btn" onClick={fromIngredients}>✨ {t('Create from my ingredients ({n})', { n: ingredients.length })}</button>}
                  </div>
                </>
              )}
            </Empty>
          ) : list.length === 0 ? (
            <Empty icon="🔍" title="Nothing matches" />
          ) : (
            <div className="inv-grid">
              {list.map((i) => {
                const st = stockStatus(i);
                const pct = i.minQty ? Math.min(100, Math.round(((Number(i.qty) || 0) / (Number(i.minQty) * 3)) * 100)) : 100;
                const dishesOff = usedBy(i);
                return (
                  <div key={i.id} className={`card inv-card inv-${st}`}>
                    <div className="row between">
                      <div>
                        <b className="inv-name">{localName(i, lang)}</b>
                        <div className="muted small">{t(i.category || 'Other')}{i.lastSupplier ? ` · ${i.lastSupplier}` : ''}</div>
                      </div>
                      <span className={`inv-badge inv-badge-${st}`}>{st === 'out' ? t('Out of stock') : st === 'low' ? t('Low') : t('OK')}</span>
                    </div>
                    <div className="inv-qty">
                      <strong>{fmtQty(i.qty, i.unit)}</strong>
                      {i.minQty > 0 && <span className="muted small"> · {t('min {x}', { x: fmtQty(i.minQty, i.unit) })}</span>}
                    </div>
                    <div className="inv-bar"><span style={{ width: `${Math.max(3, pct)}%` }} /></div>
                    <div className="muted small inv-meta">
                      {i.cost > 0 && <span>{rupee(i.cost)}/{i.unit} · {t('value')} {rupee(stockValue(i))}</span>}
                      {dishesOff.length > 0 && <span title={dishesOff.map((d) => d.name).join(', ')}>🔗 {t('{n} dishes switch off at 0', { n: dishesOff.length })}</span>}
                    </div>
                    <div className="inv-actions">
                      <button className="btn btn-sm btn-success" onClick={() => setMove({ item: i, type: 'in' })}>⬇ {t('Stock in')}</button>
                      <button className="btn btn-sm" onClick={() => setMove({ item: i, type: 'use' })}>🍳 {t('Use')}</button>
                      <button className="btn btn-sm btn-danger-soft" onClick={() => setMove({ item: i, type: 'waste' })}>🗑 {t('Waste')}</button>
                      {manage && <button className="btn btn-sm btn-ghost" onClick={() => setMove({ item: i, type: 'adjust' })}>⚖ {t('Count')}</button>}
                      {manage && <button className="btn btn-sm btn-ghost" onClick={() => setEdit(i)}>✎</button>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {manage && items.length > 0 && ingredients.some((g) => !items.some((i) => i.ingredientId === g.id)) && (
            <p className="muted small" style={{ marginTop: 14 }}>
              {t('Some dish ingredients have no stock item yet.')} <button className="btn btn-sm btn-ghost" onClick={fromIngredients}>✨ {t('Create them')}</button>
            </p>
          )}
        </>
      )}

      {tab === 'history' && <History items={items} reload={reload} />}

      {move && <MoveModal {...move} onClose={() => setMove(null)} onDone={done} />}
      {edit && <ItemModal item={edit} items={items} onClose={() => setEdit(null)} onDone={done} />}
    </div>
  );
}

/* ---------- stock in / use / waste / count ---------- */
function MoveModal({ item, type, onClose, onDone }) {
  const t = useT();
  const lang = useLang();
  const [qty, setQty] = useState(type === 'adjust' ? String(round3(item.qty)) : '');
  const [rate, setRate] = useState(item.cost ? String(item.cost) : '');
  const [supplier, setSupplier] = useState(item.lastSupplier || '');
  const [billNo, setBillNo] = useState('');
  const [reason, setReason] = useState(type === 'waste' ? 'Spoiled' : type === 'adjust' ? 'Stock count' : '');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const n = Number(qty) || 0;
  const before = Number(item.qty) || 0;
  const after = round3(type === 'in' ? before + n : type === 'adjust' ? n : before - n);
  const title = { in: '⬇ Stock in', use: '🍳 Used for kitchen', waste: '🗑 Wasted', adjust: '⚖ Stock count' }[type];

  async function save() {
    setBusy(true);
    try {
      const r = await addStockMove(item, { type, qty, rate, supplier: supplier.trim(), billNo: billNo.trim(), reason, note: note.trim() });
      toast(
        r.switchedOff
          ? t('{x} is finished – its dishes are switched off', { x: localName(item, lang) })
          : r.switchedOn
            ? t('{x} is back – its dishes are switched on', { x: localName(item, lang) })
            : t('Saved. Now {q}', { q: fmtQty(r.after, item.unit) }),
        r.switchedOff ? 'warn' : 'success',
        5000
      );
      onDone();
      onClose();
    } catch (e) {
      toast(friendlyError(e), 'error', 6000);
      setBusy(false);
    }
  }

  return (
    <Modal
      title={`${t(title)} · ${localName(item, lang)}`}
      onClose={onClose}
      footer={
        <button className={`btn btn-block btn-lg ${type === 'waste' ? 'btn-danger' : 'btn-primary'}`} disabled={busy || qty === ''} onClick={save}>
          {busy ? t('Saving…') : t('Save')}
        </button>
      }
    >
      <div className="inv-now">
        {t('In stock now')}: <b>{fmtQty(before, item.unit)}</b>
        {qty !== '' && <> → <b className={after <= 0 ? 'text-red' : ''}>{fmtQty(after, item.unit)}</b></>}
      </div>
      <label className="form">
        {type === 'adjust' ? t('Counted quantity ({u})', { u: item.unit }) : t('Quantity ({u})', { u: item.unit })}
        <input type="number" inputMode="decimal" min="0" step="any" autoFocus value={qty} onChange={(e) => setQty(e.target.value)} />
      </label>
      {type !== 'adjust' && (
        <div className="chips">
          {[0.5, 1, 2, 5, 10].map((v) => (
            <button key={v} className="chip" onClick={() => setQty(String(round3((Number(qty) || 0) + v)))}>+{v}</button>
          ))}
        </div>
      )}
      {type === 'in' && (
        <>
          <div className="grid-2">
            <label className="form">
              {t('Rate ₹ per {u}', { u: item.unit })}
              <input type="number" inputMode="decimal" min="0" step="any" value={rate} onChange={(e) => setRate(e.target.value)} />
            </label>
            <label className="form">
              {t('Total')}
              <input readOnly value={rupee(n * (Number(rate) || 0))} />
            </label>
          </div>
          <div className="grid-2">
            <label className="form">
              {t('Supplier')}
              <input value={supplier} onChange={(e) => setSupplier(e.target.value)} placeholder={t('e.g. Shree Dairy')} />
            </label>
            <label className="form">
              {t('Supplier bill no.')}
              <input value={billNo} onChange={(e) => setBillNo(e.target.value)} />
            </label>
          </div>
        </>
      )}
      {type === 'waste' && (
        <>
          <div className="label">{t('Reason')}</div>
          <div className="chips">
            {WASTE_REASONS.map((r) => (
              <button key={r} className={`chip ${reason === r ? 'on' : ''}`} onClick={() => setReason(r)}>{t(r)}</button>
            ))}
          </div>
          {n > 0 && item.cost > 0 && <div className="alert alert-warn" style={{ marginTop: 10 }}>{t('Loss: {x}', { x: rupee(n * item.cost) })}</div>}
        </>
      )}
      {type === 'adjust' && <p className="muted small">{t('Count what is really in the store and enter it. The difference is saved as a correction.')}</p>}
      <label className="form">
        {t('Note')}
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={type === 'use' ? t('e.g. Morning prep') : ''} />
      </label>
    </Modal>
  );
}

/* ---------- add / edit item ---------- */
function ItemModal({ item, items, onClose, onDone }) {
  const t = useT();
  const ingredients = useSelector((s) => s.data.ingredients);
  const isNew = !item.id;
  const [f, setF] = useState({
    name: item.name || '',
    hi: item.localNames?.hi || '',
    mr: item.localNames?.mr || '',
    category: item.category || 'Vegetables',
    unit: item.unit || 'kg',
    minQty: item.minQty ?? '',
    cost: item.cost ?? '',
    opening: '',
    link: item.ingredientId || (isNew ? 'auto' : ''),
    autoOff: item.autoOff !== false,
  });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e?.target ? e.target.value : e });
  const linkedElsewhere = new Set(items.filter((i) => i.id !== item.id).map((i) => i.ingredientId).filter(Boolean));
  const match = ingredients.find((g) => g.name.trim().toLowerCase() === f.name.trim().toLowerCase());

  async function save() {
    if (!f.name.trim()) return toast(t('Enter a name'), 'error');
    setBusy(true);
    try {
      let ingredientId = f.link === 'auto' ? match?.id || '' : f.link;
      const data = {
        name: f.name.trim(),
        localNames: { ...(f.hi.trim() ? { hi: f.hi.trim() } : {}), ...(f.mr.trim() ? { mr: f.mr.trim() } : {}) },
        category: f.category,
        unit: f.unit,
        minQty: Number(f.minQty) || 0,
        cost: Number(f.cost) || 0,
        ingredientId,
        autoOff: !!f.autoOff,
      };
      if (f.link === 'new') {
        const ref = await saveIngredient(null, { name: data.name, localNames: data.localNames });
        data.ingredientId = ref.id;
      }
      await saveStockItem(item.id, data, { opening: f.opening });
      toast(t('Saved'), 'success');
      onDone();
      onClose();
    } catch (e) {
      toast(friendlyError(e), 'error');
      setBusy(false);
    }
  }
  async function remove() {
    if (!confirm(t('Delete {x} from inventory? Its history stays.', { x: item.name }))) return;
    try {
      await deleteStockItem(item.id);
      onClose();
    } catch (e) {
      toast(friendlyError(e), 'error');
    }
  }

  return (
    <Modal
      title={isNew ? t('Add stock item') : `${t('Edit')} · ${item.name}`}
      onClose={onClose}
      footer={
        <div className="row between" style={{ width: '100%' }}>
          {!isNew ? <button className="btn btn-ghost text-red" onClick={remove}>{t('Delete')}</button> : <span />}
          <button className="btn btn-primary" disabled={busy} onClick={save}>{busy ? t('Saving…') : t('Save')}</button>
        </div>
      }
    >
      <label className="form">
        {t('Name')}
        <input value={f.name} onChange={set('name')} placeholder={t('e.g. Paneer, Refined oil, Basmati rice')} autoFocus />
      </label>
      <div className="grid-2">
        <label className="form">हिंदी<input value={f.hi} onChange={set('hi')} placeholder="पनीर" /></label>
        <label className="form">मराठी<input value={f.mr} onChange={set('mr')} placeholder="पनीर" /></label>
      </div>
      <div className="grid-2">
        <label className="form">
          {t('Category')}
          <select value={f.category} onChange={set('category')}>{CATEGORIES.map((c) => <option key={c} value={c}>{t(c)}</option>)}</select>
        </label>
        <label className="form">
          {t('Unit')}
          <select value={f.unit} onChange={set('unit')}>{UNITS.map((u) => <option key={u} value={u}>{u}</option>)}</select>
        </label>
      </div>
      <div className="grid-2">
        <label className="form">
          {t('Low stock alert at ({u})', { u: f.unit })}
          <input type="number" inputMode="decimal" min="0" step="any" value={f.minQty} onChange={set('minQty')} placeholder="2" />
        </label>
        <label className="form">
          {t('Cost ₹ per {u}', { u: f.unit })}
          <input type="number" inputMode="decimal" min="0" step="any" value={f.cost} onChange={set('cost')} />
        </label>
      </div>
      {isNew && (
        <label className="form">
          {t('Opening stock ({u})', { u: f.unit })}
          <input type="number" inputMode="decimal" min="0" step="any" value={f.opening} onChange={set('opening')} placeholder="0" />
        </label>
      )}
      <label className="form">
        {t('Dish ingredient (switches dishes off when stock is 0)')}
        <select value={f.link} onChange={set('link')}>
          <option value="">{t('Not used in dishes (oil, gas, packaging…)')}</option>
          {isNew && <option value="auto">{match ? t('Same name: {x}', { x: match.name }) : t('Auto – match by name')}</option>}
          {isNew && !match && <option value="new">{t('+ Create ingredient “{x}”', { x: f.name || '…' })}</option>}
          {ingredients.filter((g) => !linkedElsewhere.has(g.id)).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
        </select>
      </label>
      {f.link && (
        <Switch checked={f.autoOff} onChange={(v) => setF({ ...f, autoOff: v })} label={t('Switch dishes off at 0 and on again when stock comes')} />
      )}
    </Modal>
  );
}

/* ---------- history ---------- */
function History({ items, reload }) {
  const t = useT();
  const [from, setFrom] = useState(ymd(new Date(Date.now() - 6 * 864e5)));
  const [to, setTo] = useState(ymd(new Date()));
  const [type, setType] = useState('');
  const [itemId, setItemId] = useState('');
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState('');

  useEffect(() => {
    setRows(null);
    setErr('');
    fetchStockMoves(new Date(from + 'T00:00:00'), new Date(new Date(to + 'T00:00:00').getTime() + 864e5))
      .then(setRows)
      .catch((e) => setErr(friendlyError(e)));
  }, [from, to, reload]);

  const list = (rows || []).filter((r) => (!type || r.type === type || (type === 'in' && r.type === 'opening')) && (!itemId || r.itemId === itemId));
  const sum = (k) => list.filter((r) => r.type === k).reduce((s, r) => s + (r.amount || 0), 0);

  function exportCsv() {
    const head = ['Date', 'Item', 'Type', 'Qty', 'Unit', 'Rate', 'Amount', 'Stock after', 'Supplier', 'Bill no', 'Reason', 'Note', 'By'];
    const data = list.map((r) => [when(r.createdAt), r.name, MOVE_TYPES[r.type]?.label, r.qty, r.unit, r.rate, r.amount, r.after, r.supplier, r.billNo, r.reason, r.note, r.by]);
    const csv = [head, ...data].map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' }));
    a.download = `stock_${from}_to_${to}.csv`;
    a.click();
  }

  return (
    <div>
      <div className="toolbar">
        <label className="inline">{t('From')} <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label className="inline">{t('To')} <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} /></label>
        <select value={type} onChange={(e) => setType(e.target.value)}>
          <option value="">{t('All entries')}</option>
          {['in', 'use', 'waste', 'adjust'].map((k) => <option key={k} value={k}>{t(MOVE_TYPES[k].label)}</option>)}
        </select>
        <select value={itemId} onChange={(e) => setItemId(e.target.value)}>
          <option value="">{t('All items')}</option>
          {items.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
        </select>
        {list.length > 0 && <button className="btn" onClick={exportCsv}>⬇ Excel (CSV)</button>}
      </div>
      {err && <div className="alert alert-error">{err}</div>}
      {!rows && !err && <Loader />}
      {rows && (
        <>
          <div className="inv-sums">
            <span>⬇ {t('Bought')}: <b>{rupee(sum('in') + sum('opening'))}</b></span>
            <span>🍳 {t('Used')}: <b>{rupee(sum('use'))}</b></span>
            <span className="text-red">🗑 {t('Wasted')}: <b>{rupee(sum('waste'))}</b></span>
          </div>
          {list.length === 0 ? (
            <Empty icon="🕘" title="No entries in these dates" />
          ) : (
            <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>{t('When')}</th><th>{t('Item')}</th><th>{t('Entry')}</th><th className="num">{t('Qty')}</th>
                    <th className="num">{t('Amount')}</th><th className="num">{t('Stock after')}</th><th>{t('Details')}</th><th>{t('By')}</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((r) => (
                    <tr key={r.id}>
                      <td className="nowrap">{when(r.createdAt)}</td>
                      <td><b>{r.name}</b></td>
                      <td><span className={`inv-mv inv-mv-${r.type}`}>{MOVE_TYPES[r.type]?.icon} {t(MOVE_TYPES[r.type]?.label || r.type)}</span></td>
                      <td className="num nowrap">{r.type === 'in' || r.type === 'opening' || (r.type === 'adjust' && r.qty >= 0) ? '+' : '−'}{fmtQty(Math.abs(r.qty), r.unit)}</td>
                      <td className="num">{r.amount ? rupee(r.amount) : '–'}</td>
                      <td className="num nowrap">{fmtQty(r.after, r.unit)}</td>
                      <td className="small">{[r.supplier, r.billNo && `#${r.billNo}`, r.reason && t(r.reason), r.note].filter(Boolean).join(' · ')}</td>
                      <td className="small">{r.by}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}
