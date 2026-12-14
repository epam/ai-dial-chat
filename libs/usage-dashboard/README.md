# @epam/ai-dial-usage-dashboard

## Overview

Provides `UsageLimitCardGroup` and `UsageLimitCard`, presentational cards for a caller's aggregate
cost-budget usage over a calendar period (the current UTC day, week, and month), and
`ModelLimitsSection`, a presentational per-model comparison table with fixed Today / This week /
This month columns. Each period groups Tokens usage/progress with a compact attributed Cost line, and a final
Status reflects the host-derived result across model-token and overall Cost limits in all periods.
Overall Cost warning/reached indicators, their tooltips, and an optional preformatted reset-time
line are supplied for the matching period headers. All components are fully host-agnostic: they take already-normalized,
preformatted amounts, status enums, and localized labels via props — they never interpret raw API
data, format currency, detect the unlimited sentinel, or compute percentages themselves.
`UsageLimitCardGroup` renders each card as its own independent, equally-sized box: stacked on mobile,
side by side on desktop. `UsageLimitCard` is also exported standalone for a single-card use case.
`SpendingBudgetsSection` lists a caller's spending budgets under one heading, each with its title,
an optional model-coverage line and its own period cards; which budgets to list, and every string
including the optional notice and empty state, comes from the host.

### BREAKING — period properties renamed to calendar names

The three fixed periods are DIAL Core **calendar** windows anchored to UTC boundaries (UTC midnight,
UTC week start, UTC month start), not trailing windows of 24 hours, 7 days, or 30 days. The property
names were renamed accordingly; the old names are no longer exported or accepted.

| Type                       | Old property             | New property       |
| -------------------------- | ------------------------ | ------------------ |
| `ModelLimitRow`            | `last24Hours`            | `day`              |
| `ModelLimitRow`            | `last7Days`              | `week`             |
| `ModelLimitRow`            | `last30Days`             | `month`            |
| `ModelLimitPeriodStatuses` | `last24Hours`            | `day`              |
| `ModelLimitPeriodStatuses` | `last7Days`              | `week`             |
| `ModelLimitPeriodStatuses` | `last30Days`             | `month`            |
| `ModelLimitsLabels`        | `last24HoursColumnLabel` | `dayColumnLabel`   |
| `ModelLimitsLabels`        | `last7DaysColumnLabel`   | `weekColumnLabel`  |
| `ModelLimitsLabels`        | `last30DaysColumnLabel`  | `monthColumnLabel` |

Column-label **values** should change with them — pass `Today` / `This week` / `This month` rather
than `Last 24 hours` / `Last 7 days` / `Last 30 days`.

### BREAKING — DTO-interpreting utilities removed

`mapUsageDataToDashboard`, `mapUserUsageToModelLimits`, `mapOverallCostLimitsToPeriodStatuses`, the
`USAGE_DATA_I18N_KEYS` / `USAGE_MODEL_LIMITS_I18N_KEYS` constants, and the `FormatResetTime` /
`ResetTimeDisplayLike` types are no longer exported. They interpreted generated
`@epam/ai-dial-chat-api-client` DTOs — the DIAL Core unlimited sentinel, period field names, and the
`DeploymentItemDtoTypeEnum.Model` filter — which is host-owned knowledge this library must not carry.
No compatibility wrapper is kept; a DTO-bound wrapper would preserve exactly the coupling this change
removes. Install `@epam/ai-dial-chat-hooks` and import the three functions from there instead — they
are the narrow, explicitly justified DIAL-Core-response-adapter exception recorded in AGENTS.md
§Library isolation, so a host no longer needs to copy them into its own edge code.

```tsx
// The host imports rendering from this package and the adapter from @epam/ai-dial-chat-hooks.
import { mapUsageDataToDashboard } from '@epam/ai-dial-chat-hooks';
import { UsageLimitCardGroup } from '@epam/ai-dial-usage-dashboard';

const cards = mapUsageDataToDashboard(usage, t, formatResetTime);
// <UsageLimitCardGroup cards={cards} labels={labels} /> — call shape unchanged
```

A host that only renders cards/rows it already normalizes is unaffected. Component props, status
enums, `./styles.css`, theme tokens, and the public `dial-*` classes are unchanged.

Migration: install `@epam/ai-dial-chat-hooks` (if not already), switch the import's source module
from this package to `@epam/ai-dial-chat-hooks`, and keep calling it with the same arguments and
passing its result to the same component prop.

