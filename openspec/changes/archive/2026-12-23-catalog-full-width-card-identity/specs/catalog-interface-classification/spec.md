## MODIFIED Requirements

### Requirement: CatalogItem carries an optional tab membership separate from its entity kind

`CatalogItem` (`libs/catalog/src/models/catalog-item.ts`) SHALL gain an optional
`catalogTabs?: readonly CatalogEntityType[]` field: the Browse tabs the item is
listed under. `type` SHALL keep meaning the entity kind and SHALL continue to
drive every entity-specific behavior (actions, details dispatch, edit/delete
routing, publish entity type, favorite section, MCP URL kind, and the type
badge in the details panel and the Favorites strip).

In the Browse list the type label, and in the Browse grid the Featured chip,
SHALL show the active tab when `getCatalogItemTabs(item)` includes it, and
`type` otherwise (`getCatalogItemDisplayType` in
`libs/catalog/src/utils/catalog-tabs.ts`), so an agent listed under Toolsets is
labeled "Toolset" there (issue #9615). A Browse grid card SHALL render no type
label: the active tab already names what the grid lists.

`@epam/ai-dial-catalog` SHALL export
`getCatalogItemTabs(item: CatalogItem): readonly CatalogEntityType[]`, which
returns `item.catalogTabs` when it is a non-empty array and `[item.type]`
otherwise. Every tab decision in `libs/catalog` and `libs/chat-hooks` SHALL go
through this helper, so a producer or host that never sets `catalogTabs` gets
exactly the type-based behavior it has today.

`libs/catalog` SHALL NOT interpret DIAL `interfaces`, identifiers, or feature
flags to decide membership; it only reads the resolved list the host supplies.

State ownership: none — `catalogTabs` is a derived value on each item.
Memoisation: none beyond the callers' existing `useMemo`s.
i18n keys needed: none. RTL/accessibility: none (no new UI). Feature gate: none.
Telemetry: none. Cache: none.

#### Scenario: Absent membership falls back to the entity kind

- **WHEN** `getCatalogItemTabs` receives an item with `type: Agent` and no `catalogTabs`
- **THEN** it returns `[Agent]`

#### Scenario: Empty membership falls back to the entity kind

- **WHEN** `getCatalogItemTabs` receives an item with `type: Model` and `catalogTabs: []`
- **THEN** it returns `[Model]`

#### Scenario: Browse label follows the active tab

- **WHEN** `Catalog` renders an item with `type: Agent` and `catalogTabs: [Agent, Toolset]` and the Toolsets tab is active
- **THEN** its list row is labeled Toolset and a Featured card's chip is tinted as a toolset
- **AND** with the Agents tab active they follow Agent
- **AND** its grid card shows no type label in either tab

#### Scenario: Supplied membership is returned as given

- **WHEN** `getCatalogItemTabs` receives an item with `type: Agent` and `catalogTabs: [Agent, Toolset]`
- **THEN** it returns `[Agent, Toolset]`

