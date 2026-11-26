// Inventory (raw material stock): units, categories and small helpers shared by the screen and the API.

export const UNITS = ['kg', 'g', 'L', 'ml', 'pcs', 'packet', 'dozen', 'box', 'bottle', 'tray'];
export const CATEGORIES = ['Vegetables', 'Dairy', 'Meat & Fish', 'Grocery', 'Spices', 'Oil & Ghee', 'Beverages', 'Bakery', 'Packaging', 'Cleaning', 'Gas & Fuel', 'Other'];
export const WASTE_REASONS = ['Spoiled', 'Expired', 'Spilled', 'Burnt', 'Staff meal', 'Other'];

/** in = purchase, use = taken for the kitchen, waste = thrown away, adjust = stock count correction, opening = first stock */
export const MOVE_TYPES = {
  in: { icon: '⬇', label: 'Stock in', sign: 1 },
  use: { icon: '🍳', label: 'Used', sign: -1 },
  waste: { icon: '🗑', label: 'Wasted', sign: -1 },
  adjust: { icon: '⚖', label: 'Count correction', sign: 0 },
  opening: { icon: '📦', label: 'Opening stock', sign: 1 },
};

export const round3 = (n) => Math.round((Number(n) || 0) * 1000) / 1000;

export function fmtQty(n, unit) {
  const v = round3(n);
  return `${Number.isInteger(v) ? v : v.toFixed(v < 10 ? 2 : 1).replace(/0+$/, '').replace(/\.$/, '')} ${unit || ''}`.trim();
}

/** 'out' | 'low' | 'ok' */
export function stockStatus(item) {
  const q = Number(item.qty) || 0;
  if (q <= 0) return 'out';
  if (item.minQty && q <= Number(item.minQty)) return 'low';
  return 'ok';
}

export const stockValue = (item) => Math.max(0, Number(item.qty) || 0) * (Number(item.cost) || 0);
