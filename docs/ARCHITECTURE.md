# Architecture

## Folder map
```
hotel-management/
├─ index.html, vite.config.js, package.json
├─ firebase.json, .firebaserc, firestore.rules, firestore.indexes.json
├─ dev.bat, deploy.bat, deploy-rules.bat, firebase-login.bat, scripts/   ← Windows helpers
├─ public/            manifest.webmanifest, sw.js, icons/               ← PWA
├─ docs/              this documentation
└─ src/
   ├─ main.jsx         boot: tenant → hotel → auth → render
   ├─ App.jsx          routes, branding (CSS vars), <Screen> guard
   ├─ firebase.js      app/auth/db init, createAuthAccount()
   ├─ firebase-config.js
   ├─ tenant.js        HOTEL_ID ('main'), current branch, hotelPath() → Firestore paths
   ├─ screens.js       roles, screens, who sees what (canSee/visibleScreens)
   ├─ billing.js       pure billing logic: perms, GST maths, bill no., receipt text, printers
   ├─ i18n.js          English/Hindi/Marathi dictionary, useT(), localName()
   ├─ styles.css       one stylesheet, CSS variables
   ├─ store/
   │   ├─ index.js     configureStore, toast(), persists language
   │   ├─ slices.js    auth, data (all collections), cart, ui
   │   └─ selectors.js menu building, open orders by table, totals
   ├─ services/
   │   ├─ api.js       ALL writes + one-off reads (see API.md)
   │   ├─ sync.js      live listeners (onSnapshot) → Redux
   │   ├─ seed.js      sample menu, tables, rooms
   │   └─ utils.js     rupee(), timeAgo(), friendlyError(), matchDish(), compressImage()…
   ├─ components/      Layout, ui kit, BillModal, Receipt, ReasonModal, OrderCard, RoomGrid, WaiterPicker…
   └─ pages/
       ├─ Auth.jsx, MyLeaves.jsx
       ├─ super/SuperConsole.jsx
       ├─ admin/  Dashboard, Orders, Activity, Customers, Menu, Tables, Staff, Leaves, Settings
       ├─ biller/ Billing, DayEnd
       ├─ waiter/ TableList, TakeOrder, MyOrders, QrOrders
       ├─ kitchen/ Kitchen, Stock (Availability)
       └─ guest/  GuestOrder
```

## Boot sequence (`main.jsx`)
1. `startHotelSync()` – live listener on `hotels/main` → `data.hotelRaw` (+ `hotelExists`).
2. `startAuthSync()` – on login: super admin (`superadmins/{uid}`) or staff profile (`hotels/main/staff/{uid}`).
   Not set up yet → `needsSetup` (create super admin). Super admin with no hotel → only the "Create hotel" page.
3. `startHotelData(profile)` listens to **branches** (+ staff/leaves for admins) and picks the branch:
   staff → `profile.branchId`; owner/super → last picked (`localStorage hm-branch`) or the first open branch.
4. `selectBranch(id)` (owner's switcher) stops the old branch listeners and starts the new branch's.
5. `<BrowserRouter>` renders `App` (no basename – one hotel, one URL).

## One hotel, many branches
* **Hotel document** `hotels/main` is publicly readable (login page branding, QR page); **no secrets**. Owner phone,
  plan and notes are in `hotelPrivate/main` (super only).
* `tenant.js → hotelPath(name, …)` decides the path: `staff, leaves, customers, branches, hotelCounters` are
  hotel-wide; everything else (`dishes, ingredients, tables, rooms, orders, bills, counters, audit, guestOrders`)
  is under `hotels/main/branches/<tenant.branchId>/`. Pages never build paths themselves.
* `data.hotel` = hotel merged with the current branch's bill details (address, phone, GSTIN, FSSAI, UPI, bill prefix)
  – receipts just use `hotel`. `data.hotelRaw` = the hotel document as saved.
* Super admin decides: `maxBranches`, `branchMode` ('owner' | 'managers'), `billSeries` ('single' | 'branch').
* `hotel.features` switches modules per client: `staffLogin` (individual/shared), `leave`, `qrOrdering`, `billing`,
  `reports`, `availability`, `crm`.
* `hotel.screens` = `{ admin:[keys], biller:[], waiter:[], cook:[] }` – which menu items each role sees.
  `hotel.screensKnown` lists the screen keys that existed when the super admin last saved (new screens fall back to
  their defaults instead of looking "switched off").
* `hotel.perms` = billing permissions (see SECURITY.md).

## State (Redux)
| Slice | Holds |
|---|---|
| `auth` | `status` (loading/ready/…), `profile` {uid, name, role, shared…} |
| `data` | `hotel` (merged), `hotelRaw`, `hotelExists`, `branchId`, arrays: branches, dishes, ingredients, tables, rooms, orders, bills, staff, leaves, myLeaves, guestOrders |
| `cart` | waiter's current order (per table) |
| `ui` | toasts, `lang` (en/hi/mr, saved in localStorage `hm-lang`) |

Rules of thumb:
* Components **read** from Redux (live data) and **write** through `services/api.js`. Never call Firestore from a page.
* Heavy/historic data (reports, audit, customers, day end) is fetched on demand with `fetchRange/fetchOrders/…`, not
  kept live.

## Live listeners (`sync.js → startHotelData(profile)`)
| Listener | Who | Query |
|---|---|---|
| branches | everyone logged in | all (hotel-wide) |
| staff | owner, manager, shared waiter login | all (hotel-wide; pages filter by branch) |
| leaves | owner: all · manager: `branchId == own` | hotel-wide |
| myLeaves | every staff | `staffId == uid` |
| dishes, ingredients, tables, rooms | current branch | whole collection |
| orders | current branch | `createdAt >= businessDayStart()` (day starts **4 AM**) |
| bills | current branch, roles allowed to bill | `createdAt >= businessDayStart()` |
| guestOrders | current branch, QR ordering on | `status == 'pending'` |

Listeners restart automatically when the super admin changes features or billing roles.

## Offline behaviour
* Firestore runs with `persistentLocalCache` – screens keep working from cache.
* `placeOrder` does not wait for the server when offline: the order is queued on the phone and synced later.
* **Transactions need the server** (bill numbers, cancel, move, kitchen status updates) → BillModal is disabled offline
  and a red banner explains it. This is deliberate: two offline phones could otherwise issue the same bill number.

## Printing
`billing.js` builds receipts two ways:
* **HTML** (`components/Receipt.jsx`) inside `.print-area` + `printBrowser(width)` which injects `@page { size: 58mm|80mm|A4 }`.
* **ESC/POS bytes** (`receiptRows → escposBytes`) sent to **RawBT** (Android intent) or **Web Serial** (Chrome PC).
Device choice is stored in `localStorage['hm-print']`.

## Preview harness (no Firebase)
`/home/claude/harness` (dev machine only) bundles the app with esbuild and stubs for Firebase/Redux/Router to
take screenshots with Playwright. Not shipped.
