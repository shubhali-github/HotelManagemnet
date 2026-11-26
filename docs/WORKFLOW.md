# Business Workflows

Each flow lists **who**, **screen**, **what happens in the database** and **the function** that does it.

---

## 1. Setting up a client (super admin) – one deployment per client
```mermaid
flowchart LR
  A[Open app URL → /setup: create super admin] --> B[Create hotel: name, logo, colours]
  B --> C[Features + screen access + billing rules]
  C --> D[Branches: how many, who manages, bill series]
  D --> E[Owner login + first branch]
  E --> F[Owner logs in at the same URL]
```
* `createHotel()` writes `hotels/main`, `hotelPrivate/main`, the first branch `branches/b1` and the owner account.
* Owner then: **Branches** (add branches up to the limit, address/GSTIN/FSSAI/prefix per branch), then per branch:
  menu, rooms & tables, staff (each staff member belongs to one branch), Settings.
* Branch switcher (top of the menu) – the owner works in one branch at a time; Day end can show **All branches**.
* If the super admin allowed **Branch Managers**, the owner creates a staff member with role *Branch manager* for a
  branch; that person manages only that branch.

---

## 2. Dine-in order → kitchen → serve
```mermaid
sequenceDiagram
  participant W as Waiter (phone)
  participant DB as Firestore
  participant K as Kitchen screen
  W->>DB: placeOrder() → orders/{id} status open, items new
  DB-->>K: live listener, sound + card
  K->>DB: updateOrderItem(cooking / ready / delayed+ETA / unavailable+reason)
  DB-->>W: alert "T4 ready", or "not available – choose another"
  W->>DB: updateOrderItem(served)
```
* Prices are taken from the **current menu** at send time (not from the phone's cart).
* Dish marked **Packaged – no kitchen** (water bottle, cold drink, papad) goes in as `served` and never shows in kitchen.
* `dishes.orderCount` increases on order, decreases on cancel → "Popular / ranking".
* Kitchen can print a **KOT** per order (🖨) or auto-print on a direct printer.

### Guest QR order
`/t/<branchId>/<tableId>` → guest picks language → menu → `createGuestOrder()` (status *pending*).
Waiter sees **QR Orders** → `acceptGuestOrder()` (re-prices from menu, creates a normal order) or `rejectGuestOrder()`.
**✎ Edit** before confirming: with the guest the waiter changes qty, removes / adds dishes, item notes and the guest note;
`acceptGuestOrder(g, {editedItems, note})` saves `edited: true` + `finalItems` so the guest's phone shows the final order.

### Several phones at one table
Every phone that scans the table QR sends its own guest order. **QR Orders** groups pending orders of one table in a
yellow box, marks a dish ordered from more than one phone ("⚠ Also in another order") and offers **Confirm all**.
`acceptGuestOrder` runs in a transaction, so an order is never sent twice (two waiters) or after the guest cancelled it.
Each guest page shows **Already ordered at this table** from `tables/{id}.guestView` – dish, plates and stage only –
kept up to date by staff devices (`useTableViewSync`).

### Guest changes after ordering
* Still waiting for a waiter → guest taps **✕ Cancel order** (`withdrawGuestOrder`, status *withdrawn*).
* Already confirmed → guest taps **🙋 Call waiter** (`createGuestRequest`, a `guestOrders` doc with `kind: 'request'`).
  Waiters get a sound and a blue card on QR Orders → **Done** (`markGuestRequestDone`). The guest never edits a bill.

### Adding more food later
Guest orders again from the QR, or the waiter opens the same table → sends another order (new KOT).
All open orders of a table make one bill; dishes already ready / served are not touched.

### Changing or cancelling a dish already sent
* Kitchen has **not started** it (New / ⏳) → waiter **✎ Change** (`changeOrderItem`: plates, spice, requests, note) –
  the cook hears a sound and sees "CHANGED by waiter"; or **Cancel item** with a reason.
* Kitchen **started / served** → only roles in *cancelCookedRoles* may cancel, with a reason; logged as
  "cancelled after kitchen".
* Any cancel of a dish that was New / ⏳ / Cooking stays on the kitchen screen in red **"CANCELLED – stop"** with a
  sound until the cook taps **OK, stopped** (`ackKitchenItem`).

---

## 3. Bill → payment (the money path)
```mermaid
flowchart TD
  O[Open orders of table] --> BM[BillModal: live bill]
  BM -->|Edit − / remove| R{Reason picked?}
  R -->|yes| C[cancelItem → item status cancelled + audit]
  BM -->|+ Add item| P[placeOrder source=bill]
  BM -->|Move / split| M[moveItems → other table]
  BM -->|Discount| D{≤ max % for role and reason?}
  BM -->|Print bill| S1[saveBill no payment → bill unpaid, number assigned → print → markPrinted]
  S1 -->|items changed later| S2[saveBill again → same number, rev+1, audit billEdit afterPrint]
  BM -->|Paid| S3[saveBill with payment → bill paid, orders closed, table free, customer updated]
  S3 --> W[optional print receipt / WhatsApp e-bill]
```
Key rules
* **Bill number** is given the first time the bill is printed or paid: `<fy>_<seq>` e.g. `2026-27_42`, shown as
  `SP/26-27/42`. Counter `counters/<fy>` and the bill are written in **one transaction**; Firestore rules check the
  number is exactly the next one.
* **Split payment**: Cash + UPI + Card amounts must add up to the total.
* **Per person**: shows total ÷ persons (information only, one invoice).
* **Split bill by items**: *Move / split* some items to another (empty) table and bill it separately.
* **Customer**: optional 10-digit mobile → `customers/<mobile>` visits & spend; "Paid + WhatsApp bill" opens WhatsApp
  with the bill text.
* After **Paid**, the bill is locked. Only the **admin** can **Void** it (reason required); the orders reopen so the
  table can be billed again with a new number. The old number stays as VOID.
* Reprint of a paid bill prints **DUPLICATE** and is logged.

---

## 4. Table transfer / merge / split
`MoveModal` (from BillModal) → `moveItems({fromTable, orders, picks, toTable})`
* All items → transfer. To a busy table → merge. Some items → split.
* Old lines stay as status `moved` (with `movedTo`), new order at target has `movedFrom`. Kitchen status is kept.
* If nothing billable is left, source table becomes free.

---

## 5. Kitchen "not available" & stock
* Cook marks item **N/A** with reason (optionally disables the dish) → waiter alerted → waiter removes it.
* In the N/A box the cook can tick **"Paneer finished"** → that ingredient is switched off → every dish using it is off.
* While any ingredient or dish is off, a **red bar** on top of every staff screen says so ("Mushroom not available ·
  2 dishes off") with **Turn on →**.
* Anyone allowed on **Availability** screen switches dishes/ingredients on/off; a dish whose ingredient is off is
  disabled automatically (`buildMenu`).

---

## 5b. Inventory (raw material stock)
* Owner / manager adds stock items (unit, low-stock level, cost, opening stock) – or **Create from my ingredients**.
* **Stock in** (qty, rate, supplier, supplier bill no.) → qty up, cost = last rate. **Use** / **Waste** (with reason) → qty down.
  **Count** (owner / manager) → enter the counted quantity, the difference is saved as a correction.
* Item linked to a dish ingredient: at 0 the ingredient and its dishes switch off (red bar for all staff);
  the next stock in switches them on again.
* History: every entry with who / when / amount; purchases and wastage in ₹; CSV for the accountant.

## 6. Day end (biller/admin)
**Day end** screen → choose date → `fetchRange('bills')` + `fetchOrders()` →
bill range, gross, discount, CGST, SGST, round off, net, payment modes, voids, cancels after kitchen, top dishes,
category, waiter, hourly. Print on thermal or A4.

## 7. Owner checks (admin)
* **Activity & leakage**: flags (cancel after kitchen, bill changed after print, reprints, discounts, voids, unbilled
  orders, missing bill numbers, paid total ≠ orders, price below menu) + per-person table + full audit log.
* **Orders** report & CSV export (bill no, cancel reason, payment).
* **Customers**: regulars, top spenders, "we miss you" (2+ visits, not seen 30 days) with WhatsApp button.

## 8. Staff & leave
Admin: Staff (designation, role, login on/off, active), Leaves approve/reject. Staff: **My Leave** apply.
Shared waiter mode: one tablet login, each waiter picks their name (`WaiterPicker`) – orders store the name.

## 9. Offline
Order taking continues offline (queued). Billing waits for internet; a red banner explains. When back online,
queued orders reach the kitchen automatically.