The functions, both `USAGE_*_I18N_KEYS` constants, and `FormatResetTime` are available from
the `chat-hooks` root and `@epam/ai-dial-chat-hooks/usage`. The former
`ResetTimeDisplayLike` type is now named `ResetTimeDisplay` in `chat-hooks`; update that
named import as well. Its structural fields remain `resetsAtMs`, `isoValue`, `label`,
and `ariaLabel`, so the host's formatter can keep returning the same shape.

Keep `@epam/ai-dial-usage-dashboard` installed when using these adapters: it is an
optional peer of `chat-hooks`, but the root and `./usage` entry points load its display
enums at runtime. Importing from `./usage` avoids the root's broader feature-peer
requirements; consult the [entry-point dependency table](../chat-hooks/README.md)
for the complete peer contract.

### Reset times

`UsageLimitCardData` and `ModelLimitPeriodStatus` each accept an optional trio of host-preformatted
reset-time strings — `resetLabel` (visible text), `resetIsoValue` (the machine-readable instant for
the rendered `<time dateTime>`), and `resetAriaLabel` (the spoken form, which should name the
timezone in full rather than as an offset). When `resetAriaLabel` is supplied the library renders it
on a visually-hidden sibling and marks the visible `<time>` `aria-hidden`, because `aria-label` is
not reliably supported on a bare `<time>`; with no `resetAriaLabel` the visible line is its own
accessible name. A Model-limits period header shows no reset line: it renders a focusable info
icon whose tooltip holds the `<time>` with `resetLabel`, and whose accessible name is
`resetAriaLabel` (or `resetLabel` when no spoken form is supplied). The library renders every string verbatim: it imports no `Intl`, accepts no locale, timezone, or raw timestamp, and never parses
or reformats a value. All three are absent together when the host could not format a reset time, in
which case the card or header renders exactly as it did before reset times existed. A card renders
its reset line even when `isUnlimited` is `true` — an unconfigured limit still accumulates spend
against a period that rolls over.

## Installation

```json
{
  "dependencies": {
    "@epam/ai-dial-usage-dashboard": "*"
  }
}
```

Import the stylesheet once in the consuming app:

```ts
import '@epam/ai-dial-usage-dashboard/styles.css';
```

## Peer Dependencies

- `react` ^19.2.8
- `@epam/ai-dial-chat-shared` \*
- `@epam/ai-dial-ui-kit`

## Components

### UsageLimitCardGroup

```tsx
import {
  UsageLimitCardGroup,
  UsageLimitStatus,
} from '@epam/ai-dial-usage-dashboard';

<UsageLimitCardGroup
  cards={[
    {
      title: 'Today',
      periodDescription: 'Today',
      used: 3.6,
      total: 4,
      usedLabel: '$3.60',
      totalLabel: '$4.00',
      remainingLabel: '$0.40',
      usedPercent: 90,
      status: UsageLimitStatus.RunningLow,
      progressAriaLabel: '$3.60 of $4.00, 90% used',
    },
    {
      title: 'This month',
      periodDescription: 'This month',
      used: 41,
      total: 120,
      usedLabel: '$41.00',
      totalLabel: '$120.00',
      remainingLabel: '$79.00',
      usedPercent: 34,
      status: UsageLimitStatus.Default,
      progressAriaLabel: '$41.00 of $120.00, 34% used',
      resetLabel: 'Resets Oct 1, 2026, 2:00 AM GMT+2',
      resetIsoValue: '2026-10-01T00:00:00Z',
      resetAriaLabel:
        'Usage resets Oct 1, 2026, 2:00 AM Central European Summer Time',
    },
  ]}
  labels={{
    defaultBadgeLabel: 'Within limits',
    runningLowBadgeLabel: 'Running low',
    limitReachedBadgeLabel: 'Limit reached',
    usedOfTotalLabel: ({ total }) => `used of ${total}`,
    remainingCaptionLabel: ({ remaining }) => `${remaining} left`,
    usedPercentLabel: ({ percent }) => `${percent}%`,
  }}
/>;
```

Pass `styles={{ colors, typography }}` to override the per-card background/accent colors or the
typography classes (applied as CSS custom properties and class overrides):

```tsx
<UsageLimitCardGroup
  cards={cards}
  labels={labels}
  styles={{ colors: { cardBackground: '#0e1320' } }}
/>
```

#### Loading

