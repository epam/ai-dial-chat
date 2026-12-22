# Proposal

## Why

The app left several catalog `ItemDetailsTexts` fields to the lib's English defaults, so every locale saw them in
English: the About, Overview and Pricing tabs, Yes/No in overview tables, the header entity type (the raw
`MODEL` / `AGENT` / `TOOLSET` value), the limit badges, and the details Back button. The skill details side panel
also named its dialog "Item details" in every locale. Nothing caught it, because every field is optional.

Two accepted requirements describe the old state: `catalog-view-hook-decomposition` says `useCatalogViewLabels`
adds no translation key, and `catalog-item-details-fetch` says no app passes `entityTypeLabels`.

## What Changes

- `useCatalogViewLabels` passes the missing details texts; `SkillDetailsPanelContainer` passes the texts its
  read-only skill panel renders, including the dialog name and the empty-tab text.
- `buildCatalogEntityTypeLabels` (`apps/chat/src/utils/catalog.ts`) maps each `CatalogEntityType` to a new
  `catalog.details.entityType.*` key, and both details call sites pass it as `entityTypeLabels`.
- New `en.json` keys: `catalog.details.tabAbout`, `catalog.details.tabOverview`, `catalog.details.tabPricing`,
  `catalog.details.overviewYes`, `catalog.details.overviewNo`, and `catalog.details.entityType.model`, `.agent`,
  `.toolset`, `.skill`, `.prompt`.
- `AppFilledLabels<T, Skipped>` (`apps/chat/src/types/lib-labels.ts`) makes every text field of a lib labels object
  required at compile time, except the fields `Skipped` names for controls the app never renders.

## Impact

- `catalog-view-hook-decomposition`: the memoization requirement keeps its refactor guarantee only for the refactor
  itself; the keys this change adds are listed.
- `catalog-item-details-fetch`: the entity type requirement states that `apps/chat` passes `entityTypeLabels`.
