import { useState } from 'react';
import { useSelector } from 'react-redux';
import { DishImage, Empty, Modal, PageHead, Switch, VegMark } from '../../components/ui.jsx';
import { selectCategories, selectMenu, selectRankMap } from '../../store/selectors.js';
import { deleteDish, deleteIngredient, saveDish, saveIngredient, setDishAvailable } from '../../services/api.js';
import { compressImage, friendlyError, rupee } from '../../services/utils.js';
import { toast } from '../../store/index.js';
import { loadSampleDishes } from '../../services/seed.js';
import { useT, useLang, localName, reasonText } from '../../i18n.js';

const EMPTY = { name: '', nameHi: '', nameMr: '', category: '', price: '', veg: true, description: '', image: '', ingredientIds: [], prepMin: 15, spicy: false };

export default function Menu() {
  const menu = useSelector(selectMenu);
  const categories = useSelector(selectCategories);
  const ranks = useSelector(selectRankMap);
  const ingredients = useSelector((s) => s.data.ingredients);
  const t = useT();
  const lang = useLang();
  const [cat, setCat] = useState('All');
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState(null);
  const [ingOpen, setIngOpen] = useState(false);
  const [sampling, setSampling] = useState(false);

  async function addSamples() {
    if (!confirm(t('Add about 25 sample Indian dishes with photos (Paneer, Biryani, Saoji Chicken, Naan…)? Dishes you already have are not changed – only a missing photo is added. You can edit or delete them later.'))) return;
    setSampling(true);
    try {
      const r = await loadSampleDishes(menu, ingredients);
      toast(t('{a} dishes added, {p} photos added', { a: r.added, p: r.photos }), 'success', 5000);
    } catch (e) {
      toast(friendlyError(e), 'error');
    }
    setSampling(false);
  }

  const list = menu.filter(
    (d) => (cat === 'All' || d.category === cat) && `${d.name} ${d.nameHi || ''} ${d.nameMr || ''}`.toLowerCase().includes(q.toLowerCase())
  );

  return (
    <div>
      <PageHead title="Menu" sub={`${menu.length} dishes · ${menu.filter((d) => !d.isAvailable).length} not available now`}>
        <button className="btn" onClick={addSamples} disabled={sampling}>{sampling ? '…' : t('✨ Sample dishes')}</button>
        <button className="btn" onClick={() => setIngOpen(true)}>{t('🥕 Ingredients')}</button>
        <button className="btn btn-primary" onClick={() => setEdit({ ...EMPTY, category: cat === 'All' ? '' : cat })}>{t('+ Add dish')}</button>
      </PageHead>

      <div className="toolbar">
        <input className="search" placeholder={t('Search dishes…')} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="chips">
        {['All', ...categories].map((c) => (
          <button key={c} className={`chip ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>{t(c)}</button>
        ))}
      </div>

      {list.length === 0 ? (
        <Empty icon="🍛" title="No dishes yet">Click “Add dish”, or load the sample menu from the Dashboard.</Empty>
      ) : (
        <div className="dish-grid">
          {list.map((d) => (
            <div key={d.id} className={`dish-card ${d.isAvailable ? '' : 'is-off'}`}>
              <div className="dish-media">
                <DishImage dish={d} />
                {ranks[d.id] && ranks[d.id] <= 10 && <span className="rank-pill">#{ranks[d.id]} most ordered</span>}
                {!d.isAvailable && <span className="off-ribbon">{reasonText(d, t, lang)}</span>}
              </div>
              <div className="dish-body">
                <div className="row between">
                  <h4><VegMark veg={d.veg} /> {localName(d, lang)}</h4>
                  <b>{rupee(d.price)}</b>
                </div>
                <div className="muted small">{d.category} · ordered {d.orderCount || 0}×</div>
                {(d.ingredientIds || []).length > 0 && (
                  <div className="tiny-chips">
                    {d.ingredientIds.map((id) => {
                      const ing = ingredients.find((i) => i.id === id);
                      return ing ? <span key={id} className={ing.available ? '' : 'off'}>{ing.name}</span> : null;
                    })}
                  </div>
                )}
                <div className="row between dish-actions">
                  <Switch
                    checked={d.available !== false}
                    label={d.available !== false ? t('On menu') : t('Off')}
                    onChange={(v) => setDishAvailable(d.id, v).catch((e) => toast(friendlyError(e), 'error'))}
                  />
                  <button className="btn btn-sm" onClick={() => setEdit({ ...EMPTY, ...d })}>{t('Edit')}</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {edit && <DishForm initial={edit} categories={categories} ingredients={ingredients} onClose={() => setEdit(null)} />}
      {ingOpen && <IngredientsModal ingredients={ingredients} onClose={() => setIngOpen(false)} />}
    </div>
  );
}

function DishForm({ initial, categories, ingredients, onClose }) {
  const [f, setF] = useState(initial);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  async function pickImage(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setF({ ...f, image: await compressImage(file) });
    } catch (err) {
      toast(err.message, 'error');
    }
  }
  const toggleIng = (id) =>
    setF({ ...f, ingredientIds: f.ingredientIds.includes(id) ? f.ingredientIds.filter((x) => x !== id) : [...f.ingredientIds, id] });

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const { id, isAvailable, reason, missing, orderCount, createdAt, updatedAt, ...rest } = f;
      await saveDish(id, { ...rest, name: rest.name.trim(), category: rest.category.trim(), price: Number(rest.price), prepMin: Number(rest.prepMin) || 0 });
      toast('Dish saved', 'success');
      onClose();
    } catch (err) {
      toast(friendlyError(err), 'error');
      setBusy(false);
    }
  }
  async function remove() {
    if (!confirm(`Delete ${f.name}? This cannot be undone.`)) return;
    await deleteDish(f.id).catch((e) => toast(friendlyError(e), 'error'));
    onClose();
  }

  return (
    <Modal
      wide
      title={f.id ? `Edit ${initial.name}` : 'Add dish'}
      onClose={onClose}
      footer={
        <>
          {f.id && <button className="btn btn-danger-soft mr-auto" onClick={remove}>Delete</button>}
          <button className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" form="dish-form" disabled={busy}>{busy ? 'Saving…' : 'Save dish'}</button>
        </>
      }
    >
      <form id="dish-form" className="dish-form" onSubmit={save}>
        <div className="image-picker">
          <DishImage dish={f} />
          <label className="btn btn-sm">
            📷 {f.image ? 'Change photo' : 'Add photo'}
            <input type="file" accept="image/*" hidden onChange={pickImage} />
          </label>
          {f.image && <button type="button" className="btn btn-sm btn-ghost" onClick={() => setF({ ...f, image: '' })}>Remove</button>}
          <input
            className="mini-input"
            placeholder="…or paste image link (https://…)"
            value={f.image?.startsWith('data:') ? '' : f.image || ''}
            onChange={(e) => setF({ ...f, image: e.target.value.trim() })}
          />
        </div>
        <div className="form form-2">
          <label className="span-2">Dish name (English)<input value={f.name} onChange={set('name')} required /></label>
          <label>नाम (हिंदी)<input value={f.nameHi || ''} onChange={set('nameHi')} placeholder="पनीर टिक्का" /></label>
          <label>नाव (मराठी)<input value={f.nameMr || ''} onChange={set('nameMr')} placeholder="पनीर टिक्का" /></label>
          <label>
            Category
            <input list="cats" value={f.category} onChange={set('category')} placeholder="Starters, Main Course…" required />
            <datalist id="cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
          </label>
          <label>Price (₹)<input type="number" min="0" step="1" value={f.price} onChange={set('price')} required /></label>
          <label>Short code <span className="muted small">(optional, for quick search e.g. PBM)</span><input value={f.code || ''} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) })} /></label>
          <label>
            Type
            <select value={f.veg ? 'veg' : 'nonveg'} onChange={(e) => setF({ ...f, veg: e.target.value === 'veg' })}>
              <option value="veg">🟢 Veg</option>
              <option value="nonveg">🔴 Non-veg</option>
            </select>
          </label>
          <label>Usual cooking time (min)<input type="number" min="0" value={f.prepMin} onChange={set('prepMin')} /></label>
          <div className="span-2 feature-row">
            <div className="grow">
              <b>📦 Packaged item – no kitchen</b>
              <div className="muted small">Water bottle, cold drink, papad, mouth freshener… goes straight to the bill, the cook doesn’t see it.</div>
            </div>
            <Switch checked={!!f.direct} onChange={(v) => setF({ ...f, direct: v })} />
          </div>
          <label className="span-2">Description<textarea rows={2} value={f.description} onChange={set('description')} /></label>
          <div className="span-2">
            <div className="label">Main ingredients <span className="muted small">(if one is out of stock, this dish is disabled for waiters)</span></div>
            <div className="chips">
              {ingredients.length === 0 && <span className="muted small">Add ingredients first (🥕 Ingredients button).</span>}
              {ingredients.map((i) => (
                <button type="button" key={i.id} className={`chip ${f.ingredientIds.includes(i.id) ? 'on' : ''}`} onClick={() => toggleIng(i.id)}>
                  {i.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      </form>
    </Modal>
  );
}

function IngredientsModal({ ingredients, onClose }) {
  const [name, setName] = useState('');
  const [nameHi, setNameHi] = useState('');
  const [nameMr, setNameMr] = useState('');
  async function add(e) {
    e.preventDefault();
    if (!name.trim()) return;
    await saveIngredient(null, { name: name.trim(), nameHi: nameHi.trim(), nameMr: nameMr.trim() }).catch((e) => toast(friendlyError(e), 'error'));
    setName('');
    setNameHi('');
    setNameMr('');
  }
  return (
    <Modal title="Ingredients" onClose={onClose}>
      <p className="muted small">Link these to dishes. When the cook marks e.g. “Mushroom” out of stock, every mushroom dish is disabled for waiters.</p>
      <form className="row gap wrap" onSubmit={add}>
        <input className="grow" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Paneer" />
        <input className="grow" value={nameHi} onChange={(e) => setNameHi(e.target.value)} placeholder="हिंदी (optional)" />
        <input className="grow" value={nameMr} onChange={(e) => setNameMr(e.target.value)} placeholder="मराठी (optional)" />
        <button className="btn btn-primary">Add</button>
      </form>
      <ul className="plain-list ing-list">
        {[...ingredients].sort((a, b) => a.name.localeCompare(b.name)).map((i) => (
          <li key={i.id} className="row between">
            <span>{i.name}{i.nameHi ? ` · ${i.nameHi}` : ''}{i.nameMr && i.nameMr !== i.nameHi ? ` · ${i.nameMr}` : ''}</span>
            <button className="icon-btn" onClick={() => confirm(`Delete ${i.name}?`) && deleteIngredient(i.id)}>🗑</button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