Pass `isLoading` (default `false`) only while the host fetches the cards for the first time. Keep
it `false` while refreshing cards that are already shown: while it is `true` the group hides them
behind the skeleton. After the kit's show delay the group draws three placeholder cards in the same grid, with the cards' padding,
background and typography line heights, under one `SkeletonShimmer`, and announces
`labels.loadingLabel` (default `'Loading cost limits'`). A load that ends within the delay draws
nothing. Once the skeleton has met its minimum display time the cards fade in while the skeleton
fades out over them; for an empty `cards` the skeleton goes at once and the group renders nothing.
The library never decides that data is loading.

```tsx
<UsageLimitCardGroup
  cards={cards}
  labels={{ ...labels, loadingLabel: 'Loading cost limits' }}
  // The first load only: a refresh keeps the loaded cards on screen.
  isLoading={isUsageLoading && usage == null}
/>
```

### UsageLimitCard

Renders a single card:

```tsx
import {
  UsageLimitCard,
  UsageLimitStatus,
} from '@epam/ai-dial-usage-dashboard';

<UsageLimitCard
  data={{
    title: 'Today',
    periodDescription: 'Today',
    used: 0.4,
    total: 4,
    usedLabel: '$0.40',
    totalLabel: '$4.00',
    remainingLabel: '$3.60',
    isUnlimited: false,
    usedPercent: 10,
    status: UsageLimitStatus.Default,
    progressAriaLabel: '$0.40 of $4.00, 10% used',
  }}
  labels={{
    defaultBadgeLabel: 'Within limits',
    runningLowBadgeLabel: 'Running low',
    limitReachedBadgeLabel: 'Limit reached',
    usedOfTotalLabel: ({ total }) => `used of ${total}`,
    remainingCaptionLabel: ({ remaining }) => `${remaining} left`,
    usedPercentLabel: ({ percent }) => `${percent}%`,
  }}
/>;
```

### SpendingBudgetsSection

Renders a `section` named by its `h2` heading, an optional description and informational notice,
and one `role="group"` per budget (named by its `h3` title) with its cards laid out like
`UsageLimitCardGroup`. With an empty `budgets` list it renders the heading and
`labels.emptyStateLabel`, or nothing when that label is not set. The notice is a kit
`Notification` with `role="note"`: static page content, not a live region. The component knows
nothing about DIAL Core spending-limit modes or cost objects; the host decides whether to render it.

```tsx
import {
  SpendingBudgetsSection,
  UsageLimitStatus,
} from '@epam/ai-dial-usage-dashboard';

<SpendingBudgetsSection
  budgets={[
    {
      id: 'org-wide',
      title: 'Organization-wide',
      coverageLabel: 'All models',
      cards: [
        {
          title: 'Today',
          periodDescription: 'Today',
          used: 1.2,
          total: 10,
          usedLabel: '$1.20',
          totalLabel: '$10',
          remainingLabel: '$8.80',
          usedPercent: 12,
          status: UsageLimitStatus.Default,
          progressAriaLabel: '$1.20 of $10, 12% used',
        },
      ],
    },
  ]}
  labels={{
    headingLabel: 'Budgets',
    descriptionLabel:
      'Model requests are charged to the first budget that covers the model.',
    noticeLabel: 'These budgets are not enforced yet.',
    emptyStateLabel: 'No budget is assigned to you.',
  }}
  cardLabels={{
    defaultBadgeLabel: 'Within limits',
    runningLowBadgeLabel: 'Running low',
    limitReachedBadgeLabel: 'Limit reached',
    usedOfTotalLabel: ({ total }) => `used of ${total}`,
    remainingCaptionLabel: ({ remaining }) => `${remaining} left`,
    usedPercentLabel: ({ percent }) => `${percent}%`,
  }}
/>;
```

`styles.colors` (`SpendingBudgetsSectionColors`), each falling back to a theme token:

| Field              | Fallback           |
| ------------------ | ------------------ |
| `headingColor`     | `--text-primary`   |
| `descriptionColor` | `--text-secondary` |
| `titleColor`       | `--text-primary`   |
| `coverageColor`    | `--text-secondary` |

`styles.typography` (`SpendingBudgetsSectionTypography`): `headingClassName` (default
`'dial-h3-text'`), `descriptionClassName` (`'dial-small-text'`), `titleClassName`
(`'dial-body-semi-text'`), `coverageClassName` (`'dial-small-text'`). `styles.cards` is a
`UsageLimitCardGroupStyles` forwarded to every card.

