## Why

The lib-theming gate requires every color a lib paints to come from a `*Colors` prop through a CSS variable. `ListView` draws the single-mode selected-row frame itself, on the row's `::after`, with a bare `--stroke-accent`, so a host cannot recolor it. The accepted `catalog-list-view-grid` spec forbids `selectedRowBorder` in `ListViewColors`. That rule exists to keep the table chrome in the `Grid` theme, but this frame is not `Grid` chrome.

## What Changes

- `ListViewColors` gains `selectedRowBorder`. `ListView` sets it as `--cat-list-selected-border`, and the frame reads that variable before `--stroke-accent`.
- The "Table chrome comes from the `Grid` theme" requirement allows `selectedRowBorder` and still forbids the `Grid` theme colours (`background`, `border`, `headerBackground`, `rowDivider`, `rowEvenBackground`, `selectedRowBackground`, `selectedRowCheckIcon`).
- The "Single-mode highlight" requirement names the variable the frame reads.

## Capabilities

### Modified Capabilities

- `catalog-list-view-grid`: `ListViewColors` may carry `selectedRowBorder`, and the single-mode frame reads it.

## Impact

Additive public prop on `@epam/ai-dial-catalog`; without it the frame keeps `--stroke-accent`. No new strings, layout, RTL or accessibility changes.
