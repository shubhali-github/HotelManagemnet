# API Reference

There is **no custom backend**. "API" = the functions in `src/services/api.js` (all database writes and one-off reads)
plus pure helpers in `billing.js`, `screens.js`, `tenant.js`, `selectors.js`, `utils.js`.
Pages must call these – never Firestore directly – so rules, audit and offline handling stay in one place.

Helpers inside api.js: `hcol(name)` = `hotels/<hid>/<name>`, `hdoc(name,id)`, `now()` = serverTimestamp,
`overallStatus(items, prev)` = order status from its items.

---
## Auth
| Function | Does |
|---|---|
| `login(loginId, password)` | staff login (`loginId@<hid>.hotelstaff.app`) or super (email) |
| `logout()` | |
| `guestLogin()` | anonymous sign-in for QR guests |
| `setupSuperAdmin({name,email,password})` | first run: creates account + `superadmins/{uid}` + `settings/setup` |

## Hotel & branches
| Function | Does |
|---|---|
| `createHotel({admin, priv, firstBranch, ...hotel})` | super: creates `hotels/main`, `hotelPrivate/main`, `branches/b1`, owner login |
| `updateHotel(data, priv)` | super: public + private fields |
| `fetchHotelPrivate()` | super |
| `addHotelAdmin({name, loginId, password})` | extra owner (admin) login |
| `saveHotel(data)` | owner edits hotel bill details (rules allow only those fields) |
| `saveBranch(id\|null, data)` | owner adds/edits a branch; manager edits own branch's bill details |
| `selectBranch(id)` (sync.js) | owner switches the working branch (restarts branch listeners) |
| `SUPER_FIELDS`, `PRIVATE_FIELDS` | field lists |

## Staff & leave
`createStaff({loginId, password, hasLogin, ...profile})`, `updateStaff(id, data)`,
`addLeave(data)`, `updateLeave(id, data)`, `deleteLeave(id)`

## Menu, stock, tables
| Function | Notes |
|---|---|
| `saveDish(id\|null, data)`, `deleteDish(id)`, `setDishAvailable(id, bool)` | dish fields in DATA_MODEL |
| `saveIngredient`, `deleteIngredient`, `setIngredientAvailable` | |
| `saveTable(id, data)`, `deleteTable(id)`, `setTableStatus(id, status)` | |
| `saveRoom(id, data)`, `deleteRoom(id, tables)`, `fillRoom(room, cells, seats)` | room grid → tables |

## Orders
| Function | Notes |
|---|---|
| `placeOrder({table, items, note, waiter, source, guestOrderId}, batch?)` | new KOT; `items[].direct` → served; increments `orderCount`; marks table occupied. **Offline: returns immediately, write is queued.** |
| `updateOrderItem(orderId, itemKey, patch, {alsoDisableDish})` | transaction; status changes by cook/waiter; adjusts `orderCount` when an item becomes unavailable/cancelled |
| `updateAllItems(orderId, fromStatuses, toStatus)` | "All ready for T4" etc. |
| `cancelItem(orderId, itemKey, {qty, reason, actor})` | **use this for cancels**: partial qty split, keeps the line as `cancelled` with reason/stage, audit `cancel` |
| `moveItems({fromTable, orders, picks:[{orderId,itemKey,qty}], toTable, actor})` | transfer / merge / split; audit `move` |
| `fetchOrders(from, to, branchId?)` | orders created in range (reports) |
| `fetchUnbilled(before)` | open/ready/served orders older than `before` (leakage check) |

## QR guest orders
`createGuestOrder({table, items, note, guestName})`, `acceptGuestOrder(guestOrder, {menu, tables, waiter})`
(re-prices from current menu), `rejectGuestOrder(id, reason, waiter)`

