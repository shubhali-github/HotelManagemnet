# Hotel Manager – Developer Documentation

A mobile-first web app (PWA) that runs a small hotel / restaurant: tables, orders (KOT), kitchen screen,
billing with GST, thermal printing, staff & leave, customer book, and an owner's anti-theft report.
**One hotel per app** (one Firebase project per client). The hotel can have **branches**; each branch has its own
menu, tables, orders and bills. A **super admin** (software owner) sets the hotel's name, logo, colours, features and
branch rules, and creates the owner login.

Stack: **React 18 + Vite 5 + Redux Toolkit 2 + React Router 6 + Firebase 11 (Auth + Firestore)**.

## Read in this order

| # | File | What it covers |
|---|------|----------------|
| 1 | [SETUP.md](SETUP.md) | Run locally, Firebase project, deploy, rules |
| 2 | [ARCHITECTURE.md](ARCHITECTURE.md) | Folders, boot sequence, hotel + branches model, state, sync |
| 3 | [WORKFLOW.md](WORKFLOW.md) | Business flows end-to-end (order → kitchen → bill → pay), with diagrams |
| 4 | [DATA_MODEL.md](DATA_MODEL.md) | Every Firestore collection and field |
| 5 | [API.md](API.md) | Every function in `src/services/api.js`, `billing.js`, `screens.js` … |
| 6 | [UI.md](UI.md) | Screens per role, components, design tokens, i18n, printing UI |
| 7 | [SECURITY.md](SECURITY.md) | Firestore rules, anti-fraud design, known limits |
| 8 | [PLAN.md](PLAN.md) | Roadmap – what to build next and why |
| 9 | [PROGRESS.md](PROGRESS.md) | What is done, tested, pending; known issues; changelog |
| 10 | [RESEARCH.md](RESEARCH.md) | Review of popular POS apps (Petpooja, Restroworks, Toast…) and what we took from them |
| 11 | [CONTRIBUTING.md](CONTRIBUTING.md) | Coding rules, naming, how to add a screen / feature / translation |

## 30-second picture

```
Guest (QR) ─┐
Waiter  ────┼──► orders (KOT) ──► Kitchen screen ──► ready / served
Biller  ────┘                         │
                                      ▼
                     Bill (number, GST, discount, print) ──► Paid ──► Day end / Reports
                                      │
                         audit log ◄──┴──► Activity & leakage (owner)
```

* One URL for everyone (e.g. `https://hotel-manager-c5bb3.web.app`). Guest QR menu: `/t/<branchId>/<tableId>`. Super admin page: `/super`.
* Firestore: `hotels/main` (hotel) · `hotels/main/staff|leaves|customers|counters` (hotel-wide) · `hotels/main/branches/<branchId>/…` (per branch).
* Roles: **super** (software owner), **admin** = owner (all branches, branch switcher), **manager** = branch manager
  (own branch, only if super admin allows), **biller**, **waiter**, **cook**, **guest** (anonymous QR).
