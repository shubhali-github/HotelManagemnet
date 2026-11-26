# Contributing

## Code style
* React function components + hooks, JSX in `.jsx`, plain JS elsewhere. 2-space indent, single quotes, semicolons,
  print width ~130 (Prettier-like).
* File names: components/pages `PascalCase.jsx`, helpers `camelCase.js`.
* Comments explain **why**, short, in English.
* No new dependency without a reason (bundle size matters on cheap phones).

## Golden rules
1. **All writes in `services/api.js`.** Pages never import from `firebase/firestore`.
2. **Money logic in `billing.js`** (pure, testable). Don't calculate totals in components.
3. **Every risky action** (cancel, discount, void, edit after print, move) → reason + `logAudit`.
4. **Never delete** order lines, bills or audit; change status instead.
5. **Every string** through `t()`; add Hindi + Marathi rows in `i18n.js`.
6. **Rules first**: when you add a field/collection, update `firestore.rules`, publish, and update `DATA_MODEL.md`.
7. Selectors that build arrays/objects → `createSelector` or `useMemo` (avoid re-render loops).

## How to…
### Add a screen
1. Create `src/pages/<area>/MyScreen.jsx`.
2. Add `{ key, path, icon, label, feature?, allowed, defaults }` to `SCREENS` in `screens.js`.
3. Add `<Route path=… element={<Screen k="key"><MyScreen/></Screen>} />` in `App.jsx`.
4. Labels in `i18n.js`. Super admin's Screen-access tab picks it up automatically.

### Add a feature switch
Add the key to `DEFAULT_FEATURES` (`store/slices.js`) and `FEATURE_LIST` (`SuperConsole.jsx`); gate screens with
`feature:` and code with `hotel.features.<key>`; use `feature('<key>')` in rules if data access depends on it.

### Add a billing permission
Add to `DEFAULT_PERMS` (`billing.js`), the Billing-rules table in `SuperConsole.jsx`, `can()` and `roleIn()` in rules.

### Add a translation
`['English text', 'हिंदी', 'मराठी'],` at the top of `ROWS` in `i18n.js`. Use `{var}` placeholders.

## Testing checklist before release
- [ ] `npm run build` passes
- [ ] Phone 360 px: waiter order → kitchen → ready → bill → paid
- [ ] Cancel after kitchen asks reason and shows in Activity
- [ ] Print 58 mm / 80 mm / A4; DUPLICATE on reprint
- [ ] Offline: place order (queues), bill disabled; back online → order reaches kitchen
- [ ] Hindi & Marathi switch
- [ ] Rules published; a cook account cannot open Billing or change a paid bill

## Branch / commit
`main` = deployed. Feature branches `feat/<name>`. Commit messages: `area: what changed` (e.g. `billing: split payment`).
Update `docs/PROGRESS.md` changelog in the same PR.
