## ADDED Requirements

### Requirement: ModelLimitsSection can hide columns

`ModelLimitsSection` (`libs/usage-dashboard/src/components/ModelLimitsSection/ModelLimitsSection.tsx`) SHALL accept an optional `hiddenColumns?: ModelLimitsColumn[]` prop. `ModelLimitsColumn` SHALL be an exported string enum with members `Item`, `Day`, `Week`, `Month` and `Status`, matching the column ids of the grid. Every listed column SHALL be omitted from the grid, its header included. When the prop is absent or empty, all five columns SHALL render exactly as before. Rows, the section heading and its row count, the empty state and the loading skeleton SHALL be unaffected apart from the column count. The library SHALL NOT decide on its own to hide a column; hiding is driven only by the host. `ModelLimitsColumn` and the prop SHALL be exported from `libs/usage-dashboard/src/index.ts` and documented in the lib README.

#### Scenario: Default renders all columns
- **WHEN** `ModelLimitsSection` renders without `hiddenColumns`
- **THEN** the Item, Today, This week, This month and Status column headers are present

#### Scenario: Hidden columns are omitted
- **WHEN** `hiddenColumns` is `[ModelLimitsColumn.Week, ModelLimitsColumn.Month]`
- **THEN** only the Item, Today and Status headers and cells render, and the row count in the heading is unchanged

#### Scenario: Columns reappear when the list shrinks
- **WHEN** the host re-renders with `hiddenColumns` changed from `[ModelLimitsColumn.Status]` to `[]`
- **THEN** the Status column renders again with its cells

#### Scenario: Hiding every column keeps the section usable
- **WHEN** `hiddenColumns` lists all five members
- **THEN** the section still renders its heading and does not throw
