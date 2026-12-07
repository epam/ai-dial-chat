## ADDED Requirements

### Requirement: Usage dashboard sections show loading skeletons

`UsageLimitCardGroup`, `SpendingBudgetsSection` and `ModelLimitsSection` SHALL each accept an
optional `isLoading?: boolean` prop (default `false`) and an optional `loadingLabel?: string` field
in their labels type (`UsageLimitCardGroupLabels`, `SpendingBudgetsSectionLabels`,
`ModelLimitsLabels`). The English defaults SHALL be `'Loading cost limits'`, `'Loading spending
budgets'` and `'Loading model limits'`, kept in `libs/usage-dashboard/src/constants/loading-labels.ts`.
The library SHALL NOT decide that data is loading; the host passes the flag, for the first load
only: while `isLoading` is `true` a section hides its loaded content, so a host refreshing data
already shown keeps it `false`. The skeletons follow the `loading-skeletons` capability: kit `Skeleton`, `SkeletonShimmer`, `SkeletonTone`,
`SKELETON_*` constants and `useSkeletonTiming` only, no skeleton colour prop, no hand-rolled timer.
No skeleton component is exported from `src/index.ts`.

- **`UsageLimitCardGroup`** SHALL render, on `showPlaceholder`, one `SkeletonShimmer` laid out like
  the real card grid (stacked on mobile, side by side from `desktop`) holding three card boxes with
  the real card's padding, radius, shadow and background. Each box holds a title bar, an amount
  bar, a caption bar and a reset bar, each inside a wrapper carrying the matching typography class
  of the real card so a line has the real text's height. Once `showContent` is true the real grid
  renders with `contentClassName`; an empty `cards` array still renders nothing. The skeleton and
  the grid share one unpadded `relative` slot and the hook gets `crossfade: cards.length > 0`, so
  the leaving skeleton fades out over the cards and goes at once when there are none.
- **`SpendingBudgetsSection`** SHALL render one `SkeletonShimmer` in place of the budget list while
  loading: a budget title bar (`SkeletonTone.Sunken`) above a shorter coverage bar
  (`SkeletonTone.Base`) and three card boxes. It SHALL keep the `section`, its heading,
  description and notice real while loading when `labels.emptyStateLabel` is set; without it the
  section may be removed for an empty list, so until `showContent` the heading, description and
  notice stay mounted to hold their space but are invisible and `aria-hidden`, and on
  `showContent` they are revealed with `contentClassName`. The empty-state text, the budget groups, and the
  "renders nothing" outcome for an empty list without `emptyStateLabel` SHALL wait for
  `showContent`. The skeleton and the list share one unpadded `relative` slot and the hook gets
  `crossfade` whenever the section stays rendered (budgets loaded or `emptyStateLabel` set), so
  the leaving skeleton fades out over the empty text or the budgets.
- **`ModelLimitsSection`** SHALL pass `loading={isLoading}`,
  `loadingAppearance={GridLoadingAppearance.Skeleton}` and `loadingLabel` to the kit `Grid`, which
  owns the table skeleton's timing, empty-state suppression and announcement. The section heading
  SHALL stay real.

Each skeleton announces its label through the kit's status region only once it is drawn
(`showSkeleton`), and the shimmer container is `aria-busy` until loading ends.

#### Scenario: A slow load draws the card skeleton

- **GIVEN** `UsageLimitCardGroup` is rendered with `isLoading` and no cards
- **WHEN** `SKELETON_DELAY_MS` passes
- **THEN** a busy region of three placeholder cards is drawn and `'Loading cost limits'` is announced
  by a status region that was already mounted

#### Scenario: A fast load draws nothing

- **WHEN** a section's `isLoading` turns `false` before `SKELETON_DELAY_MS`
- **THEN** no skeleton is drawn, nothing is announced, and the content renders without a reveal fade

#### Scenario: The budgets empty state waits for the skeleton

- **GIVEN** `SpendingBudgetsSection` has drawn its skeleton
- **WHEN** loading ends with no budgets and an `emptyStateLabel`
- **THEN** the empty-state text appears only after `SKELETON_MIN_DURATION_MS`, while the heading was
  visible throughout

#### Scenario: Budgets chrome stays real while loading with an empty-state label

- **WHEN** `SpendingBudgetsSection` is loading and `labels.emptyStateLabel` is set
- **THEN** its heading, description and notice are rendered and readable, and only the budget list
  is a skeleton

#### Scenario: Budgets chrome waits for the data without an empty-state label

- **WHEN** `SpendingBudgetsSection` is loading and `labels.emptyStateLabel` is not set
- **THEN** only the skeleton is drawn, the heading, description and notice hold their space unseen
  and unannounced, and they fade in with the budgets once loaded, or never appear when the list is
  empty

