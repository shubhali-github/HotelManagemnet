// Billing rules, GST maths, bill numbers and printing (browser, Bluetooth via RawBT, USB/Serial).
// Pure helpers – no Firebase here.
import { billableItems } from './store/selectors.js';

/* ---------------- who may do what (set by the super admin per hotel) ---------------- */
export const DEFAULT_PERMS = {
  billRoles: ['admin', 'biller', 'waiter'], // make bill, print, take payment
  editRoles: ['admin', 'biller'], // change qty / remove items / add items at the bill
  cancelCookedRoles: ['admin', 'biller'], // cancel an item after the kitchen started it
  discountRoles: ['admin', 'biller'], // give a discount
  maxDiscountPct: 10, // biggest discount for non-admins (% of subtotal)
};
export const PERM_ROLES = ['biller', 'waiter', 'cook'];

export function perms(hotel) {
  return { ...DEFAULT_PERMS, ...(hotel?.perms || {}) };
}

/** can(hotel, profile, 'bill' | 'edit' | 'cancelCooked' | 'discount' | 'void') */
export function can(hotel, profile, action) {
  const role = profile?.role;
  // owner, super admin and a branch manager (for their branch) may do everything
  if (role === 'super' || role === 'admin' || role === 'manager') return true;
  if (action === 'void') return false; // only admin / manager can void a paid bill
  const p = perms(hotel);
  const list = { bill: p.billRoles, edit: p.editRoles, cancelCooked: p.cancelCookedRoles, discount: p.discountRoles }[action] || [];
  return list.includes(role);
}
export function maxDiscountPct(hotel, profile) {
  const role = profile?.role;
  return role === 'super' || role === 'admin' || role === 'manager' ? 100 : Number(perms(hotel).maxDiscountPct) || 0;
}

/** Short preset reasons – a reason turns a vague "cancelled" into a checkable record. */
export const CANCEL_REASONS = ['Guest changed mind', 'Wrong item entered', 'Item not served', 'Quality complaint', 'Duplicate entry'];
export const DISCOUNT_REASONS = ['Regular customer', 'Owner / staff', 'Complaint', 'Offer', 'Bulk order'];
export const VOID_REASONS = ['Duplicate bill', 'Wrong table billed', 'Payment failed', 'Billing mistake'];

