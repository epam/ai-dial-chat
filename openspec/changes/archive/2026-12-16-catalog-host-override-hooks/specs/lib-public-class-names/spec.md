## ADDED Requirements

### Requirement: Catalog strip, details and Create sheet public classes

`CATALOG_CLASS` (`libs/catalog/src/constants/public-class-names.ts`) SHALL add the following keys, each stamped unconditionally on the element named and carrying no declarations of its own:

| Key                    | Class                                 | Element                                                                                      |
| ---------------------- | ------------------------------------- | -------------------------------------------------------------------------------------------- |
| `favorites`            | `dial-catalog-favorites`              | The `<section>` of `Favorites.tsx` and the `<section>` of `FavoritesSkeleton.tsx`            |
| `detailsPanel`         | `dial-catalog-details-panel`          | The details `SideDrawer` panel (`className`) in `DetailsPanel.tsx`                           |
| `detailsManageTrigger` | `dial-catalog-details-manage-trigger` | The Manage menu's `NeutralIconButton` in `HeaderManageSlot.tsx`                              |
| `createMenu`           | `dial-catalog-create-menu`            | The `role="menu"` element of `CreateMenuSheet.tsx`                                           |
| `createMenuSearch`     | `dial-catalog-create-menu-search`     | The search row of `CreateMenuSheet.tsx`, rendered only when the sheet has a search          |

The skeleton strip and the loaded strip share `dial-catalog-favorites`, so a host rule applies to both and the loading hand-off keeps the same spacing. The classes are direction-agnostic and add no prop, state or memoisation change.

#### Scenario: Favorites strip and its skeleton are addressable

- **WHEN** `Favorites` renders items, or `FavoritesSkeleton` renders
- **THEN** its `<section>` carries `dial-catalog-favorites`

#### Scenario: Details panel and Manage trigger are addressable

- **WHEN** the details panel is open for an item with management actions
- **THEN** the `role="dialog"` panel carries `dial-catalog-details-panel` and the button with `aria-haspopup="menu"` carries `dial-catalog-details-manage-trigger`

#### Scenario: Create sheet menu is addressable

- **WHEN** the phone Create sheet opens with a search
- **THEN** its `role="menu"` carries `dial-catalog-create-menu` and its search row carries `dial-catalog-create-menu-search`