#### Loading

Pass `isLoading` (default `false`) only while the budgets load for the first time. Keep it `false`
while refreshing budgets that are already shown: while it is `true` the section hides them behind
the skeleton. With `labels.emptyStateLabel` set the section always renders, so its heading,
description and notice stay rendered. Without it the section disappears for an empty list, which is
not yet known, so the heading, description and notice keep their space but are neither drawn nor
exposed to assistive technology until the budgets load; they then fade in with the budgets, so
nothing below them moves, and never appear for an empty list. The budget list is replaced, after the
kit's show delay, by one placeholder budget (a title bar above a shorter, lighter coverage bar, and
three placeholder cards) announced as `labels.loadingLabel`
(default `'Loading spending budgets'`). The empty-state text, the budgets, and the
render-nothing outcome for an empty list without `emptyStateLabel` wait until the skeleton has met
its minimum display time; the empty text or the budgets then fade in while the skeleton fades out
over them, and when the section renders nothing the skeleton goes at once. `cardLabels.loadingLabel`
is not announced here.

```tsx
<SpendingBudgetsSection
  budgets={budgets}
  labels={{ headingLabel: 'Budgets', loadingLabel: 'Loading spending budgets' }}
  cardLabels={cardLabels}
  isLoading={isUsageLoading && usage == null}
/>
```

### ModelLimitsSection

Renders a "Model tokens limits" heading with the rendered row count and one fixed comparison table per
model: Item, Today, This week, This month, and Status. Every period cell contains Tokens
followed by an attributed Cost amount supplied by the host. Cost has no visible sublabel,
per-model limit, or progress bar; `costLabel` supplies screen-reader context. Overall Cost statuses
can add warning/reached icons with accessible tooltips to the period headers.

The table is the ui-kit 2.0 `Grid` (`@epam/ai-dial-ui-kit/grid`) in its "Chat table" appearance
(`GridAppearance.Chat`: a borderless card with a 12px corner and the MD shadow, row dividers
inset by the cell padding), sized to its rows at 84px each. It renders the same five columns at
every width: on a narrow screen it scrolls horizontally inside its own box, so the page never
does. Its frame, header and row dividers come from the `Grid` theme; `styles.colors` covers cell
content only:

```tsx
import {
  ModelLimitMetricKind,
  ModelLimitsSection,
  ModelLimitStatus,
} from '@epam/ai-dial-usage-dashboard';

<ModelLimitsSection
  periodStatuses={{
    day: {
      status: ModelLimitStatus.LimitReached,
      tooltipLabel:
        "Overall cost limit for today is reached. Models can't be used until the period resets, regardless of remaining token limits.",
      resetLabel: 'Resets Sep 16, 2026, 2:00 AM GMT+2',
      resetIsoValue: '2026-09-16T00:00:00Z',
      resetAriaLabel:
        'Usage resets Sep 16, 2026, 2:00 AM Central European Summer Time',
    },
    week: { status: ModelLimitStatus.WithinLimits },
    month: { status: ModelLimitStatus.WithinLimits },
  }}
  rows={[
    {
      id: 'gpt-4o',
      name: 'GPT-4o',
      version: '2024-08-06',
      avatarSrc: 'https://example.com/gpt-4o.png',
      day: {
        tokens: {
          kind: ModelLimitMetricKind.Finite,
          usedLabel: '4K',
          totalLabel: '10K',
          usedPercent: 40,
          status: ModelLimitStatus.WithinLimits,
          ariaLabel: '4,000 of 10,000 tokens used, 40%',
        },
        cost: {
          kind: ModelLimitMetricKind.Unlimited,
          usedLabel: '$3.20 spent',
          ariaLabel: '$3.20 spent',
        },
      },
      week: {
        tokens: {
          kind: ModelLimitMetricKind.Finite,
          usedLabel: '52K',
          totalLabel: '70K',
          usedPercent: 74.3,
          status: ModelLimitStatus.WithinLimits,
          ariaLabel: '52,000 of 70,000 tokens used, 74%',
        },
        cost: {
          kind: ModelLimitMetricKind.Unlimited,
          usedLabel: '$18.60 spent',
          ariaLabel: '$18.60 spent',
        },
      },
      month: {
        tokens: {
          kind: ModelLimitMetricKind.Finite,
          usedLabel: '240K',
          totalLabel: '300K',
          usedPercent: 80,
          status: ModelLimitStatus.RunningLow,
          ariaLabel: '240,000 of 300,000 tokens used, 80%',
        },
        cost: {
          kind: ModelLimitMetricKind.Unlimited,
          usedLabel: '$55.10 spent',
          ariaLabel: '$55.10 spent',
        },
      },
      status: ModelLimitStatus.RunningLow,
    },
  ]}
  labels={{
    headingLabel: 'Model tokens limits',
    itemColumnLabel: 'Item',
    dayColumnLabel: 'Today',
    weekColumnLabel: 'This week',
    monthColumnLabel: 'This month',
    statusColumnLabel: 'Status',
    tokensLabel: 'Tokens',
    costLabel: 'Cost',
    modelTypeLabel: 'Model',
    noLimitLabel: 'No limit',
    unavailableLabel: 'Not available',
    withinLimitsBadgeLabel: 'Within limits',
    runningLowBadgeLabel: 'Running low',
    limitReachedBadgeLabel: 'Limit reached',
    noLimitBadgeLabel: 'No limit',
    unavailableBadgeLabel: 'Unavailable',
    emptyStateLabel: 'No models to show yet.',
  }}
/>;
```