/* ---------------- bill numbers ---------------- */
/** Indian financial year (April–March): 2026-27 */
export function fyOf(date = new Date()) {
  const d = new Date(date);
  const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
  return `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
}
/** e.g. "SP/26-27/42" – unique for the year, under 16 characters as GST rules need. */
export function billLabel(bill, hotel) {
  if (!bill?.seq) return '';
  const prefix = (bill.prefix ?? hotel?.billPrefix ?? '').toString().toUpperCase().slice(0, 4);
  return `${prefix ? prefix + '/' : ''}${bill.fy.slice(2)}/${bill.seq}`;
}

/* ---------------- maths ---------------- */
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export function taxModeOf(hotel) {
  if (hotel?.taxMode) return hotel.taxMode;
  // GST may only be charged with a GSTIN
  return Number(hotel?.gstPercent) > 0 && hotel?.gstin ? 'regular' : 'none';
}

/** Lines of the bill: same dish + same price merged. Keeps which order items make each line. */
export function billLines(orders) {
  const map = {};
  for (const o of orders)
    for (const i of billableItems(o)) {
      const k = `${i.dishId}|${i.price}`;
      if (!map[k]) map[k] = { k, dishId: i.dishId, name: i.name, price: Number(i.price) || 0, qty: 0, parts: [] };
      map[k].qty += i.qty;
      map[k].parts.push({ orderId: o.id, itemKey: i.key, qty: i.qty, status: i.status, direct: !!i.direct, createdAt: o.createdAt });
    }
  return Object.values(map);
}

/**
 * Full bill calculation.
 * discount = { type: 'amt' | 'pct', value }
 * Regular GST: CGST + SGST shown separately (never one merged line).
 * Composition: "Bill of Supply" – no tax may be collected from the guest.
 */
export function computeBill(orders, hotel, discount = { type: 'amt', value: 0 }) {
  const lines = billLines(orders);
  const subtotal = r2(lines.reduce((s, l) => s + l.price * l.qty, 0));
  const v = Math.max(0, Number(discount?.value) || 0);
  const disc = r2(Math.min(subtotal, discount?.type === 'pct' ? (subtotal * Math.min(v, 100)) / 100 : v));
  const taxable = r2(subtotal - disc);
  const mode = taxModeOf(hotel);
  const rate = mode === 'regular' ? Number(hotel?.gstPercent) || 0 : 0;
  const cgst = r2((taxable * rate) / 200);
  const sgst = cgst;
  const gross = taxable + cgst + sgst;
  const total = Math.round(gross);
  const roundOff = r2(total - gross);
  const clean = lines.map(({ k, dishId, name, price, qty }) => ({ k, dishId, name, price, qty, amt: r2(price * qty) }));
  const sig = JSON.stringify([clean.map((l) => [l.k, l.qty]), disc]);
  return { lines: clean, rawLines: lines, subtotal, discount: disc, taxable, taxMode: mode, rate, cgst, sgst, tax: r2(cgst + sgst), roundOff, total, sig };
}

/* ---------------- printer setup (saved on each phone / PC) ---------------- */
// mode: 'browser' (any printer that shows in the print dialog), 'rawbt' (Android + Bluetooth printer via the free RawBT app),
//       'serial' (Chrome on PC: USB or paired Bluetooth printer).  width: '58' | '80' | 'a4'
export function printPrefs(hotel) {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem('hm-print') || '{}');
  } catch {
    /* ignore */
  }
  return { mode: 'browser', width: hotel?.printWidth || '80', ...saved };
}
export function savePrintPrefs(p) {
  try {
    localStorage.setItem('hm-print', JSON.stringify(p));
  } catch {
    /* ignore */
  }
}
export const canSerial = () => typeof navigator !== 'undefined' && 'serial' in navigator;
export const isAndroid = () => typeof navigator !== 'undefined' && /android/i.test(navigator.userAgent);

/** Browser print with the right paper size. The receipt must be inside an element with class "print-area". */
export function printBrowser(width = '80') {
  const id = 'hm-page-size';
  document.getElementById(id)?.remove();
  const style = document.createElement('style');
  style.id = id;
  style.textContent =
    width === 'a4' ? '@page { size: A4; margin: 12mm; }' : `@page { size: ${width}mm auto; margin: 0; }`;
  document.head.appendChild(style);
  document.documentElement.dataset.paper = width;
  window.print();
}

/* ---------------- plain-text receipt for thermal printers (ESC/POS) ---------------- */
const ascii = (s) =>
  String(s ?? '')
    .replace(/₹/g, 'Rs.')
    .replace(/[–—]/g, '-')
    .normalize('NFKD')
    .replace(/[^\x20-\x7E]/g, '');
const padR = (s, n) => (s.length > n ? s.slice(0, n) : s + ' '.repeat(n - s.length));
const padL = (s, n) => (s.length > n ? s.slice(0, n) : ' '.repeat(n - s.length) + s);
const money = (n) => (Math.round(n * 100) % 100 === 0 ? String(Math.round(n)) : Number(n).toFixed(2));

/**
 * Receipt as rows: { t: text, a: 'c' | 'l', b: bold, big }
 * Thermal printers can't print Hindi/Marathi letters, so English names are used here.
 */
export function receiptRows(bill, hotel, { width = '80', copy = '' } = {}) {
  const cols = width === '58' ? 32 : 48;
  const rows = [];
  const line = (t = '', o = {}) => rows.push({ t: ascii(t), ...o });
  const rule = () => line('-'.repeat(cols));
  const kv = (k, v, o) => line(padR(ascii(k), cols - 12) + padL(ascii(v), 12), o);

  if (bill.taxMode === 'composition') line('Composition taxable person, not eligible to collect tax on supplies', { a: 'c' });
  line(hotel.name, { a: 'c', b: true, big: true });
  if (hotel.address) line(hotel.address, { a: 'c' });
  if (hotel.phone) line(`Ph: ${hotel.phone}`, { a: 'c' });
  if (hotel.gstin) line(`GSTIN: ${hotel.gstin}`, { a: 'c' });
  if (hotel.fssai) line(`FSSAI Lic. No: ${hotel.fssai}`, { a: 'c' });
  line(bill.taxMode === 'regular' ? 'TAX INVOICE' : bill.taxMode === 'composition' ? 'BILL OF SUPPLY' : 'BILL', { a: 'c', b: true });
  if (copy) line(`** ${copy} **`, { a: 'c', b: true });
  rule();
  kv(`Bill: ${billLabel(bill, hotel) || 'DRAFT'}`, bill.tableName || '');
  kv(new Date(bill.createdAt || Date.now()).toLocaleDateString('en-IN'), new Date(bill.paidAt || bill.createdAt || Date.now()).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }));
  if (bill.taxMode === 'regular') line('SAC: 996331 (Restaurant service)');
  rule();
  const wide = cols >= 48;
  const nameW = wide ? cols - 22 : cols - 12;
  line(padR('Item', nameW) + padL('Qty', wide ? 5 : 4) + (wide ? padL('Rate', 8) : '') + padL('Amt', wide ? 9 : 8), { b: true });
  for (const l of bill.lines) {
    const name = ascii(l.name);
    const tail = padL(String(l.qty), wide ? 5 : 4) + (wide ? padL(money(l.price), 8) : '') + padL(money(l.amt), wide ? 9 : 8);
    if (name.length <= nameW) line(padR(name, nameW) + tail);
    else {
      line(name.slice(0, cols));
      line(' '.repeat(nameW) + tail);
    }
  }
  rule();
  kv('Subtotal', money(bill.subtotal));
  if (bill.discount > 0) kv('Discount', '-' + money(bill.discount));
  if (bill.taxMode === 'regular') {
    if (bill.discount > 0) kv('Taxable value', money(bill.taxable));
    kv(`CGST @ ${bill.rate / 2}%`, money(bill.cgst));
    kv(`SGST @ ${bill.rate / 2}%`, money(bill.sgst));
  }
  if (bill.roundOff) kv('Round off', (bill.roundOff > 0 ? '+' : '') + money(bill.roundOff));
  rule();
  // double-size text: half the characters fit on a line
  line(padR('TOTAL Rs.', cols / 2 - 8) + padL(money(bill.total), 8), { b: true, big: true });
  if (bill.payment?.parts?.length) line(`Paid: ${bill.payment.parts.map((x) => `${x.method} ${money(x.amount)}`).join(' + ')}`, { a: 'c' });
  else if (bill.payment?.method) line(`Paid by ${bill.payment.method}`, { a: 'c' });
  else if (hotel.upi) line(`UPI: ${hotel.upi}`, { a: 'c' });
  line(hotel.footer || 'Thank you! Visit again', { a: 'c' });
  return rows;
}

/** ESC/POS bytes for most Bluetooth / USB thermal printers. */
export function escposBytes(rows) {
  const out = [0x1b, 0x40]; // initialise
  for (const r of rows) {
    out.push(0x1b, 0x61, r.a === 'c' ? 1 : 0); // align
    out.push(0x1b, 0x45, r.b ? 1 : 0); // bold
    out.push(0x1d, 0x21, r.big ? 0x11 : 0x00); // double size
    for (const ch of r.t) out.push(ch.charCodeAt(0) & 0x7f);
    out.push(0x0a);
  }
  out.push(0x1d, 0x21, 0, 0x1b, 0x45, 0, 0x1b, 0x61, 0);
  out.push(0x1b, 0x64, 4); // feed 4 lines
  out.push(0x1d, 0x56, 0x42, 0x00); // cut (ignored by printers without a cutter)
  return new Uint8Array(out);
}

/** Android: hands the receipt to the RawBT app, which prints to the paired Bluetooth printer. */
export function printRawBT(bytes) {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  window.location.href = `intent:base64,${btoa(bin)}#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;`;
}

