## MODIFIED Requirements

### Requirement: ScheduledTasks lib component renders an optional banner slot

`libs/scheduled-tasks`'s `ScheduledTasks` component SHALL accept an optional `banner?: ReactNode` prop. When provided, the component SHALL render it between the search/sort toolbar row and the content region (the status message and card grid/placeholder/error/empty states) in the resulting layout, inside a wrapper that carries the same width cap and centering as the card grid (`mx-auto w-full min-w-0` with `maxWidth` from `gridLayout?.maxWidth` — default `SCHEDULED_TASKS_GRID_DEFAULT_MAX_WIDTH`, `'1600px'`, exported by the lib so the banner wrapper and the card grid share one fallback), so the banner never renders wider than the cards below it. When omitted, nothing renders in that position — including no empty wrapper (an empty flex child would add a gap row between the toolbar and the content region). The component SHALL treat `banner` as opaque content — it MUST NOT interpret, style beyond layout placement, or attach any auth/BFF/routing/feature-flag behavior to it, and MUST NOT import any type describing what the banner represents.

#### Scenario: Banner renders between toolbar and content

- **WHEN** `ScheduledTasks` renders with `banner={<div>Example</div>}` and a non-empty `items` array
- **THEN** the rendered "Example" content appears after the search/sort toolbar and before the task card grid in document order

#### Scenario: Banner matches the card grid width

- **WHEN** `ScheduledTasks` renders with a `banner` prop and a populated card grid
- **THEN** the banner's wrapper and the card grid carry the same `maxWidth` (the `gridLayout?.maxWidth` value, default `1600px`), so the banner never renders wider than the cards below it

#### Scenario: No banner prop renders nothing extra

- **WHEN** `ScheduledTasks` renders without a `banner` prop
- **THEN** no additional element appears between the toolbar and the content region, and the rendered output is unchanged from before this requirement was added

#### Scenario: Banner renders across every content-region state

- **WHEN** `ScheduledTasks` renders with a `banner` prop while `isLoading` is `true`, while `error` is set, and while `items` is empty
- **THEN** the banner renders in each of these states — its visibility does not depend on the content region's loading/error/empty/populated state


## ADDED Requirements

### Requirement: The Scheduled tasks page content shares one centred column

`ScheduledTasks` (`libs/scheduled-tasks/src/components/ScheduledTasks/ScheduledTasks.tsx`) SHALL render its heading, toolbar, banner and card grid inside one centred column capped at `gridLayout?.maxWidth` (default `SCHEDULED_TASKS_GRID_DEFAULT_MAX_WIDTH`, `'1600px'`), with its `px-4 desktop:px-8` inline padding inside that cap, as on the catalog and projects pages, so the three pages draw the same content edges; the scroll container stays full width. `ScheduledTaskCardGrid` SHALL default `minCardWidth` to `372px`, so at a 1920px viewport the grid shows three columns, and below 372px one column takes the whole width.

#### Scenario: A wide screen keeps a centred column

- **WHEN** the Scheduled tasks page renders at a 2560px viewport
- **THEN** the heading, toolbar and cards sit in a centred column at most 1600px wide
