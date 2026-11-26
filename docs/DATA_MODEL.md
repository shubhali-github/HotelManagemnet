# Data Model (Firestore)

Timestamps are written with `serverTimestamp()`; `sync.js` converts them to **milliseconds** in Redux.
`hid` = hotel ID (slug), `uid` = Firebase Auth user ID.

One hotel per Firebase project: the hotel id is always **`main`**.

## Top level
| Path | Fields | Notes |
|---|---|---|
| `settings/setup` | `{ at }` | exists = first super admin created |
| `superadmins/{uid}` | `name, email` | software owners |
| `hotels/main` | see below | **public read** – no secrets |
| `hotelPrivate/main` | `plan, ownerName, ownerPhone, notes` | super only |

### `hotels/main`
| Field | Type | Set by | Meaning |
|---|---|---|---|
| name, logo (dataURL), headerColor, brandColor, bgColor, footerText, footerColor | string | super | branding |
| features | map bool | super | `staffLogin` ('individual'/'shared'), leave, qrOrdering, billing, reports, availability, crm |
| screens | map role→[keys] | super | menu per role (`screens.js`) |
| screensKnown | [keys] | super | screens that existed at last save |
| perms | map | super | `billRoles, editRoles, cancelCookedRoles, discountRoles` (role arrays), `maxDiscountPct` |
| active, validTill | bool, date | super | subscription on/off |
| address, phone, gstin, gstPercent, upi, footer | | admin | bill header/footer |
| taxMode | 'regular' \| 'composition' \| 'none' | admin | GST type of the bill |
| fssai | 14 digits | admin | printed on bill |
| billPrefix | ≤4 chars | admin | `SP` → `SP/26-27/42` |
| printWidth | '58' \| '80' \| 'a4' | admin | default paper |
| maxBranches | number | super | how many branches the owner may create |
| branchMode | 'owner' \| 'managers' | super | only owner manages branches, or Branch Managers allowed |
| billSeries | 'single' \| 'branch' | super | one bill-number series, or one per branch |

## Hotel-wide: `hotels/main/…`
### `branches/{branchId}`
`name, address, phone, gstin, fssai, upi, billPrefix, active, sort` – bill details here override the hotel's.

### `counters/{fy}` (only when `billSeries == 'single'`)
`{ next, lastBranch }` – next bill number of the hotel-wide series.

### `staff/{uid}`
`name, role ('admin' = owner | 'manager' | 'biller' | 'waiter' | 'cook'), branchId ('' for owner), designation, phone,
active, hasLogin, loginId, shared, salary?, joinedOn`

### `leaves/{id}`
`staffId, staffName, branchId, from, to, type, reason, status ('pending'|'approved'|'rejected'), createdAt`

### `customers/{mobile}` (shared by all branches)
`phone, name, visits, spent, firstVisit, lastVisit, lastBillNo`

## Per branch: `hotels/main/branches/{branchId}/…`

### `dishes/{id}`
`name, nameHi, nameMr, category, price, veg, image (url/dataURL), ingredientIds[], available, orderCount, prepMin,
direct (packaged – skip kitchen), code (short search code), description`

### `ingredients/{id}`
`name, nameHi, nameMr, available`

### `rooms/{id}`
`name, rows, cols, rowLabels[], prefix, sort`

### `tables/{id}`
`name, seats, area, roomId, row, col, status ('free'|'occupied'), billId (current unpaid bill, '' when none)`

### `orders/{id}` (one KOT)
| Field | Meaning |
|---|---|
| tableId, tableName | |
| waiterId, waiterName | acting waiter (shared mode = picked name) |
| source | 'waiter' \| 'qr' \| 'bill' (added at counter) \| 'move' |
| guestOrderId | when from QR |
| note | order note |
| status | 'open' \| 'ready' \| 'served' \| 'cancelled' \| 'closed' (paid) |
| items[] | see below |
| billId, billNo, payment {method, parts?, total}, closedAt | set when paid |
| createdAt, updatedAt | |

`items[]`:
`key, dishId, name, nameHi, nameMr, price, veg, qty, spice, tags[], note, status, cookMsg, etaMin, updatedAt,
direct?` and when relevant:
* cancel: `cancelReason, cancelledBy, cancelledAt, cancelStage ('beforeKitchen'|'afterKitchen'|'packaged'|'unavailable'), prevStatus`
* move: `movedTo` (old line, status 'moved'), `movedFrom` (new line)

Item status: `new → cooking → ready → served`, or `delayed` (with `etaMin`), `unavailable`, `cancelled`, `moved`.
**Lines are never removed** (rules check the array does not shrink).

### `bills/{fy_seq}` e.g. `2026-27_42` (also `branchId`, `branchName`)
| Field | Meaning |
|---|---|
| fy, seq, prefix, billNo | number data (immutable) |
| tableId, tableName, orderIds[] | |
| lines[] `{k, dishId, name, price, qty, amt}` | merged lines |
| subtotal, discount, discountReason, taxable, taxMode, rate, cgst, sgst, tax, roundOff, total | money |
| sig | fingerprint of lines+discount (detects change after print) |
| status | 'unpaid' → 'paid' → ('void') |
| rev | revision, +1 on every content change |
| printCount, lastPrintAt | |
| payment `{method, parts?[{method, amount}]}`, paidAt, paidBy, paidByName | |
| customer `{phone, name}` | optional |
| createdAt, createdBy, createdByName | |
| voidReason, voidedBy, voidedByName, voidedAt | admin void |

### `counters/{fy}` (only when `billSeries == 'branch'`)
`{ next, lastBranch }` – next bill sequence of this branch for the financial year (April–March).

### `audit/{id}` (write-once)
`type ('cancel'|'discount'|'billEdit'|'reprint'|'void'|'paid'|'addAtBill'|'move'), by (uid), byName, role, actor,
at, billId, billNo, tableName, orderId, item, qty, amount, reason, stage, before, after, afterPrint, method, count, toTable`

### `guestOrders/{id}`
`tableId, tableName, guestUid, guestName, note, items[], status ('pending'|'accepted'|'rejected'), createdAt,
reason?, orderId?`

## Indexes
Only single-field queries are used today (`createdAt` range, `at` range, `status in`, `lastVisit` order), which need no
composite index. If Firestore shows "requires an index" with a link, create it and copy it into `firestore.indexes.json`.
