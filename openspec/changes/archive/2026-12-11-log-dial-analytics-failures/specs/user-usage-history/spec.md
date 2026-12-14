# Spec Delta

## MODIFIED Requirements

### Requirement: Feature exposure and observability

The route SHALL NOT be gated by `ENABLED_FEATURES` or `ENABLED_FEATURES_ROLES`. Only `ANALYTICS_URL` enables it. The
BFF SHALL log each unavailable outcome once per request: `warn` for `forbidden`, for a degraded `byClient` or
`tokens` and for a root breakdown without the `root_deployment` column, `error` for every other
`unavailable`. Logs SHALL carry the period
and the ADAS outcome, never the token or response rows. The outcome SHALL be the raw ADAS status when ADAS answered
(`DIAL Analytics answered 503`), and otherwise what happened: `timed out`, `aborted by the caller`, `unreachable`,
`an unreadable body`, or the error name. A line SHALL NOT name a status ADAS did not send, nor a mapped exception
class or its status. No new metric is added. The existing HTTP metrics interceptor covers the route.

#### Scenario: Unavailable outcome is logged

- **GIVEN** ADAS answers `502`
- **WHEN** a history request completes
- **THEN** one `error` log line names the ADAS status and the period, and contains neither the token nor any row data

#### Scenario: A failure without an ADAS status is not logged as 503

- **GIVEN** the connection to ADAS is reset, a call times out, or ADAS answers `200` with an HTML page
- **WHEN** a `period=month` history request completes as `unavailable`
- **THEN** its one `error` line reads `Usage history (month) unavailable: DIAL Analytics was unreachable`,
  `… DIAL Analytics timed out` or `… DIAL Analytics answered an unreadable body`, respectively, and contains neither
  `503` nor `ServiceUnavailableException`

#### Scenario: A refusal names the raw status

- **GIVEN** ADAS answers `403` to the schema read
- **WHEN** a history request completes as `forbidden`
- **THEN** its one `warn` line says `DIAL Analytics answered 403` and names the configuration hint, with no exception
  class name

#### Scenario: A degraded optional field names the outcome

- **GIVEN** the required queries succeed and the token totals query times out
- **WHEN** the history is returned
- **THEN** the one `warn` line says that `tokens` was omitted because DIAL Analytics timed out, and does not name
  `503`

#### Scenario: Missing root column is logged as a configuration warning

- **GIVEN** `ANALYTICS_BUDGET_BREAKDOWN=root_nested` and a caller's schema without `root_deployment`
- **WHEN** a budget history request completes
- **THEN** one `warn` log line names `root_deployment`, DIAL Analytics 0.24, `root_nested` and the period, and no
  `error` line is logged

#### Scenario: No UI surface

- **WHEN** this capability ships
- **THEN** it adds no user-visible string, i18n key, RTL behavior or accessibility surface. Those belong to the first
  UI consumer.

### Requirement: Spend totals exposure and observability

The route SHALL NOT be gated by `ENABLED_FEATURES` or `ENABLED_FEATURES_ROLES`; only `ANALYTICS_URL` enables it. It
SHALL log each unavailable outcome once per request: `warn` for `forbidden` and `budget_unsupported`, `error` for
`unavailable`. Logs SHALL carry the period and the ADAS outcome as "Feature exposure and observability" defines it,
never the token or row values. No metric or environment variable is added.

#### Scenario: Unavailable outcome is logged

- **GIVEN** ADAS answers `502` to a totals query
- **WHEN** a totals request completes
- **THEN** one `error` log line names the ADAS status and the period, and contains neither the token nor any row data

#### Scenario: A timeout is not logged as 503

- **GIVEN** a totals query does not answer within `ANALYTICS_TIMEOUT_MS`
- **WHEN** a totals request completes as `unavailable`
- **THEN** its one `error` line says DIAL Analytics timed out, and contains neither `503` nor
  `ServiceUnavailableException`

#### Scenario: No UI surface

- **WHEN** this capability ships
- **THEN** it adds no user-visible string, i18n key, RTL behavior or accessibility surface

### Requirement: Usage sessions exposure and observability

The route SHALL NOT be gated by `ENABLED_FEATURES` or `ENABLED_FEATURES_ROLES`; only `ANALYTICS_URL` enables it. It
SHALL log each unavailable outcome once: `warn` for `forbidden`, `budget_unsupported`, `sessions_unsupported` and an
omitted optional field, `error` for `unavailable`, with the period and the ADAS outcome as "Feature exposure and
observability" defines it, never the token or row values.

#### Scenario: Unavailable outcome is logged

- **GIVEN** ADAS answers `502` to the session page query
- **WHEN** a sessions request completes
- **THEN** one `error` log line names the ADAS status and the period, and contains neither the token nor any session
  id

#### Scenario: A network failure is not logged as 503

- **GIVEN** the connection to ADAS is refused for the session page query
- **WHEN** a sessions request completes as `unavailable`
- **THEN** its one `error` line says DIAL Analytics was unreachable, and contains neither `503` nor
  `ServiceUnavailableException`

#### Scenario: No UI surface

- **WHEN** this capability ships
- **THEN** it adds no user-visible string, i18n key, RTL behavior, accessibility surface, metric or environment
  variable
