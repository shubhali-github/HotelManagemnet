// ONE hotel per app (one Firebase project per client). Inside it the hotel can have many BRANCHES.
//   hotels/main                      -> hotel: name, logo, colours, features, rules (set by super admin)
//   hotels/main/staff|leaves|customers|branches|counters   -> shared by all branches
//   hotels/main/branches/<branchId>/dishes|ingredients|tables|rooms|orders|bills|counters|audit|guestOrders
// The branch a person works in is kept in `tenant.branchId` (staff: their branch; owner: the branch picked in the switcher).
import { STAFF_EMAIL_DOMAIN } from './firebase-config.js';

export const HOTEL_ID = 'main';
export const tenant = { hotelId: HOTEL_ID, branchId: '', basename: '' };

/** Collections shared by the whole hotel (not per branch). */
const HOTEL_LEVEL = ['staff', 'leaves', 'customers', 'branches', 'hotelCounters'];

/**
 * Firestore path for a collection / document.
 *   hotelPath('staff')            -> hotels/main/staff
 *   hotelPath('orders', id)       -> hotels/main/branches/<current>/orders/<id>
 */
export function hotelPath(name, ...rest) {
  if (HOTEL_LEVEL.includes(name)) return ['hotels', HOTEL_ID, name === 'hotelCounters' ? 'counters' : name, ...rest];
  if (!tenant.branchId) throw new Error('No branch selected');
  return ['hotels', HOTEL_ID, 'branches', tenant.branchId, name, ...rest];
}

const KEY = 'hm-branch';
export function savedBranch() {
  try {
    return localStorage.getItem(KEY) || '';
  } catch {
    return '';
  }
}
export function rememberBranch(id) {
  tenant.branchId = id || '';
  try {
    localStorage.setItem(KEY, id || '');
  } catch {
    /* ignore */
  }
}

/** Link printed on a table QR code: /t/<branchId>/<tableId> */
export const tableQrUrl = (_hotel, tableId, branchId = tenant.branchId) => `${window.location.origin}/t/${branchId}/${tableId}`;
export const appUrl = (path = '') => `${window.location.origin}${path}`;

/**
 * Staff log in with a short Login ID (e.g. "ravi") -> ravi@main.<STAFF_EMAIL_DOMAIN> in Firebase Auth.
 * A full email (super admin) is used as it is.
 */
export function loginIdToEmail(loginId) {
  const id = String(loginId || '').trim().toLowerCase();
  if (id.includes('@')) return id;
  return `${id}@${HOTEL_ID}.${STAFF_EMAIL_DOMAIN}`;
}
