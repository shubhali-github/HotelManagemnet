# Hotel Manager (React + Redux + Firebase) — one hotel, many branches

**One app per client** (its own Firebase project + link). Everyone uses the same link:

| URL | Opens |
| --- | --- |
| `https://<app-url>/` | Login: staff with Login ID, super admin with email |
| `https://<app-url>/super` | **Super admin** — hotel name, logo, header/button/background colours, footer; features; screen access per role; billing rules; **branches** (how many, who manages, bill-number series); owner login; active/paused |
| `https://<app-url>/admin/branches` | Owner: add / edit branches (own address, GSTIN, FSSAI, UPI, bill prefix) |
| `https://<app-url>/t/<branchId>/<tableId>` | Guest menu from the **table QR** (no login; asks language first); waiter confirms |

Each **branch** has its own menu, rooms & tables, orders, bills and day-end; staff belong to one branch.
The owner (admin) switches branch from the top of the menu. The super admin chooses:
* **Who manages a branch** – only the owner (default), or owner + **Branch Managers** (manager sees only their branch).
* **Bill numbers** – one series for the whole hotel (default) or a separate series per branch (own prefix).

**First run:** open the link → *Create super admin* → *Create hotel* (name, logo, colours, owner login, first branch)
→ owner logs in with the Login ID → Branches → Menu / Tables / Staff for each branch.

**Languages:** English / हिंदी / मराठी. **Tables:** each room is a rows × columns grid.

**Firebase:** Authentication → Email/Password **and Anonymous** enabled; `deploy.bat` publishes the site and `firestore.rules`.
Data: `hotels/main` (hotel), `hotels/main/staff|leaves|customers|branches|counters`, `hotels/main/branches/<id>/…`.
Developer docs: **[docs/README.md](docs/README.md)**.

---

## Single-hotel guide (still applies inside each hotel)

One web app for the whole restaurant. Works on computer and phone, and can be installed on
Android/iPhone like an app ("Add to Home screen").

| Who | What they do |
| --- | --- |
| **Admin** | Dashboard, staff & designations, leave approval + calendar, menu with photos, ingredients, tables, order history, sales, settings |
| **Waiter** | Tables screen → take order with customization (spice, No onion, Jain, notes) → send to kitchen → live status, bill & close table |
| **Cook** | Kitchen screen (orders appear with a sound) → Start / Ready / "Will take X min" / "Not available" with message → Dish count view → switch off finished ingredients |

Key rules built in:
- Every ordered plate increases that dish's `orderCount` → **Most ordered dishes ranking** on the dashboard and 🔥 badges on the waiter menu.
- If a cook marks an item *Not available*, the count is taken back and (optionally) the dish is switched off for new orders.
- Switching off an **ingredient** (e.g. Mushroom) disables every dish that uses it on the waiter screen.
- Waiter gets a pop-up + sound + vibration when food is ready or the kitchen sends a message.

## First-time setup (about 10 minutes)

1. Go to https://console.firebase.google.com → **Add project** (e.g. `hotel-manager`).
2. **Build → Authentication → Get started → Email/Password → Enable.**
3. **Build → Firestore Database → Create database** (production mode, region `asia-south1` Mumbai).
4. **Project settings → Your apps → Web (</>)** → register app → copy the `firebaseConfig` values into
   `src/firebase-config.js` (or into a `.env` file, see `.env.example`).
5. Open `.firebaserc` and replace `YOUR_FIREBASE_PROJECT_ID` with your project id.
6. Double-click **`deploy-rules.bat`** (publishes `firestore.rules` — required, otherwise you get "permission denied").
7. Double-click **`dev.bat`** → open http://localhost:5173 → **"Create the super admin account"** → **Add hotel**.
8. On the Dashboard click **✨ Load sample menu** (or add your own dishes/tables), then **Staff → Add staff**
   to create waiter and cook logins.

Test on a phone on the same Wi-Fi: `dev.bat` prints a `Network: http://192.168.x.x:5173` address.

## Publish (live link for all phones)

Double-click **`deploy.bat`** → app is live at `https://<project-id>.web.app`.
On each phone open the link in Chrome → ⋮ menu → **Add to Home screen**.

## Project structure

```
src/
  firebase.js / firebase-config.js   Firebase setup (offline cache on)
  store/        Redux Toolkit: slices.js (auth, data, cart, ui), selectors.js (menu availability, ranking, totals)
  services/     api.js (all Firestore writes), sync.js (live listeners → Redux), seed.js, utils.js
  components/   Layout (sidebar + mobile bottom nav), OrderCard, BillModal, ui.jsx, useOrderAlerts.js
  pages/
    admin/      Dashboard, Staff, Leaves, Menu, Tables, Orders, Settings
    waiter/     TableList, TakeOrder, MyOrders
    kitchen/    Kitchen, Stock (availability)
    Auth.jsx, MyLeaves.jsx
firestore.rules  Who can read/write what (admin / waiter / cook)
```

## Firestore collections

`staff/{uid}` (name, role: admin|waiter|cook, designation, active) · `leaves` · `dishes` (price, image, ingredientIds,
available, orderCount) · `ingredients` (available) · `tables` (status) · `orders` (tableId, waiterId, items[] with
status new|cooking|ready|served|delayed|unavailable|cancelled, cookMsg, etaMin) · `settings/hotel`, `settings/setup`.

Dish photos are resized in the browser and saved inside Firestore, so the free Spark plan is enough
(Firebase Storage is not needed).

Notes:
- Staff log in with a short Login ID like `ravi` (stored in Firebase Auth as `ravi@hotelstaff.app`).
- To remove someone, switch them to **Inactive** on the Staff page (they can no longer log in to data).
- A "business day" starts at 4 AM, so late-night orders count on the same day.

## Billing & anti-fraud (Nov 2026)
- **Biller / Cashier role** and a **Billing** screen: running tables, bill status (not billed / printed / changed after print), today's bills, reprint, void.
- **Bill numbers**: SP/26-27/1, 2, 3 … per financial year, no gaps, no repeats (counter checked by Firestore rules).
- **Edit at billing**: reduce / remove items only with a reason; add items at the counter (water bottle etc. skip the kitchen – mark the dish "Packaged – no kitchen" in Menu).
- **Locked after payment**: paid bills can't be edited; only the admin can VOID (reason required, number kept). Sales can't be deleted.
- **Discount limit** per role (super admin → Billing rules). Reason required.
- **GST**: Regular (Tax invoice, CGST + SGST separately, SAC 996331), Composition (Bill of Supply, no tax) or Not registered. GSTIN, FSSAI no. on every bill.
- **Printing**: 58 mm / 80 mm / A4 via the print dialog, Android Bluetooth printers via the free RawBT app, or direct USB/Bluetooth from Chrome on PC (Web Serial).
- **Activity & leakage** (admin): cancels after kitchen, bill changes after print, reprints, discounts, voids, unbilled orders, missing bill numbers, totals that don't match orders – by person.
- After updating, publish `firestore.rules` (deploy-rules.bat).

## Research round (Nov 2026)
Move / split / merge tables · split payment (Cash+UPI+Card) · per-person amount · customer book + WhatsApp e-bill ·
Day end report · KOT print (auto with Web Serial) · offline order queue · quick search by initials / short code.
