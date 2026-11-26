import { useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { selectIngredients, selectDishes } from '../store/selectors.js';
import { useT, useLang, localName } from '../i18n.js';
import { canSee } from '../screens.js';

/**
 * Red bar at the top of every staff screen while an ingredient (Mushroom, Paneer…)
 * or a single dish is marked not available, so nobody promises it to a guest.
 */
export default function StockAlert() {
  const ingredients = useSelector(selectIngredients);
  const dishes = useSelector(selectDishes);
  const hotel = useSelector((s) => s.data.hotel);
  const role = useSelector((s) => s.auth.profile?.role);
  const location = useLocation();
  const t = useT();
  const lang = useLang();

  const { outIngs, outDishes } = useMemo(() => {
    const onMenu = dishes;
    const outIngs = ingredients
      .filter((i) => i.available === false)
      .map((i) => ({ ...i, count: onMenu.filter((d) => (d.ingredientIds || []).includes(i.id)).length }));
    const outDishes = onMenu.filter((d) => d.available === false);
    return { outIngs, outDishes };
  }, [ingredients, dishes]);

  if (!outIngs.length && !outDishes.length) return null;
  const showLink = canSee(hotel, role === 'manager' ? 'admin' : role, 'availability') && location.pathname !== '/stock';

  return (
    <div className="stock-alert" role="alert">
      <span className="stock-alert-ic">⚠</span>
      <div className="stock-alert-text">
        {outIngs.map((i) => (
          <b key={i.id} className="stock-alert-item">
            {t('{x} not available', { x: localName(i, lang) })}
            {i.count > 0 && <small> · {t('{n} dishes off', { n: i.count })}</small>}
          </b>
        ))}
        {outDishes.length > 0 && (
          <b className="stock-alert-item">
            {t('Not available: {d}', { d: outDishes.slice(0, 6).map((d) => localName(d, lang)).join(', ') + (outDishes.length > 6 ? ` +${outDishes.length - 6}` : '') })}
          </b>
        )}
      </div>
      {showLink && (
        <Link to="/stock" className="stock-alert-link">
          {t('Turn on')} →
        </Link>
      )}
    </div>
  );
}
