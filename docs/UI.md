# UI Guide

Mobile-first: every screen works at **360–420 px** wide (phone) and uses a sidebar at ≥ 900 px.
Bottom navigation on phones shows the first 4 screens + "More".

## Screens by role (defaults – super admin can change per hotel)
| Screen | Path | Admin | Biller | Waiter | Cook | Feature flag |
|---|---|:-:|:-:|:-:|:-:|---|
| Dashboard | `/admin` | ✓ | | | | |
| Billing | `/billing` | ✓ | ✓ | (allowed) | | billing |
| Take order / Tables | `/waiter`, `/waiter/table/:id` | ✓ | ✓ | ✓ | (allowed) | |
| Kitchen | `/kitchen` | ✓ | | (allowed) | ✓ | |
| QR orders | `/waiter/qr` | ✓ | (allowed) | ✓ | | qrOrdering |
| My orders | `/waiter/orders` | | | ✓ | | |
| Orders report | `/admin/orders` | ✓ | | | | reports |
| Day end | `/day-end` | ✓ | ✓ | | | billing |
| Customers | `/admin/customers` | ✓ | (allowed) | | | crm |
| Activity & leakage | `/admin/activity` | ✓ | | | | |
| Menu | `/admin/menu` | ✓ | | | | |
| Availability | `/stock` | ✓ | ✓ | ✓ | ✓ | availability |
| Tables & rooms | `/admin/tables` | ✓ | | | | |
| Staff | `/admin/staff` | ✓ | | | | |
| Leaves / My leave | `/admin/leaves`, `/my-leaves` | ✓ | ✓ | ✓ | ✓ | leave |
| Settings | `/admin/settings` | ✓ | | | | |
| Branches | `/admin/branches` | ✓ (owner) | | | | |
| Guest menu | `/t/:branchId/:tableId` | public | | | | qrOrdering |
| Super admin | `/super` | super | | | | |

Branch manager (`manager`, when allowed) gets every owner screen for their own branch except **Branches**; Settings
shows only the branch's bill details.

The `<Screen k="…">` wrapper in `App.jsx` blocks a route the role may not see (redirects home).

## Key components (`src/components`)
| Component | Use |
|---|---|
| `Layout` | sidebar/bottom nav from `visibleScreens`, **branch switcher** (owner) / branch name, language switch, super strip, offline banner, QR banner, footer |
| `ui.jsx` | `Modal`, `Badge`, `Empty`, `PageHead`, `Loader`, `Switch`, `Toasts`, `LangSwitch`, `DishImage`, `VegMark`, `useOnline` |
| `BillModal` | the bill: items edit, add item, move/split, discount, customer, payment (Cash/UPI/Card/Split), per-person, print, paid |
| `Receipt` + `PrinterSetup` | printed bill (58/80/A4) and per-device printer choice |
| `ReasonModal` | asks a preset reason (+ qty) before cancel / void |
| `OrderCard` | running order with item status, cancel with reason |
| `RoomGrid` | rows × columns room layout of tables |
| `WaiterPicker` | shared-login mode: "who is ordering?" |
| `useOrderAlerts` | sound + vibration for ready items / QR orders |

## Design tokens (CSS variables, `styles.css`)
| Variable | Meaning | Source |
|---|---|---|
| `--brand` | buttons, highlights | `hotel.brandColor` |
| `--dark` | header / sidebar | `hotel.headerColor` |
| `--bg` | page background | `hotel.bgColor` |
| `--brand-2`, `--brand-soft` | derived with `color-mix` | |
| `--ink`, `--ink-2`, `--line`, `--surface`, `--surface-2` | text/borders/cards | fixed |

Class conventions: `btn btn-primary|btn-danger|btn-ghost|btn-sm|btn-wa`, `card`, `stat`, `seg` (segmented buttons),
`chip`, `pill pill-ok|pill-warn|pill-info`, `alert alert-warn|alert-error`, `form form-2`, `table`, `toolbar`.
Status colours: `badge-<status>` for new/cooking/ready/served/delayed/unavailable/cancelled/moved.

## Language (EN / हिं / मरा)
* Every visible string goes through `t('English text')`. Add the row `['English', 'हिंदी', 'मराठी']` in `i18n.js → ROWS`.
* Dish / ingredient names: `nameHi`, `nameMr`, shown with `localName(item, lang)`.
* Guest QR page asks the language first (`sessionStorage hm-guest-lang`).
* Thermal (ESC/POS) printing is English-only; the browser print path prints Devanagari.

## Printing UI
* Bill: **Print bill** (assigns number), **Paid · Close table**, **Paid + print receipt**, **Paid + WhatsApp bill**.
* Billing screen: card colour = bill state (grey not billed, green printed, yellow changed after print).
* Paid bill: **Reprint (DUPLICATE)**, **WhatsApp**, admin **Void bill**.
* Kitchen: 🖨 per order (KOT), "🖨 KOT" header button → printer setup + auto-print toggle.
* Day end: 🖨 Print.

## UX rules we follow
1. Big touch targets (≥ 40 px), one primary action per screen.
2. Risky actions always ask a **reason** and say "saved with your name".
3. Never block the waiter: offline orders queue; errors are toasts in plain words.
4. Show money with `rupee()`; dates `en-IN`.
5. Keep admin pages in English + key words translated; staff-facing pages fully translated.
