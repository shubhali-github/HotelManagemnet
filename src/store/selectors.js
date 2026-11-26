import { createSelector } from '@reduxjs/toolkit';

export const selectUser = (s) => s.auth.profile;
export const selectDishes = (s) => s.data.dishes;
export const selectIngredients = (s) => s.data.ingredients;
export const selectTables = (s) => s.data.tables;
export const selectOrders = (s) => s.data.orders;
export const selectStaff = (s) => s.data.staff;
export const selectHotel = (s) => s.data.hotel;
export const selectFeatures = (s) => s.data.hotel.features;
/** feature('leave') etc. Super admin always sees everything except what is truly off. */
export const hasFeature = (state, key) => !!state.data.hotel.features?.[key];

// Usual Indian menu order; any other category goes after these, A-Z.
const CATEGORY_ORDER = ['starters', 'soups', 'main course', 'breads', 'rice', 'biryani', 'chinese', 'desserts', 'beverages'];
export function categoryRank(c = '') {
  const i = CATEGORY_ORDER.indexOf(c.trim().toLowerCase());
  return i === -1 ? CATEGORY_ORDER.length : i;
}
export const byCategory = (a = '', b = '') => categoryRank(a) - categoryRank(b) || a.localeCompare(b);

/**
 * Dishes with an "isAvailable" flag and a reason.
 * A dish is disabled when it is switched off, or when one of its ingredients
 * (e.g. Paneer, Mushroom) is marked not available.
 */
/** Pure version (also used by the guest QR page). */
export function buildMenu(dishes, ingredients) {
  const ing = Object.fromEntries(ingredients.map((i) => [i.id, i]));
  return dishes
    .map((d) => {
      const missing = (d.ingredientIds || []).map((id) => ing[id]).filter((i) => i && i.available === false);
      const isAvailable = d.available !== false && missing.length === 0;
      const reason =
        d.available === false ? 'Not available today' : missing.length ? `${missing.map((m) => m.name).join(', ')} not available` : '';
      return { ...d, isAvailable, reason, missing };
    })
    .sort((a, b) => byCategory(a.category, b.category) || a.name.localeCompare(b.name));
}
export const selectMenu = createSelector([selectDishes, selectIngredients], buildMenu);

export const selectCategories = createSelector([selectDishes], (dishes) =>
  [...new Set(dishes.map((d) => d.category).filter(Boolean))].sort(byCategory)
);

/** All-time ranking by how many times each dish was ordered. Packaged items (water bottle, cold drink) are not "dishes" – left out. */
export const selectTopDishes = createSelector([selectDishes], (dishes) =>
  [...dishes].filter((d) => (d.orderCount || 0) > 0 && !d.direct).sort((a, b) => (b.orderCount || 0) - (a.orderCount || 0))
);

/** Rank map: dishId -> 1, 2, 3 ... (only for ordered dishes) */
export const selectRankMap = createSelector([selectTopDishes], (top) =>
  Object.fromEntries(top.map((d, i) => [d.id, i + 1]))
);

export const ACTIVE_ITEM = ['new', 'cooking', 'delayed'];

/** Orders still running (not closed / cancelled). */
export const selectOpenOrders = createSelector([selectOrders], (orders) =>
  orders.filter((o) => o.status !== 'closed' && o.status !== 'cancelled')
);

export const selectOrdersByTable = createSelector([selectOpenOrders], (orders) => {
  const map = {};
  for (const o of orders) (map[o.tableId] ||= []).push(o);
  return map;
});

/** Line total that the customer pays (unavailable / cancelled items are free). */
export function billableItems(order) {
  return (order.items || []).filter((i) => !['unavailable', 'cancelled', 'moved'].includes(i.status));
}
export function orderTotal(order) {
  return billableItems(order).reduce((s, i) => s + i.price * i.qty, 0);
}