## Billing
| Function | Notes |
|---|---|
| `saveBill({table, orders, calc, discountReason, payment, actor, customer})` | **one transaction**: re-reads orders and checks `calc.sig` still matches; first time → takes next number from `counters/<fy>` and creates `bills/<fy>_<seq>`; later → updates (rev+1 if content changed, audit `billEdit`); `payment` → bill paid, orders closed, table free, customer visit/spend updated, audit `paid`. Returns `{id, billNo}`. |
| `markPrinted(bill)` | `printCount+1`; audit `reprint` from the 2nd print |
| `voidBill(bill, reason)` | admin; bill → void, orders reopen, table occupied, audit `void` |
| `fetchRange(name, from, to, field='createdAt', branchId?)` | bills / audit (`field:'at'`) in a date range; `branchId` for another branch (owner reports) |
| `logAudit(type, data, tx?)` | write-once audit line (inside a transaction/batch when given) |

## Customers
`fetchCustomers()`, `getCustomer(phone)`, `saveCustomer(phone, data)`

---
## `billing.js` (pure – unit-test friendly)
| Export | Purpose |
|---|---|
| `DEFAULT_PERMS`, `perms(hotel)`, `can(hotel, profile, 'bill'\|'edit'\|'cancelCooked'\|'discount'\|'void')`, `maxDiscountPct(hotel, profile)` | permissions (admin/super always true; void = admin only) |
| `CANCEL_REASONS`, `DISCOUNT_REASONS`, `VOID_REASONS` | preset reasons |
| `fyOf(date)` → `'2026-27'`, `billLabel(bill, hotel)` → `'SP/26-27/42'` | numbering |
| `taxModeOf(hotel)` | regular only with GSTIN + GST% |
| `billLines(orders)`, `computeBill(orders, hotel, {type:'amt'\|'pct', value})` | totals: subtotal, discount, taxable, cgst, sgst, roundOff, total, sig |
| `paymentParts(bill)` | `[{method, amount}]` for single or split payment |
| `printPrefs(hotel)`, `savePrintPrefs(p)` | device printer `{mode:'browser'\|'rawbt'\|'serial', width}` |
| `printBrowser(width)`, `printRawBT(bytes)`, `printSerial(bytes)`, `printReceipt(bill, hotel, {copy})` | printing |
| `receiptRows(bill, hotel, {width, copy})`, `kotRows(order, {width})`, `escposBytes(rows)` | thermal text |
| `whatsappBillUrl(bill, hotel, phone)` | `https://wa.me/91…?text=` e-bill |

## `screens.js`
`ROLES`, `SCREENS` (`key, path, icon, label, feature?, allowed[], defaults[]`), `defaultScreens()`,
`canSee(hotel, role, key)`, `visibleScreens(hotel, profile)`, `homePath(hotel, profile)`, `effectiveScreens(hotel)`,
`ALL_SCREEN_KEYS`.

## `tenant.js`
`HOTEL_ID` ('main'), `tenant` ({branchId}), `hotelPath(name, ...)` (hotel-wide vs branch path), `savedBranch()`,
`rememberBranch(id)`, `tableQrUrl(hotel, tableId, branchId)`, `appUrl(path)`, `loginIdToEmail(loginId)`.

## `store/selectors.js`
`selectMenu` (dishes + `isAvailable`, `reason`, `missing` ingredients), `selectCategories`, `selectTopDishes`,
`selectRankMap`, `selectOpenOrders`, `selectOrdersByTable`, `billableItems(order)`, `orderTotal(order)`.

## `services/utils.js`
`rupee(n)`, `timeAgo(ms)`, `fmtTime`, `fmtDate`, `todayISO()`, `leaveDays(l)`, `compressImage(file,max,q,type)`,
`ding()`, `friendlyError(e)`, `dishStyle(dish)`, `matchDish(dish, query)` (name / Hindi / initials "pbm" / word starts / code).

## `i18n.js`
`useT()` → `t('English text', {vars})` (dictionary keyed by English), `useLang()`, `localName(item, lang)`, `reasonText`.

## Errors
Throw `Error('human message')` from api functions; pages show `toast(friendlyError(e), 'error')`.
Firestore `permission-denied` → "publish firestore.rules"; offline → "No internet…".
