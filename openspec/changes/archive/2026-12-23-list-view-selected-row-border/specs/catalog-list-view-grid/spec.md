# Spec Delta

## MODIFIED Requirements

### Requirement: Single-mode highlight uses the `Grid` row selection

Outside `CatalogSelectionMode.Multiple`, the row whose id equals `selectedItemId` SHALL be shown as selected in two ways:

- the `Grid`'s selected-row state, passed as `selectedRowIds` with an ag-grid `singleRow` selection that has no checkboxes, no header checkbox and no click selection;
- an outline-only look on that row: the `Grid`'s selected-row tint is cleared so the row keeps its regular background, and a 1.5px frame with the Chat row radius is drawn on the row's `::after` in `--cat-list-selected-border`, which `ListView` sets from `ListViewColors.selectedRowBorder` and which falls back to `--stroke-accent`, scoped by the `singleSelect` class on the `ListView` wrapper. The Name cell SHALL NOT render a check mark.

`ListView` SHALL NOT draw the selected row through `getRowClass`, and SHALL NOT force a row redraw when `selectedItemId` changes.

#### Scenario: Selected item is marked

- **WHEN** `ListView` renders items `a`, `b` with `selectedItemId="b"`
- **THEN** only row `b` has ag-grid's selected-row state
- **AND** no Name cell shows a check mark
- **AND** no selection column is rendered

### Requirement: Table chrome comes from the `Grid` theme

`ListView` SHALL style the table frame, header, row dividers, row background and selected-row tint only through the `Grid` theme and its documented props (`appearance`, `wrapperBorder`, `withoutHeaderBorders`, `alternateOddRowColors`). It SHALL pass `appearance={GridAppearance.Chat}`, so the kit draws the borderless 12px card with the MD shadow and the inset row dividers. `libs/catalog/src/components/ListView/ListView.module.scss` SHALL NOT target ag-grid's internal `.ag-*` classes, except to right-align the Favorite column header and to draw the single-mode selected row's outline-only look (see "Single-mode highlight uses the `Grid` row selection").

`ListViewColors` SHALL contain only `starFilled`, `folderIcon`, `nameText`, `versionText` and `selectedRowBorder`. `selectedRowBorder` colours the single-mode selected-row frame that `ListView` draws itself on the row's `::after`, not a `Grid` theme surface. It SHALL NOT contain `selectedRowCheckIcon`, `background`, `border`, `headerBackground`, `rowDivider`, `rowEvenBackground` or `selectedRowBackground`.

#### Scenario: Removed colour members are rejected

- **WHEN** a consumer passes `styles={{ colors: { rowDivider: '#000' } }}` to `ListView`
- **THEN** TypeScript reports `rowDivider` as an unknown property of `ListViewColors`

#### Scenario: Cell-content colours still apply

- **WHEN** a consumer passes `styles={{ colors: { folderIcon: '#7c3aed' } }}`
- **THEN** the folder cell's icon uses `#7c3aed`

#### Scenario: The selected-row frame colour applies

- **WHEN** a consumer passes `styles={{ colors: { selectedRowBorder: '#0f766e' } }}`
- **THEN** the `ListView` wrapper sets `--cat-list-selected-border` to `#0f766e`, which the single-mode frame reads before `--stroke-accent`
