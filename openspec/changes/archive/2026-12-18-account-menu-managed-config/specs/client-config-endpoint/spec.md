## MODIFIED Requirements

### Requirement: Custom client variables remain isolated from built-in settings

The client-config response SHALL include `config.customVariables`, an arbitrary JSON object from the `customVariables` registry key. It SHALL default to `{}` when no object is resolved. It SHALL NOT be spread into built-in config, features, or metadata. Its keys are owned and validated by consuming clients, with no client-specific BFF variables or defaults, with one exception: when an active managed account menu list applies (`account-menu-managed-config`), the BFF SHALL add it under `launchpad.accountMenu` and SHALL NOT change any other key. The DTO and generated OpenAPI client SHALL expose this generic map.

This object is public, including before authentication, and SHALL be the same for every allowed appId, except that the managed account menu lists apply to `ai-dial-chat` only; it is not a tenant-specific or secret store. Operators SHALL supply only public settings. Environment changes take effect after a BFF restart without a frontend rebuild.

#### Scenario: Client keys do not override built-in configuration

- **WHEN** custom variables contain keys also named like built-in config or feature flags
- **THEN** those keys remain under `config.customVariables` and leave built-in values unchanged

#### Scenario: Custom variables are unconfigured

- **WHEN** no valid custom variable object is configured
- **THEN** client-config succeeds with `config.customVariables: {}`

#### Scenario: Managed account menu lists are added to an otherwise empty object

- **WHEN** no custom variable object is configured and an active snapshot publishes `accountMenu.applications`
- **THEN** `config.customVariables` is `{ launchpad: { version: 1, accountMenu: { applications: [...] } } }`

#### Scenario: Other variables are untouched by the merge

- **WHEN** custom variables hold `supportUrl` and a managed list is merged
- **THEN** `supportUrl` keeps its value and no other key changes