`ModelLimitsSection` never fetches data or infers the unlimited sentinel, percentage, supporting
label, header status, tooltip, or row status. The host derives `kind`, `usedPercent`, and `status`
for every token/cost cell, supplies `Follows cost limit` through an unlimited token cell's optional
`supportingLabel`, and combines model-token plus overall Cost limits into the final row `status`.
Cost renders its normalized attributed-spend `usedLabel` (or the unavailable state), even though the
cell keeps its metric kind, plus the cost cell's optional `supportingLabel` as a second line when the
cell is not unavailable (for example `Includes cost of models it called` on an agent row). Each
row's type caption is its optional `typeLabel` when non-empty, otherwise `labels.modelTypeLabel`;
the library never decides which rows get one. All three periods are always present; there is no
period selector state.

```tsx
import type { ModelLimitRow } from '@epam/ai-dial-usage-dashboard';

declare const modelRow: ModelLimitRow; // a row built as in the example above

const agentRow: ModelLimitRow = {
  ...modelRow,
  id: 'llm-router',
  name: 'LLM Router',
  typeLabel: 'Agent',
};
```

The heading and row count remain visible when `rows` is empty; the grid shows its empty state
with `labels.emptyStateLabel`.

#### Loading

Pass `isLoading` (default `false`) only while the rows load for the first time. Keep it `false`
while refreshing rows that are already shown: while it is `true` the table hides them behind its
skeleton. The section hands it to the kit
`Grid` with `GridLoadingAppearance.Skeleton`, so the grid owns the skeleton rows, their timing,
the empty-state suppression and the announcement of `labels.loadingLabel` (default
`'Loading model limits'`). The heading stays visible; the row count — in the heading and in the
grid's accessible name — is omitted while loading.

```tsx
<ModelLimitsSection
  rows={rows}
  labels={{ ...labels, loadingLabel: 'Loading model limits' }}
  periodStatuses={periodStatuses}
  isLoading={(isUsageLoading && usage == null) || isDeploymentsLoading}
/>
```

#### Hiding columns

Pass `hiddenColumns` (default: none) to leave columns out of the table, headers included. The members of
`ModelLimitsColumn` are `Item`, `Day`, `Week`, `Month` and `Status`. The section never hides a column on its own;
the host decides, and should memoize the array.

```tsx
import {
  ModelLimitsColumn,
  ModelLimitsSection,
} from '@epam/ai-dial-usage-dashboard';

const hiddenColumns = [ModelLimitsColumn.Week, ModelLimitsColumn.Month];

<ModelLimitsSection
  rows={rows}
  labels={labels}
  periodStatuses={periodStatuses}
  hiddenColumns={hiddenColumns}
/>;
```

## Types

