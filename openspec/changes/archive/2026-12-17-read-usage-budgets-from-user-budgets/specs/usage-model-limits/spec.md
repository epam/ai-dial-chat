# Spec Delta

## MODIFIED Requirements

### Requirement: chat-hooks reports whether cost limits are configured

`@epam/ai-dial-chat-hooks/usage` SHALL export `hasConfiguredCostLimits(usage: UserLimitStatsResponseDto | undefined, budgets?: UserBudgetDto[]): boolean` from `libs/chat-hooks/src/usage/`. It SHALL return `true` when at least one of `dayCostStats`, `weekCostStats` or `monthCostStats` of `usage`, or a `day` or `month` window of an entry of `budgets` (its `windows`, or the `windows` of any of its `slices`), has a finite `total` below the unlimited threshold (`UNLIMITED_TOTAL_THRESHOLD`). It SHALL return `false` when `usage` is `undefined` and `budgets` is absent or empty, and when every such `total` is at or above the threshold, absent or not finite. `budgets` is the `budgets` list of `GET /api/v1/user/budgets`, whatever its cost object; the helper SHALL NOT read `budgets` of the usage body, which DIAL Core deprecates (epam/ai-dial-core#2523). It SHALL NOT read per-deployment `cost` stats, whose `total` is the unlimited sentinel, SHALL NOT read `minuteCostStats`, which no page period shows, and SHALL NOT read caps. The helper SHALL be pure: it takes no locale, translator or clock. A host SHALL use it to choose the `hiddenColumns` it passes to `ModelLimitsSection`; `apps/chat` `UsageTab` SHALL NOT call it and SHALL keep rendering every column. The README of `libs/chat-hooks` SHALL describe the signature change as breaking, with the host migration.

#### Scenario: No limits configured
- **WHEN** day, week and month cost stats all carry `total` at the unlimited sentinel and `budgets` is empty
- **THEN** `hasConfiguredCostLimits` returns `false`

#### Scenario: One limit configured
- **WHEN** only `monthCostStats.total` is a finite number
- **THEN** `hasConfiguredCostLimits` returns `true`

#### Scenario: Budget limit configured
- **WHEN** the cost stats are unlimited but one entry of the `budgets` argument has a finite `windows.month.total`
- **THEN** `hasConfiguredCostLimits` returns `true`

#### Scenario: Budget kept per object
- **WHEN** the cost stats are unlimited and the only budget has `slices` whose second slice has a finite `windows.day.total`
- **THEN** `hasConfiguredCostLimits` returns `true`

#### Scenario: Usage body budgets are ignored
- **WHEN** the cost stats are unlimited, the usage body still carries a `budgets` entry with a finite window, and no `budgets` argument is passed
- **THEN** `hasConfiguredCostLimits` returns `false`

#### Scenario: No response yet
- **WHEN** `usage` is `undefined` or carries no cost stats, and no `budgets` argument is passed
- **THEN** `hasConfiguredCostLimits` returns `false`

#### Scenario: dial chat is unchanged
- **WHEN** `UsageTab` renders with any usage response
- **THEN** `ModelLimitsSection` receives no `hiddenColumns` and shows all five columns
