# Setup, Run & Deploy

## 1. Requirements
* Windows 10/11 (scripts are `.bat`) or any OS with **Node.js 20+**.
* A Google account with access to the Firebase project **`hotel-manager-c5bb3`** (or your own project).

The `.bat` scripts download a private Node 24 into `%LOCALAPPDATA%\HotelManager\node24` the first time, so the
PC does not need Node installed (`scripts/prepare.cmd` + `scripts/get-node.ps1`).

## 2. Run locally
```bat
cd E:\Shubhali\hotel-management
dev.bat            :: = npm install (first time) + npm run dev (vite --host)
```
Open the printed URL. On a phone in the same Wi-Fi use the `Network:` URL.

Without the scripts:
```bash
npm install
npm run dev
```

## 3. Firebase configuration
`src/firebase-config.js` holds the web config (apiKey, authDomain, projectId …). It is not a secret – security comes
from `firestore.rules`.

Firebase console settings used:
| Item | Value |
|---|---|
| Authentication | Email/Password **and** Anonymous (guests on QR page) |
| Firestore | Standard edition, location `asia-south1` (Mumbai) |
| Plan | Spark (free). Cloud Functions are **not** used (they need Blaze). |

### First run
1. Open the app URL → **Create super admin** (first account = super admin: `superadmins/{uid}` + `settings/setup`).
2. Super admin → **Create hotel**: name, logo, colours, features, screens, billing rules, **Branches** tab
   (max branches, who manages, bill series), owner login, first branch name.
3. Owner logs in at the **same URL** with the Login ID → Branches → add more branches → menu/tables/staff per branch.
Each client = its own Firebase project + deployment (change `.firebaserc` and `src/firebase-config.js`).

## 4. Security rules
`firestore.rules` **must be published after every change** to it, otherwise new screens get *permission-denied*.
* Script: `deploy-rules.bat` (uses `firebase-tools`, needs `firebase-login.bat` once), or
* Firebase console → Firestore → Rules → paste → **Publish**.

## 5. Deploy (Firebase Hosting)
```bat
firebase-login.bat   :: once
deploy.bat           :: vite build + firebase deploy (hosting + rules)
```
`firebase.json` rewrites every path to `index.html` (SPA). The app is a PWA (`public/manifest.webmanifest`, `public/sw.js`)
so staff can "Add to Home screen".

## 6. Staff logins
Staff log in with a **Login ID** (e.g. `ravi`), mapped to the email `ravi@main.hotelstaff.app`. The super admin logs in with an email on the same page.
(`tenant.js → loginIdToEmail`). Accounts are created through a *secondary* Firebase app so the admin stays logged in
(`firebase.js → createAuthAccount`).

## 7. Printers (per device, no install on server)
| Mode | Device | Setup |
|---|---|---|
| Print dialog | Any | Install printer in Windows/Android. Choose paper 58/80 mm/A4 in app. Hindi/Marathi OK. |
| RawBT | Android + Bluetooth thermal | Install free **RawBT** app, pair printer inside it. English text. |
| Direct (Web Serial) | Chrome on PC, USB or paired BT | App asks to pick the printer once. English text. |

## 8. Troubleshooting
| Symptom | Fix |
|---|---|
| "You do not have permission…" | Publish `firestore.rules`; check staff `active` and hotel `active`. |
| "Hotel not set up yet" | Super admin must log in and create the hotel. |
| Staff sees "not linked to a branch" | Owner → Staff → edit → choose Branch. |
| Orders not reaching kitchen | Phone offline – orders queue and send when online (banner shows). |
| Bill button disabled | No internet (bill numbers need the server), discount over limit, or missing reason. |
| Listing query error with a link | Firestore asks for a composite index – click the link to create it, then add it to `firestore.indexes.json`. |
