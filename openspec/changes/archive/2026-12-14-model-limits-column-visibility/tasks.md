## 1. Column visibility in usage-dashboard

Slicing: vertical, lib first then helper; each slice independently verifiable.

- [x] 1.1 Add the `ModelLimitsColumn` string enum and optional `hiddenColumns?: ModelLimitsColumn[]` (JSDoc with default, memoization note) to `libs/usage-dashboard/src/models/model-limits-props.ts`; export both from `libs/usage-dashboard/src/index.ts`.
- [x] 1.2 In `libs/usage-dashboard/src/components/ModelLimitsSection/ModelLimitsSection.tsx` filter `columnDefs` by `hiddenColumns` inside the existing `useMemo` (add to deps); keep the default output identical.
- [x] 1.3 Update `libs/usage-dashboard/README.md`: prop, enum, example, and the note that hosts memoize the array.
- [x] 1.4 Tests in `libs/usage-dashboard/src/components/ModelLimitsSection/tests/` (extend the existing spec): default shows all five headers, hidden subset is omitted, columns return when the list empties, hiding all does not throw.
  - Verification: `npm run test:file -- libs/usage-dashboard/src/components/ModelLimitsSection/tests/ModelLimitsSection.spec.tsx`
- [x] 1.5 Architecture guard: confirm `libs/usage-dashboard` gained no host-owned detail (no usage DTOs, `/api` paths, app contexts, feature flags, storage, i18n). Confirm `apps/chat/src/pages/SettingsPage/UsageTab/UsageTab.tsx` is untouched.

## 2. hasConfiguredCostLimits in chat-hooks

- [x] 2.1 Add `hasConfiguredCostLimits` with JSDoc to `libs/chat-hooks/src/usage/` (new `has-configured-cost-limits.ts`, or next to the existing mappers), reusing `UNLIMITED_TOTAL_THRESHOLD` from `libs/chat-hooks/src/shared/usage-stat.ts`; export from `libs/chat-hooks/src/entry-points/usage.ts`.
- [x] 2.2 Unit tests in `libs/chat-hooks/src/usage/tests/has-configured-cost-limits.spec.ts`: all-unlimited, one finite period, finite budget, `undefined` usage, missing stats, non-finite totals, minute stats ignored, per-deployment cost ignored.
  - Verification: `npm run test:file -- libs/chat-hooks/src/usage/tests/has-configured-cost-limits.spec.ts`
- [x] 2.3 Update `libs/chat-hooks/README.md` (usage entry point section) with the helper and a client example combining it with `hiddenColumns` and a loading guard.
- [x] 2.4 Architecture guard for `libs/chat-hooks`: pure function, no client construction, no app imports.

## 3. Docs, specs and close-out

- [x] 3.1 Run `npm run docs:install-matrix` only if a manifest changed (not expected); run `npm run validate:docs` and `npm run validate:specs`.
- [x] 3.2 Verify dial chat is unchanged: `npm run test:file -- apps/chat/src/pages/SettingsPage/UsageTab/tests/UsageTab.spec.tsx` passes without edits.
- [ ] 3.3 Run `npm run verify:changed` once after slices 1–2, then exactly one `npm run verify:full`.
