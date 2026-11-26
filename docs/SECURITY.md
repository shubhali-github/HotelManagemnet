# Security & Anti-Fraud

## Layers
1. **Firestore rules** (`firestore.rules`) – the only real guard (anything in the browser can be bypassed).
2. **UI permissions** (`billing.js → can()`, `screens.js → canSee()`) – hide what a role may not do.
3. **Audit log** (`audit`, write-once) + data kept inside orders (cancel reason/stage, moved lines) → owner reports.

## Roles in rules
`isSuper()` (doc in `superadmins`), `isStaff()` (active staff of an active hotel), `isOwner()` (role admin – every branch),
`inBranch(bid)` (owner, or staff whose `branchId == bid`), `managesBranch(bid)` (owner, or role manager of that branch when
`branchMode == 'managers'`), `canBill(bid)/canDiscount(bid)` read `hotel.perms` (defaults: bill = admin, biller, waiter;
edit/cancel-after-kitchen/discount = admin, biller; max discount 10 %).
Staff of one branch **cannot read another branch's** menu, orders or bills. A branch manager can add/edit only
waiter/cook/biller of their own branch.

## Money rules enforced by the database
| Rule | How |
|---|---|
| Bill numbers sequential per financial year, no gaps/duplicates | bill id must equal `<fy>_<seq>`; the counter of the chosen series (`hotels/main/counters/<fy>` or `branches/<bid>/counters/<fy>`) must become `seq+1` in the same write; counter can only move +1 and only if that bill exists |
| Paid bill cannot change | updates to a `paid` bill only: `printCount+1`, or admin → `void` with reason ≥ 3 chars |
| Nothing deleted | `bills`, `counters`, `audit` delete = false; `orders` delete = super only |
| Order lines never removed | `items.size()` may not shrink |
| Order closed only with a paid bill | `getAfter(bill).status == 'paid'` |
| Closed order reopened only by admin void | `getAfter(bill).status == 'void'` |
| Discount limit | `discount ≤ subtotal × maxDiscountPct / 100` unless admin; role must be in `discountRoles` |
| Bill content change raises revision | `sig` changed ⇒ `rev == rev + 1` |
| Audit line is about yourself, at server time | `by == auth.uid && at == request.time`; no update/delete |
| Hotel admin can edit only bill details | `onlyChanges([...])` on hotel doc |
| Private owner data | `hotelPrivate` super only |
| Guests | can only create `guestOrders` for their own uid, ≤ 40 items, fixed keys; prices re-read from menu on accept |
| Customers | doc id must be a 10-digit Indian mobile and equal `phone` field |

## Fraud patterns and what catches them
| Pattern | Defence |
|---|---|
| Cancel food after serving, keep cash | reason required; after-kitchen cancel only permitted roles; **Activity** flag + per-person count |
| Print bill, take cash, reduce bill later | bill `rev`, `billEdit afterPrint` audit, card turns yellow, flag shows ₹ reduced |
| Reprint old bill to collect twice | DUPLICATE mark, `printCount`, reprint audit |
| Delete / renumber bills to hide sales (tax risk) | impossible: no delete, sequential numbers, void keeps number |
| Big "friend" discounts | per-role max %, reason, audit, per-person total |
| Never bill a table | **unbilled orders** flag (older than today) |
| Lower item price from a hacked browser | menu price applied on send; **price below menu** flag |
| Fake lower total at payment | **paid total ≠ orders** flag (recomputed from orders) |
| Shared login hides who | shared mode still records picked name; recommend individual biller login |

## Known limits (be honest with clients)
* Firestore rules cannot loop over `items[]`, so they cannot recompute every total. A person with developer tools and
  billing rights could write a wrong number; the **Activity** page detects it after the fact. Full server-side
  recomputation needs **Cloud Functions** (Blaze plan) – see PLAN.md.
* `fy` is computed on the device; a wrong phone date could start the wrong year's series (visible in reports).
* Guest QR orders can be spammed (anonymous). Waiter confirmation is the guard; rate limiting would need Functions/App Check.
* Firestore offline cache keeps today's data on the device – use device lock screens.

## Compliance notes (India)
* GST tax invoice: name, address, GSTIN, serial no. unique per FY (≤16 chars), date, SAC 996331, CGST + SGST shown
  separately. Composition dealers issue a **Bill of Supply** and cannot collect GST. Unregistered: no GST.
* FSSAI licence number printed on bills.
* No automatic service charge line.
* We are not tax advisors – clients should confirm with their CA.