#### Scenario: The table uses the grid's own skeleton

- **WHEN** `ModelLimitsSection` is rendered with `isLoading`
- **THEN** the kit `Grid` shows its skeleton announced as `labels.loadingLabel` (or
  `'Loading model limits'`), and no empty state is shown while it does

#### Scenario: Default labels are announced

- **WHEN** a host passes `isLoading` without a `loadingLabel`
- **THEN** the drawn skeleton announces the section's English default

## MODIFIED Requirements

### Requirement: Accessibility

Each card's progress element SHALL be exposed with an accessible name (from `data.title`) and
`aria-valuetext` set to `data.progressAriaLabel`. Each status badge SHALL expose its status as
readable text (not an icon-only or color-only indicator). The library SHALL NOT introduce its own
`aria-live` region — loaded-state and error feedback are the host's responsibility (see
`usage-data-hook` capability). The one exception is the loading skeleton: while a section's
skeleton is drawn, its loading label is announced through the status region that the kit
`SkeletonShimmer` or `Grid` renders (see "Usage dashboard sections show loading skeletons"); the
library adds no live region of its own.

Contrast: any `#hex` fallback used in the three-tier CSS-variable chain for the prominent amount
text SHALL resolve to at least 7:1 against its paired background fallback (WCAG AAA), per
`.claude/rules/a11y.md`.

#### Scenario: Progress bar has an accessible name and value text
- **WHEN** a capped (non-unlimited) card is rendered
- **THEN** its progress element exposes `role="progressbar"`, an accessible name derived from
  `data.title`, and `aria-valuetext` equal to `data.progressAriaLabel`

#### Scenario: Badge text is readable, not color-only
- **WHEN** a card renders any status badge
- **THEN** the badge's accessible text content equals the corresponding `labels.*BadgeLabel` string

#### Scenario: Loading is announced only through the kit's region
- **WHEN** a section's skeleton is drawn
- **THEN** its loading label is the text of the kit's status region, and the section renders no
  other `aria-live` element

### Requirement: Model limits heading reflects the rendered row count

The library SHALL render `labels.headingLabel` as the section title and `rows.length` as a separate,
visually secondary count in the same semantic heading, so the number of models shown is always
visible next to the "Model limits" title. While `isLoading` is `true` the count SHALL NOT be
rendered, because the number of rows is not yet known.

#### Scenario: Heading reflects row count
- **WHEN** `ModelLimitsSection` is rendered with 5 rows
- **THEN** the heading contains `labels.headingLabel` followed by a separately styled count `5`

#### Scenario: No count while loading
- **WHEN** `ModelLimitsSection` is rendered with `isLoading` and no rows
- **THEN** the heading contains `labels.headingLabel` and no count

### Requirement: Model limits accessibility

The section SHALL be accessible through the ui-kit `Grid`'s own semantics, as follows.

**Grid semantics.**

- The section SHALL expose the ui-kit `Grid`'s named region, with `ariaLabel` set to `labels.headingLabel` followed by the row count, or to `labels.headingLabel` alone while `isLoading` is `true`.
- ag-grid's `grid`, `row`, `columnheader` and `gridcell` semantics SHALL be kept at every width.
- Each period column header SHALL cover both the Tokens and the Cost content of its cells.

**Progress bars.** Each finite token progress bar SHALL have a period-specific accessible name and the host-provided full `aria-valuetext`.

**Decorative imagery.** Empty-state and avatar imagery SHALL stay hidden from assistive technology where it is redundant.

**Period status indicator.** A running-low or limit-reached indicator in a period header SHALL:

- be keyboard-focusable;
- expose its complete host-provided tooltip as its accessible name;
- provide at least a 44×44 CSS-pixel touch target.

#### Scenario: Overall Cost status is explained from the period header

- **WHEN** the day overall Cost status is `LimitReached`
- **THEN** its header renders an error indicator
- **AND** the indicator's accessible tooltip explains that the overall day Cost limit is reached and models cannot be used until the period resets

#### Scenario: Grid name includes rendered row count

- **WHEN** the section has 7 rows
- **THEN** the grid region's accessible name includes the Model tokens limits label and count `7`

#### Scenario: Grid name omits the count while loading

- **WHEN** the section is loading
- **THEN** the grid region's accessible name is the Model tokens limits label with no count

#### Scenario: Period progress has unambiguous context

- **WHEN** assistive technology reaches a model's week token progress bar
- **THEN** its accessible name identifies the week period and Tokens
- **AND** its value text gives the full used/total information

#### Scenario: Reading order is stable

- **WHEN** assistive technology reads a row
- **THEN** its cells are announced in the order Item, Today, This week, This month, Status
