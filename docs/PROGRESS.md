# Progress & Changelog

_Last updated: 25 Nov 2026_

## Status
| Area | Status | Tested how |
|---|---|---|
| Multi-hotel super admin, branding, features, screen access | ✅ | preview harness screenshots |
| Staff, roles (admin/biller/waiter/cook), shared waiter mode | ✅ | preview |
| Leave management | ✅ | preview |
| Menu, photos, Hindi/Marathi, short codes, packaged items | ✅ | preview |
| Rooms × tables grid, QR codes | ✅ | preview + real QR generated |
| Orders, kitchen, alerts, not available / delayed | ✅ | preview |
| QR guest ordering with language choice | ✅ | preview |
| Billing: numbers, GST modes, discount limits, edit with reason, add item, void, reprint | ✅ | preview + receipt text unit check |
| Move / split / merge tables, split payment, per-person | ✅ | preview |
| Customer book + WhatsApp e-bill | ✅ | preview |
| Thermal printing (browser 58/80/A4, RawBT, Web Serial), KOT print | ✅ code / 🟡 needs real printer test | print-media screenshot, ESC/POS text check |
| Day end report | ✅ | preview |
| Activity & leakage | ✅ | preview |
| Offline order queue + banners | ✅ code / 🟡 real-device test | preview offline mode |
| Firestore rules | ✅ published to `hotel-manager-c5bb3` | console publish + reload check |
| Real `npm run build` | 🟡 pending | dev PC (network) |
| Automated tests | ⚪ none yet | – |

## Known issues / watch list
1. Not yet built with the real Vite toolchain in this cycle – run `dev.bat` first and fix any import error.
2. Bills listener loads only today's bills (business day from 4 AM); a table billed but unpaid across 4 AM won't show
   its bill until reopened.
3. A bill voided on a later day reopens orders from an earlier day, which are not in today's listener.
4. Thermal ESC/POS text is ASCII (English); Hindi needs the print-dialog mode.
5. RawBT auto-print of KOT is not possible (Android needs a tap); auto-print works only with Web Serial.
6. Totals are verified client-side + flagged in Activity; server-side verification needs Cloud Functions.
7. Hotels without `taxMode` and without GSTIN now bill **without** GST (correct by law) – tell existing clients.

## Changelog

### 2026-11-26 – Inventory

- New **Inventory** screen (`/inventory`, `pages/admin/Inventory.jsx`), feature `inventory` (on by default), screen key `inventory` (owner / manager by default; super admin can give it to biller or cook).
- Stock items `branches/{bid}/inventory`: name (+ Hindi / Marathi), category, unit, qty, minQty (low alert), cost, optional link to a dish ingredient.
- Every change is a line in `branches/{bid}/stockMoves` (in / use / waste / adjust / opening) – never edited or deleted. Count correction only by owner / manager.
- Linked ingredient: stock reaching 0 switches the ingredient (and its dishes) off (`offByStock`); new stock switches it back on, unless someone switched it off by hand.
- Tiles: stock value, low, out, this month's purchases and wastage. History with dates, filters and CSV. Dashboard shows "N stock items low or finished".

### 2026-11-25 – Several guests at one table, changes after ordering

- **Red “not available” bar** on top of every staff screen when an ingredient or dish is switched off (`StockAlert.jsx`).
- **QR orders grouped by table**: 2+ pending orders from one table are shown together; dishes ordered from more than one phone get “⚠ Also in another order”; “Confirm all”.
- **Already ordered at this table** on the guest page. Staff devices keep `tables/{id}.guestView` (dish, plates, stage – no names or prices) up to date (`useTableViewSync.js`).
- **Guest can cancel** their own QR order while it is still waiting for a waiter (status `withdrawn`). Confirming now runs in a transaction, so a withdrawn or already-confirmed order cannot be sent twice.
- **🙋 Call waiter** on the guest page: a `guestOrders` doc with `kind: 'request'` and a short message; waiters see it on top of QR Orders with a sound and tap Done.
- **✎ Change** on a dish the kitchen has not started (plates, spice, requests) – `changeOrderItem`; logged as “Dish changed before kitchen”.
- **Kitchen**: a dish cancelled while new / cooking stays in red “CANCELLED – stop” with a sound until the cook taps OK; changed dishes show “CHANGED by waiter”. Packaged items no longer show on the kitchen screen.
- Rules: guest request / withdraw on `guestOrders`; staff may write `guestView` on tables.

### 2026-11-25 – Fixes
* Packaged items (water bottle, cold drink) no longer appear in “Most ordered / Today's favourites / Popular”.
* Kitchen “N/A”: cook can tick “Mushroom finished” → the ingredient is switched off and every dish using it is disabled for new orders.

### 2026-11-25 – QR order edit & sample dishes
* Waiter can edit a QR order (qty, remove, add dishes, notes) before confirming; guest sees the final order.
* Menu: “✨ Sample dishes” adds 25 dishes with photos to the current branch (skips existing).

### 2026-11-25 – One hotel, many branches
* Removed multi-hotel links (`/h/<id>`). One hotel per app; same URL for super admin, owner and staff.
* Branches: own menu, tables, rooms, orders, bills, audit, QR (`/t/<branch>/<table>`); staff/leaves/customers shared.
* Super admin: max branches, who manages (owner only / owner + Branch Managers), bill series (single / per branch).
* Owner branch switcher; Branches screen; Day end "All branches"; staff page with branch; manager Settings = branch details.
* Rules rewritten for branch isolation. Deployed to https://hotel-manager-c5bb3.web.app

### 2026-11-25 – Research round
* Move/split/merge tables (`moveItems`), split payment (Cash+UPI+Card), per-person amount.
* Customer mobile on bill → `customers` book, visit #, spend; "Paid + WhatsApp bill"; Customers screen (regulars,
  top spenders, we-miss-you WhatsApp, CSV).
* Day end (Z) report screen + print.
* Kitchen KOT print per order + auto-print (Web Serial).
* Offline: orders queue, red banner, billing disabled with explanation.
* Quick dish search by initials / short code; Menu "Short code" field.
* Feature flag `crm`; screens `dayEnd`, `customers`; rules for `customers`.
* Docs folder created (this).

### 2026-11-24 – Billing & anti-fraud
* Biller role + Billing screen; bill numbers per FY; GST regular/composition/none; FSSAI; SAC.
* Edit bill with reasons, add items at counter, packaged items skip kitchen.
* Locked paid bills, admin void, DUPLICATE reprint, discount limits, audit log, Activity & leakage page.
* Fixed: sales double counted in Orders report; owner data was public; any staff could change prices/close orders.
* Thermal printing 58/80/A4, RawBT, Web Serial. Rules hardened and published.

### Earlier (Nov 2026)
Base app, Firebase project, bilingual PDF guides, super admin & multi-hotel, photos, languages, rooms grid,
branding/footer/screen access, custom domains removed.
