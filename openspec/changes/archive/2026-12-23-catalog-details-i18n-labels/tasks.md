# Tasks

## 1. Translate the catalog details labels

- [x] 1.1 Add the `catalog.details.tab*`, `catalog.details.overview*` and `catalog.details.entityType.*` keys to `apps/chat/src/i18n/locales/en.json` and `CatalogI18nKeys`, and `buildCatalogEntityTypeLabels` to `apps/chat/src/utils/catalog.ts`.
- [x] 1.2 Pass the missing details texts from `useCatalogViewLabels` and the rendered texts from `SkillDetailsPanelContainer`.
- [x] 1.3 Add `AppFilledLabels` and annotate both details texts factories with it, naming the unrendered fields next to each.
- [x] 1.4 Tests: `apps/chat/src/utils/tests/catalog.spec.ts` (entity type labels) and `apps/chat/src/components/SkillSelector/tests/SkillDetailsPanelContainer.spec.tsx` (translated tab, loading label and dialog name). Verification: both spec files, the app typecheck, `npm run validate:specs`.
