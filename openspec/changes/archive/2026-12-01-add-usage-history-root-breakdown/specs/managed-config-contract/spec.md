# Spec Delta

## MODIFIED Requirements

### Requirement: Schema 1.2.0 managed set

Schema version 1.2.0 SHALL manage the ten 1.1.0 config keys unchanged plus `welcomeScreen.description`, `fileManager.availableTabs`, `usageLimits.warningThresholdPercent` and `usageLimits.spendingLimitsMode`, and exactly one feature, `features.usageLimitsControl`. Every 1.0.0 and 1.1.0 payload SHALL remain valid under 1.2.0. The registry SHALL then declare 54 keys: 15 managed, 30 local-only and 9 eligible but unmanaged. The local-only key `analytics.budgetBreakdown` (`ANALYTICS_BUDGET_BREAKDOWN`) is not part of the managed set.

#### Scenario: Exported key set

- **WHEN** the 1.2.0 schema is generated
- **THEN** `properties.config.properties` has the ten 1.1.0 keys plus the four new config keys, and `properties.features.properties` has exactly `features.usageLimitsControl`

#### Scenario: Earlier publications validate under 1.2.0

- **WHEN** every valid fixture of `ai-dial-chat-1.0.0.fixtures.json` and `ai-dial-chat-1.1.0.fixtures.json` is validated against the 1.2.0 artifact with Config Studio's Ajv options
- **THEN** every one is valid

#### Scenario: Keys planned for later versions are rejected

- **WHEN** a 1.2.0 payload sets `config["mcpApps.theme"]` or `features["features.projectsEnabled"]`
- **THEN** validation fails with an `additionalProperties` error at `/config` or `/features`

#### Scenario: Registry counts

- **WHEN** the registry is inspected
- **THEN** it declares 54 keys: 15 managed, 30 local-only and 9 eligible but unmanaged
