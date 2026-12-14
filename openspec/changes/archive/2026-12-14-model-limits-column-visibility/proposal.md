## Why

The client chat (a separate host that embeds `@epam/ai-dial-usage-dashboard` and `@epam/ai-dial-chat-hooks`) needs to hide columns of the Costs/Usage "Model limits" table, for example to drop the limit presentation while no cost limit is configured and show it again once one is set. `ModelLimitsSection` today renders a fixed set of columns (Item, Today, This week, This month, Status) with no way to turn any of them off, and `chat-hooks` offers no ready answer to "is any cost limit configured?". dial chat itself must keep rendering exactly what it renders now.

## What Changes

- `ModelLimitsSection` gains an optional `hiddenColumns` prop (a list of a new `ModelLimitsColumn` enum members: `Item`, `Day`, `Week`, `Month`, `Status`). Default is no hidden column, so every existing host, including `apps/chat`, is unchanged.
- `@epam/ai-dial-chat-hooks/usage` gains a pure helper `hasConfiguredCostLimits(usage)` that answers from the already-fetched `UserLimitStatsResponseDto` whether at least one overall cost limit (day, week, month, and the budgets) is finite. The client uses it to decide when to pass `hiddenColumns`.
- No data-flow change: the client already receives everything needed through `GET /api/v1/user/usage` (`dayCostStats`, `weekCostStats`, `monthCostStats`, `minuteCostStats`, `budgets`); the proposal records this finding and the sentinel rule (`total >= 2 ** 53` means unlimited).
- `apps/chat` (`UsageTab`) is NOT changed and passes no `hiddenColumns`. No backend, OpenAPI or env change.
- Not breaking: the new prop and helper are additive.

## Findings (client data availability)

- Cost limits are exposed as `LimitStatsDto { total, used, resetsAt }` per period on `UserLimitStatsResponseDto`; unlimited is `total >= 2 ** 53` (`UNLIMITED_TOTAL_THRESHOLD` in `libs/chat-hooks/src/shared/usage-stat.ts`).
- Per-deployment `cost` stats are the unlimited sentinel in every observed payload, so "cost limits configured" must be read from the top-level stats and `budgets`, not from table rows.
- The table has no column literally named "Limit": limits render inside the Today / This week / This month cells. The client hides whichever of these columns it needs through `hiddenColumns`; a dedicated Limit column in the client is the client's own column and out of scope here.

## Alternatives considered

- Hide-by-prop (`hiddenColumns`) — chosen: additive, smallest API, no lib knowledge of "cost limits".
- Lib-internal auto-hide when no limit is configured — rejected: changes dial chat and puts a product rule in a lib.
- Full `columns` override (order, labels, custom renderers) — rejected as scope creep for the stated need; can be added later.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `usage-dashboard-lib`: `ModelLimitsSection` accepts `hiddenColumns` and omits those columns.
- `usage-model-limits`: `chat-hooks` exposes `hasConfiguredCostLimits` for hosts that gate column visibility on configured cost limits.

## Impact

- `libs/usage-dashboard` (`ModelLimitsSection.tsx`, `models/model-limits-props.ts`, `index.ts`, README), a lib touched, kept host-agnostic: it receives a plain list of column ids and knows nothing about cost limits.
- `libs/chat-hooks` (`src/usage/`, `src/entry-points/usage.ts`, README), under the existing DIAL-Core response-adapter exception in `.claude/rules/libs.md` (driven by the response's sentinel shape).
- i18n: none (no new user-visible strings). RTL: none (column omission only). Loading skeleton: no new surface; the existing grid skeleton just renders fewer columns.
- `apps/chat`: no change.
