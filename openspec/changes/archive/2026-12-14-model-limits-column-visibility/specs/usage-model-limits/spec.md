## ADDED Requirements

### Requirement: chat-hooks reports whether cost limits are configured

`@epam/ai-dial-chat-hooks/usage` SHALL export `hasConfiguredCostLimits(usage: UserLimitStatsResponseDto | undefined): boolean` from `libs/chat-hooks/src/usage/`. It SHALL return `true` when at least one of `dayCostStats`, `weekCostStats`, `monthCostStats` or an entry of `budgets` has a finite `total` below the unlimited threshold (`UNLIMITED_TOTAL_THRESHOLD`), and `false` when `usage` is `undefined`, when every such `total` is at or above the threshold, absent or not finite. It SHALL NOT read per-deployment `cost` stats, whose `total` is the unlimited sentinel, and SHALL NOT read `minuteCostStats`, which no page period shows. The helper SHALL be pure: it takes no locale, translator or clock. A host SHALL use it to choose the `hiddenColumns` it passes to `ModelLimitsSection`; `apps/chat` `UsageTab` SHALL NOT call it and SHALL keep rendering every column.

#### Scenario: No limits configured
- **WHEN** day, week and month cost stats all carry `total` at the unlimited sentinel and `budgets` is empty
- **THEN** `hasConfiguredCostLimits` returns `false`

#### Scenario: One limit configured
- **WHEN** only `monthCostStats.total` is a finite number
- **THEN** `hasConfiguredCostLimits` returns `true`

#### Scenario: Budget limit configured
- **WHEN** the cost stats are unlimited but one `budgets` entry has a finite window `total`
- **THEN** `hasConfiguredCostLimits` returns `true`

#### Scenario: No response yet
- **WHEN** `usage` is `undefined` or carries no cost stats
- **THEN** `hasConfiguredCostLimits` returns `false`

#### Scenario: dial chat is unchanged
- **WHEN** `UsageTab` renders with any usage response
- **THEN** `ModelLimitsSection` receives no `hiddenColumns` and shows all five columns
