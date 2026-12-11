## MODIFIED Requirements

### Requirement: Usage page renders the aggregate limit cards
The system SHALL provide a `Usage` page component
(`apps/chat/src/pages/SettingsPage/UsageTab/UsageTab.tsx`), rendered by the standalone `/usage` route
(`ROUTES.Usage`, registered through `renderUsageRoute` in `apps/chat/src/app/settings-routes.tsx`) and
not by a Settings tab, that renders a page header (title and one-line description) followed by up
to three aggregate cost-limit cards — Today (`dayCostStats`), This week (`weekCostStats`), This
month (`monthCostStats`) — via the `@epam/ai-dial-usage-dashboard` library's
`UsageLimitCardGroup`'s `cards` prop, mapped from `useUsageData`'s result through the
`@epam/ai-dial-chat-hooks` mapper `mapUsageDataToDashboard` in that fixed order. The header SHALL
render unconditionally, independent of `isLoading`. Its title SHALL be the page's `<h1>`, with
both title and description text sourced from localized `UsageI18nKeys` entries, never hardcoded.
Below the cards it renders `ModelLimitsSection`, fed by `mapUserUsageToModelLimits` and
`mapOverallCostLimitsToPeriodStatuses`.

The page SHALL NOT render a `Spinner` for its data. It SHALL always render its sections and pass
each one the loading flag of the data it shows, so each section draws its own loading skeleton (see
the `usage-dashboard-lib` capability "Usage dashboard sections show loading skeletons"):

- `UsageLimitCardGroup` receives `isLoading` while the initial usage fetch is in flight
  (`useUsageData`'s `isLoading` with no resolved `usage` yet) and the label
  `t(UsageI18nKeys.LoadingCostLimits)`;
- `SpendingBudgetsSection` and `ModelLimitsSection` receive `isLoading` while the initial usage fetch
  is in flight or `useDeployments()` is still loading, because they display deployment names, with
  the labels `t(UsageI18nKeys.BudgetsLoading)` and `t(UsageI18nKeys.LoadingModelLimits)`.

A `refreshToken`-triggered re-fetch keeps the previous figures on screen and passes no loading flag.
While the initial usage fetch is in flight, which sections render follows the operator-configured
`spendingLimitsMode` rather than the effective mode, because the effective mode is not known until
the response arrives (see `usage-spending-budgets`).

The container SHALL include exactly one always-mounted, visually hidden `role="status"`
`aria-live="polite"` page region. It SHALL be empty while any section is loading — each drawn
skeleton announces its own label through the kit's status region — and carry `UsageI18nKeys.Loaded`
once loading ends (followed by `UsageI18nKeys.ModelLimitsEmptyState` when there are no model rows).
It is empty after a fetch failure, because the error notification (see "Deduplicated error
notification on fetch failure" below) already announces that.

#### Scenario: Usage page announces state changes through one page region
- **WHEN** the Usage page moves from loading to resolved data
- **THEN** the page `role="status"` region stays empty while loading and then carries the loaded
  text, and the only other status text on screen is a drawn skeleton's loading label

#### Scenario: Usage page renders the page header
- **WHEN** the Settings page is opened and the `Usage` tab is active, regardless of loading state
- **THEN** the tab renders a localized `<h2>` title and a localized one-line description above the
  cards region

#### Scenario: Usage page renders all three cards
- **WHEN** the Settings page is opened, the `Usage` tab is active, and `getUserUsage()` resolves
  with usable `dayCostStats`/`weekCostStats`/`monthCostStats`
- **THEN** the tab renders `UsageLimitCardGroup` with a `cards` array of three entries, in
  Today/This week/This month order

#### Scenario: Usage page shows skeletons before data arrives
- **WHEN** the Settings page is opened and the `Usage` tab becomes active
- **THEN** the page header renders immediately, no `Spinner` is rendered, and the cards and the
  model limits table receive `isLoading` until `useUsageData`'s `isLoading` becomes `false`

#### Scenario: Deployments loading holds only the sections that show model names
- **WHEN** usage has resolved but `useDeployments()` is still loading
- **THEN** the cost cards render their data, while `ModelLimitsSection` (and `SpendingBudgetsSection`,
  when rendered) still receive `isLoading`

#### Scenario: A refresh shows no skeleton
- **WHEN** a `refreshToken`-triggered re-fetch is in flight after a resolved response
- **THEN** no section receives `isLoading` and the previous figures stay on screen
