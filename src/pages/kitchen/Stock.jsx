import { useState } from 'react';
import { useSelector } from 'react-redux';
import { DishImage, Empty, PageHead, Switch, VegMark } from '../../components/ui.jsx';
import { selectMenu } from '../../store/selectors.js';
import { setDishAvailable, setIngredientAvailable } from '../../services/api.js';
import { friendlyError } from '../../services/utils.js';
import { toast } from '../../store/index.js';
import { useT, useLang, localName, reasonText } from '../../i18n.js';

/** Quick on/off for ingredients (Paneer, Mushroom…) and single dishes. Used by cooks, waiters and admin. */
export default function Stock() {
  const ingredients = useSelector((s) => s.data.ingredients);
  const menu = useSelector(selectMenu);
  const role = useSelector((s) => s.auth.profile.role);
  const t = useT();
  const lang = useLang();
  const canEdit = role === 'admin' || role === 'manager' || role === 'super' || role === 'cook';
  const [q, setQ] = useState('');

  const run = (p, text) => p.then(() => toast(text, 'success', 2000)).catch((e) => toast(friendlyError(e), 'error'));
  const sortedIng = [...ingredients].sort((a, b) => (a.available === b.available ? a.name.localeCompare(b.name) : a.available ? 1 : -1));
  const dishes = menu.filter((d) => d.name.toLowerCase().includes(q.toLowerCase()));
  const off = menu.filter((d) => !d.isAvailable);

  return (
    <div>
      <PageHead
        title="Availability"
        sub={canEdit ? 'Switch off what is finished. Waiters see it disabled immediately.' : 'What the kitchen has switched off today.'}
      />

      {off.length > 0 && (
        <div className="alert alert-warn">
          <b>{t('{n} dish(es) not available:', { n: off.length })}</b> {off.map((d) => localName(d, lang)).join(', ')}
        </div>
      )}

      <section className="card">
        <h3>🥕 {t('Ingredients')}</h3>
        {ingredients.length === 0 ? (
          <p className="muted">No ingredients added yet{role === 'admin' || role === 'manager' || role === 'super' ? ' (Menu → Ingredients).' : '.'}</p>
        ) : (
          <div className="ing-grid">
            {sortedIng.map((i) => (
              <div key={i.id} className={`ing-tile ${i.available ? '' : 'is-off'}`}>
                <span>{localName(i, lang)}</span>
                <Switch
                  checked={i.available}
                  disabled={!canEdit}
                  label={i.available ? t('In stock') : t('Finished')}
                  onChange={(v) => run(setIngredientAvailable(i.id, v), `${localName(i, lang)} · ${v ? t('In stock') : t('Finished')}`)}
                />
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-head">
          <h3>🍛 {t('Dishes')}</h3>
          <input className="search" placeholder={t('Search…')} value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {dishes.length === 0 ? (
          <Empty title="No dishes" />
        ) : (
          <ul className="avail-list">
            {dishes.map((d) => (
              <li key={d.id} className={d.isAvailable ? '' : 'is-off'}>
                <DishImage dish={d} className="thumb" />
                <div className="grow">
                  <div><VegMark veg={d.veg} /> {localName(d, lang)}</div>
                  {!d.isAvailable && <div className="small text-danger">{reasonText(d, t, lang)}</div>}
                </div>
                <Switch
                  checked={d.available !== false}
                  disabled={!canEdit}
                  onChange={(v) => run(setDishAvailable(d.id, v), `${localName(d, lang)} · ${v ? t('In stock') : t('Not available')}`)}
                />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
