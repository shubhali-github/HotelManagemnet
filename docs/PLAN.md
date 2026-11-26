# Roadmap / Plan

Priority = value for small-town hotels ÷ effort. ✅ done · 🟡 next · ⚪ later

## Phase 1 – Core (✅ done)
Multi-hotel super admin, branding, features & screen access · Staff, designations, leave · Menu with photos, Hindi/Marathi
· Rooms × tables grid · Orders → kitchen (ready / delayed / not available) · Availability & ingredients · QR ordering ·
Reports & CSV · PWA.

## Phase 2 – Money & trust (✅ done)
Bill numbers per FY · GST modes · FSSAI · thermal printing · Biller role · edit with reasons · locked paid bills · void ·
discount limits · audit log · Activity & leakage.

## Phase 3 – Research round (✅ done, Nov 2026)
Table transfer/merge/split · split payment · per-person · customer book + WhatsApp e-bill · Day end report · KOT print
& auto-print · offline order queue + banner · quick search (initials/code) · packaged items skip kitchen.

## Phase 4 – Next (🟡)
| Item | Why | Effort | Notes |
|---|---|---|---|
| Real build + device test on client phones | catch issues the preview harness can't | S | run `dev.bat`, test on 2 Android phones + printer |
| Unit tests for `billing.js` (Vitest) | money maths must never break | S | pure functions already |
| Cloud Functions (Blaze) to recompute totals on payment & lock bills server-side | close the last fraud gap | M | onWrite bills → verify vs orders, mark mismatch |
| Inventory with recipes | owners ask "where did my paneer go?" | L | ingredient qty, recipe per dish, deduct on serve, daily stock count & variance |
| Loyalty points / cashback | repeat visits | M | earn % on paid bill (min bill), redeem at bill, expiry |
| Reservations / waitlist | weekend rush | M | `reservations` collection, table hold |
| Parcel / takeaway token numbers | counter orders without table | S | virtual tables "Parcel 1..n" exist; add token print |
| Kitchen stations (tandoor / chinese / bar) | bigger kitchens | M | dish.station, filter KDS + KOT per station |
| Expense entry & cash drawer (opening/closing cash) | day-end cash tally | S | `expenses`, `cashSessions` |
| App Check + rate limit QR | stop spam | S | Firebase App Check (reCAPTCHA) |

## Phase 5 – Later (⚪)
Swiggy/Zomato integration (partner programme) · e-invoice IRN (only if turnover crosses limit) · multi-outlet central
menu & consolidated reports · SMS/WhatsApp Business API campaigns · Android wrapper app (TWA) for Play Store ·
supplier purchase orders · employee attendance & salary.

## Definition of done (every feature)
1. Works on a 360 px phone and desktop. 2. Strings in `t()` with Hindi + Marathi. 3. Writes go through `api.js`.
4. Rules updated and **published**. 5. Docs updated (DATA_MODEL, API, PROGRESS). 6. Money actions audited.
