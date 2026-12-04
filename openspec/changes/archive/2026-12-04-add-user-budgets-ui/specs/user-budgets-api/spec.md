# Spec Delta

## MODIFIED Requirements

### Requirement: Budgets API contract artifacts

The OpenAPI document and the generated `@epam/ai-dial-chat-api-client` SHALL be regenerated in the same change as the endpoints, so `getUserBudgets` and `putUserDefaultBudget` exist as typed methods and the document passes `npm run openapi:check`. Every success response SHALL declare a response DTO, every status the endpoints return SHALL be declared with `@ApiResponse`, and every DTO field SHALL carry `@ApiProperty` or `@ApiPropertyOptional` metadata. `UpdateDefaultBudgetRequestDto.budget`, `DefaultBudgetResponseDto.budget` and `UserBudgetsResponseDto.defaultBudget` SHALL be declared nullable, so the generated client types them `string | null` and accepts `null` to clear. Frontend wrappers live in `apps/chat/src/server-api/user-budgets.api.ts`. Under the `libs/chat-hooks` exception of AGENTS.md, `libs/chat-hooks` MAY import the generated types `UserBudgetsResponseDto`, `UserBudgetDto`, `UserBudgetSliceDto` and `UserBudgetWindowStatsDto` for its budget hooks and mappers. It receives the calls as callbacks the app passes, and never constructs or configures a client. No other hand-authored library SHALL call these routes or import the generated client for them.

The routes SHALL NOT be gated behind `ENABLED_FEATURES` or `ENABLED_FEATURES_ROLES`, SHALL add no cache and no new telemetry beyond the global request metrics, and SHALL introduce no user-visible string, so there is no i18n key and no RTL impact.

#### Scenario: Generated client exposes the operations

- **WHEN** `npm run openapi` has run
- **THEN** the generated client has `getUserBudgets()` returning `UserBudgetsResponseDto` and `putUserDefaultBudget(...)` returning `DefaultBudgetResponseDto`, and `npm run openapi:check` reports no drift

#### Scenario: Window type is its own

- **WHEN** a consumer reads a budget window
- **THEN** it is typed as `UserBudgetWindowStatsDto` with `total`, `used` and optional `resetsAt`, not as the shared `LimitStatsDto`, because DIAL Core anchors budget windows to its configured rate-limit schedule time zone and sends `resetsAt` with that zone's offset (`Z` for the default UTC schedule), so the UTC-boundary wording of `LimitStatsDto.resetsAt` does not hold for it

#### Scenario: Reserved word `default` keeps its name in the generated client

- **WHEN** the client is generated
- **THEN** `UserBudgetDto` exposes `default`, matching the JSON key, and no `_default` property exists

#### Scenario: Libraries stay isolated

- **WHEN** the budget UI change is merged
- **THEN** among hand-authored libraries only `libs/chat-hooks` imports the generated budget types, it constructs no client and calls no route itself, and no other hand-authored library imports them