/** Chrome on PC: USB or paired Bluetooth printer through Web Serial. Asks for the printer once. */
export async function printSerial(bytes) {
  if (!canSerial()) throw new Error('This browser cannot talk to printers directly. Use Chrome on a PC, or choose "Print dialog".');
  let [port] = await navigator.serial.getPorts();
  if (!port) port = await navigator.serial.requestPort();
  if (!port.readable) await port.open({ baudRate: 9600 });
  const writer = port.writable.getWriter();
  try {
    await writer.write(bytes);
  } finally {
    writer.releaseLock();
  }
}

/** Print using this device's printer setup. Browser mode needs a mounted .print-area. */
export async function printReceipt(bill, hotel, opts = {}) {
  const p = printPrefs(hotel);
  const width = opts.width || p.width;
  if (p.mode === 'browser') return printBrowser(width);
  const bytes = escposBytes(receiptRows(bill, hotel, { width: width === 'a4' ? '80' : width, copy: opts.copy }));
  if (p.mode === 'rawbt') return printRawBT(bytes);
  return printSerial(bytes);
}

/** Payment of a bill split by mode: [{ method, amount }] (works for single-mode bills too). */
export function paymentParts(bill) {
  if (bill?.payment?.parts?.length) return bill.payment.parts;
  return bill?.payment?.method ? [{ method: bill.payment.method, amount: bill.total }] : [];
}

/** WhatsApp e-bill: opens WhatsApp with the bill as text (no paper, no API needed). */
export function whatsappBillUrl(bill, hotel, phone) {
  const text = receiptRows(bill, hotel, { width: '58' })
    .map((r) => r.t)
    .join('\n');
  return `https://wa.me/91${phone}?text=${encodeURIComponent('```\n' + text + '\n```')}`;
}

/** Kitchen ticket (KOT) for a thermal printer in the kitchen. */
export function kotRows(order, { width = '80' } = {}) {
  const cols = width === '58' ? 32 : 48;
  const rows = [];
  const line = (t = '', o = {}) => rows.push({ t: ascii(t), ...o });
  line('KOT', { a: 'c', b: true, big: true });
  line(`${order.tableName}  ${new Date(order.createdAt || Date.now()).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}`, { a: 'c', b: true, big: true });
  line(`By: ${order.waiterName || ''}`, { a: 'c' });
  line('-'.repeat(cols));
  for (const i of order.items.filter((x) => ['new', 'cooking', 'delayed'].includes(x.status))) {
    line(`${i.qty} x ${i.name}`, { b: true, big: cols >= 48 });
    const extra = [i.spice, ...(i.tags || []), i.note].filter(Boolean).join(', ');
    if (extra) line(`   * ${extra}`);
  }
  line('-'.repeat(cols));
  if (order.note) line(`Note: ${order.note}`);
  return rows;
}
