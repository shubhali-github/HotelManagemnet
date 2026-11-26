# Market Research – Popular Restaurant Apps

Studied: **Petpooja** (India's largest, 1 lakh+ outlets), **Restroworks / POSist**, **Toast** (USA), plus CRM tools
(Reelo, uEngage, PosBytz, Digitory). Sources: vendor blogs/pages, review sites, news (Nov 2026).

## What owners like in those apps → what we did
| Liked feature | In our app |
|---|---|
| Fast billing, KOT to kitchen | ✅ orders → live kitchen screen, KOT print |
| Every cancel / discount / void / reprint logged against a user; settled bills locked | ✅ audit log, reasons, locked paid bills, admin-only void |
| Leakage panel for the owner | ✅ Activity & leakage |
| GST-correct bills, FSSAI, serial numbers | ✅ Tax invoice / Bill of Supply, CGST+SGST split, SAC, FSSAI, FY numbering |
| Thermal printer support (58/80 mm, Bluetooth) | ✅ print dialog, RawBT (Android BT), Web Serial (PC) |
| Day-end / Z report | ✅ Day end screen + print |
| Split bill, split payment, table transfer/merge | ✅ Move/split, Cash+UPI+Card split, per-person |
| Phone number at billing = customer database & loyalty (India runs on mobile numbers) | ✅ customer book, visits/spend, WhatsApp e-bill, "we miss you" list |
| QR scan & order | ✅ with language choice and waiter confirmation |
| Works on cheap Android phones | ✅ PWA, no app store |
| Multi-language staff UI | ✅ English / Hindi / Marathi (others mostly English) |

## Common complaints → how we avoid them
| Complaint seen in reviews | Our answer |
|---|---|
| Expensive yearly plans + add-ons for small towns | one low-cost plan; features switched per client by super admin |
| Slow / poor support | simple app, bilingual guide PDF, local support |
| Internet down = billing stops | orders continue offline; billing explains clearly and resumes |
| Software allowed owners to cut sales without disturbing bill numbers (Petpooja under tax scrutiny) | our database **forbids** editing paid bills and deleting sales; void keeps the number |
| Too complex for staff | role-based screens; waiter sees only what they need |
| Hard to find items fast | search by first letters ("pbm"), short code, Hindi names |

## Not built yet (see PLAN.md)
Inventory with recipes (raw-material deduction), Swiggy/Zomato order aggregation (needs partner API agreements),
loyalty points/cashback, reservations/waitlist, e-invoice (IRN) for large turnover, KDS stations per section,
SMS/WhatsApp API automation, multi-outlet central menu.
