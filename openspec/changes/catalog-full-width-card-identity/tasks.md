Slicing strategy: one vertical slice — lib layout, then the app route, then docs.

## 1. Card identity (`libs/catalog`)

- [x] 1.1 `AppIdentity`: optional `type`, name on its own row (`ClampedName` for `sm`, `Highlight maxLines={1}` for `lg`), version on the meta row in both sizes; JSDoc updated.
  - Verification: `npm exec nx typecheck @epam/ai-dial-catalog`
- [x] 1.2 `Card`: stop passing `type`; `FavoriteCard`: stop passing `lastUsed`, drop `lastUsedClassName`.
- [x] 1.3 Tests: `Card.spec.tsx` (no type label, version below the name), `FavoriteCard.spec.tsx` (name/version rows, no last-used, type label kept).
  - Verification: `npm exec nx test @epam/ai-dial-catalog`

## 2. Full width (`apps/chat`)

- [x] 2.1 `/catalog` route renders `<CatalogView isFullWidth />` in `apps/chat/src/app/app.tsx`.
  - Verification: browser check at 1920 px (four columns, no gutters) and 390 px.

## 3. Docs and verification

- [x] 3.1 `libs/catalog/README.md`: `AppIdentity` and `FavoriteCard` layout, `/catalog` full width.
  - Verification: `npm run validate:docs`
- [x] 3.2 Delta specs for `catalog-interface-classification` and `catalog-model-selector`; new `catalog-browse-layout`.
  - Verification: `npm run validate:specs`
- [ ] 3.3 Slice check: `npm run verify:changed`
