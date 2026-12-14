## MODIFIED Requirements

### Requirement: UsageTab renders Model limits below the aggregate cards

The `Usage` tab SHALL render `@epam/ai-dial-usage-dashboard`'s `ModelLimitsSection` below
`UsageLimitCardGroup`, sourced from `useUsageData()`'s already-fetched `usage.deployments` without
an additional API call. It SHALL unconditionally pass the adapter's rows, including zero rows, and
SHALL NOT branch on row count. While the initial usage fetch or `useDeployments()` is loading, the
section SHALL be rendered with `isLoading` and the label `t(UsageI18nKeys.LoadingModelLimits)`, so
its heading stays visible and the kit `Grid` draws its skeleton in place of the rows. After loading,
a zero-row result SHALL render `ModelLimitsSection`'s existing internal empty state while keeping
its heading and row count visible. The aggregate cards SHALL remain unchanged.

`UsageTab` SHALL NOT own a selected Model limits period and SHALL NOT pass period or period-change
props to `ModelLimitsSection`. It SHALL pass `Model tokens limits` as the localized section heading,
the adapter's normalized overall Cost header statuses/tooltips, and a dynamic row count supplied by
the section.

#### Scenario: Fixed comparison table renders below the cards
- **WHEN** Usage finishes loading and at least one deployment has usage in any displayed period
- **THEN** one `ModelLimitsSection` renders below `UsageLimitCardGroup`, with fixed day, week, and
  month data for every included row

#### Scenario: Table skeleton while loading
- **WHEN** the initial usage fetch or the deployment list is still loading
- **THEN** `ModelLimitsSection` renders its heading without a count and receives `isLoading`, and no
  empty state is shown

#### Scenario: Empty comparison renders the section empty state
- **WHEN** Usage finishes loading and the adapter returns zero rows
- **THEN** `ModelLimitsSection` renders its heading, count `0`, and internal empty-state message,
  without a period selector or a separate app-level empty state

#### Scenario: Usage fetch failure preserves existing page behavior
- **WHEN** `useUsageData()` reports a `usageError`
- **THEN** the Model limits section receives no stale or zero-filled rows, aggregate-card failure
  behavior remains unchanged, and no notification is added beyond existing Usage error handling
