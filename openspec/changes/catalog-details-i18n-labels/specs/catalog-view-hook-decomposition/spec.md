# Spec Delta

## MODIFIED Requirements

### Requirement: Catalog label and publish prop objects are memoized
`useCatalogViewLabels` SHALL return `titles`, `detailsTexts` and `detailsLimitsFooterNote` memoized on their inputs, and `useCatalogPublishController` SHALL return `publishLabels`, `resolvePublishDependenciesLabels`, `resolvePublishApprovalLabels` and `getPublishDisabledReason` memoized on their inputs, so a `CatalogView` re-render with unchanged language and inputs passes the same references to `Catalog`. The memoization refactor itself SHALL keep every string on the same translation key with the same interpolation values, and SHALL change no RTL, accessibility or feature-gate behaviour. `detailsTexts` SHALL also fill the details texts the Catalog page renders: the About, Overview and Pricing tabs (`catalog.details.tabAbout`, `catalog.details.tabOverview`, `catalog.details.tabPricing`), the overview Yes/No values (`catalog.details.overviewYes`, `catalog.details.overviewNo`), `entityTypeLabels` from `buildCatalogEntityTypeLabels`, the Featured chip, the limit badges (the existing `usage` running-low and limit-reached badge keys) and the sub-view Back button (`ButtonsI18nKeys.Back`). Its factory SHALL return `AppFilledLabels<ItemDetailsTexts, DetailsTextsNotRendered>`, where `DetailsTextsNotRendered` names only the Copy link texts, because the page passes no `getDirectLink`.

#### Scenario: Labels keep their identity across re-renders
- **WHEN** `useCatalogViewLabels` re-renders with the same `t`, `availableTabIds` and `isUsagePageHidden`
- **THEN** it SHALL return the same `titles` and `detailsTexts` object references as the previous render

#### Scenario: Labels change with the language
- **WHEN** the active language changes and `t` changes identity
- **THEN** `useCatalogViewLabels` SHALL return new `titles` and `detailsTexts` objects whose strings come from the new language
