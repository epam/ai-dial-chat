# Spec Delta

## ADDED Requirements

### Requirement: An optional per-provider variable declares reusable refresh tokens

Each of the nine providers SHALL accept an optional `AUTH_{PROVIDER_TYPE}_REUSABLE_REFRESH_TOKEN`, for example `AUTH_KEYCLOAK_REUSABLE_REFRESH_TOKEN`. Its value is `true` or `false` (case-insensitive), default `false`. `true` declares that the IdP keeps a used refresh token valid, and enables in-stream renewal (`generation-credential-freshness`). Any other value fails boot, naming the variable.

#### Scenario: The opt-in is read for a configured provider

- **WHEN** `AUTH_KEYCLOAK_CLIENT_ID`, `AUTH_KEYCLOAK_SECRET`, `AUTH_KEYCLOAK_HOST` and `AUTH_KEYCLOAK_REUSABLE_REFRESH_TOKEN=true` are set
- **THEN** the `keycloak` provider is registered with reusable refresh tokens declared, and generations of its sessions may renew in-stream

#### Scenario: The default keeps in-stream renewal off

- **WHEN** a provider is configured without the variable
- **THEN** generations of its sessions never renew in-stream

#### Scenario: An invalid value fails boot

- **WHEN** `AUTH_OKTA_REUSABLE_REFRESH_TOKEN=yes` is set
- **THEN** application boot fails with an error naming `AUTH_OKTA_REUSABLE_REFRESH_TOKEN` and the accepted values

#### Scenario: The variable alone does not configure a provider

- **WHEN** `AUTH_GOOGLE_REUSABLE_REFRESH_TOKEN=true` is set and `AUTH_GOOGLE_CLIENT_ID` is not
- **THEN** no `google` provider is registered, no error is raised, and the provider listing response is unchanged