- `UsageLimitStatus` — `Default | RunningLow | LimitReached`
- `UsageLimitCardData` — `{ title, periodDescription, used, total, usedLabel, totalLabel?, remainingLabel?, isUnlimited?, usedPercent?, status, progressAriaLabel, resetLabel?, resetIsoValue?, resetAriaLabel? }`
- `UsageLimitCardGroupLabels` — `{ defaultBadgeLabel, runningLowBadgeLabel, limitReachedBadgeLabel, usedOfTotalLabel, remainingCaptionLabel, usedPercentLabel, loadingLabel? }`
- `UsageLimitCardGroupProps` — `{ cards, labels, styles?, isLoading? }`
- `UsageLimitCardProps` — `{ data, labels, styles? }`
- `UsageLimitCardGroupStyles` — `{ colors?, typography? }`
- `UsageLimitCardGroupColors` — CSS-custom-property color overrides
- `UsageLimitCardGroupTypography` — typography class overrides
- `SpendingBudgetData` — `{ id, title, coverageLabel?, cards }`
- `SpendingBudgetsSectionLabels` — `{ headingLabel, descriptionLabel?, noticeLabel?, emptyStateLabel?, loadingLabel? }`
- `SpendingBudgetsSectionProps` — `{ budgets, labels, cardLabels, styles?, isLoading? }`
- `SpendingBudgetsSectionStyles` — `{ colors?, typography?, cards? }`
- `SpendingBudgetsSectionColors` — CSS-custom-property color overrides for the heading, description, budget titles and coverage lines
- `SpendingBudgetsSectionTypography` — typography class overrides
- `ModelLimitStatus` — `WithinLimits | RunningLow | LimitReached | NoLimit | Unavailable`
- `ModelLimitMetricKind` — `Finite | Unlimited | Unavailable`
- `ModelLimitsColumn` — `Item | Day | Week | Month | Status`
- `ModelLimitMetricCell` — `{ kind, usedLabel?, totalLabel?, usedPercent?, status?, supportingLabel?, ariaLabel }`
- `ModelLimitPeriodCell` — `{ tokens: ModelLimitMetricCell, cost: ModelLimitMetricCell }`
- `ModelLimitPeriodStatus` — `{ status, tooltipLabel?, resetLabel?, resetIsoValue?, resetAriaLabel? }`
- `ModelLimitPeriodStatuses` — `{ day, week, month }`
- `ModelLimitRow` — `{ id, name, version?, avatarSrc?, typeLabel?, day, week, month, status }`
- `ModelLimitsLabels` — `{ headingLabel, itemColumnLabel, dayColumnLabel, weekColumnLabel, monthColumnLabel, statusColumnLabel, tokensLabel, costLabel, modelTypeLabel, noLimitLabel, unavailableLabel, withinLimitsBadgeLabel, runningLowBadgeLabel, limitReachedBadgeLabel, noLimitBadgeLabel, unavailableBadgeLabel, emptyStateLabel, loadingLabel? }`
- `ModelLimitsSectionProps` — `{ rows, labels, periodStatuses, styles?, hiddenColumns?, isLoading? }`
- `ModelLimitsStyles` — `{ colors?, typography? }`
- `ModelLimitsColors` — CSS-custom-property color overrides for cell content: heading, heading count, name, model type, version, value, secondary value, progress, indicator, badge and neutral status colors
- `ModelLimitsTypography` — typography class overrides

## Public class names

A host embedding this package cannot style it through its CSS-module locals —
they are hashed at build time — nor through DOM order or ARIA attributes, which
are structure and accessibility contracts rather than styling ones. Selected
elements therefore carry a stable public class.

| Key         | Class                             | Element                                                                 |
| ----------- | --------------------------------- | ----------------------------------------------------------------------- |
| `card`      | `dial-usage-dashboard-card`       | One usage-limit card, which carries the themed CSS variables            |
| `cardGroup` | `dial-usage-dashboard-card-group` | The responsive grid a `UsageLimitCardGroup` lays its cards out in       |
| `budgets`   | `dial-usage-dashboard-budgets`    | A `SpendingBudgetsSection` root, which carries its themed CSS variables |
| `budget`    | `dial-usage-dashboard-budget`     | One budget group: title, coverage line and cards                        |

```tsx
import { USAGE_DASHBOARD_CLASS } from '@epam/ai-dial-usage-dashboard';

USAGE_DASHBOARD_CLASS.card; // 'dial-usage-dashboard-card'
```

A card's accessible name is built from its title and its period description,
both localisable, so it was never usable as a selector.

The classes carry no declarations of their own: nothing in `styles.css`
selects on them, so they change nothing until a host writes a rule. Renaming
one, or moving it to a different element, is a breaking change. The convention
is in [`openspec/lib-styling-guide.md`](../../openspec/lib-styling-guide.md).

Write host overrides with CSS logical properties (`margin-inline-start`,
`inset-inline-end`) so they keep working under `dir="rtl"`.
