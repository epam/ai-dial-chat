# Spec: auth-provider-env-config

## Purpose

Per-provider environment-variable configuration of the fixed set of auth providers, including fail-fast boot validation and header-token authentication.

## Requirements

### Requirement: Fixed, hardcoded provider ids

The system SHALL support exactly nine OIDC providers — Auth0, Azure AD, Azure B2C, GitLab, Google, Keycloak, PingID, Cognito, Okta — each identified by a hardcoded id constant (`auth0`, `azure-ad`, `azure-b2c`, `gitlab`, `google`, `keycloak`, `ping-id`, `cognito`, `okta`). No environment variable SHALL determine or override a provider's id.

#### Scenario: Provider id is not configurable

- **WHEN** the application boots with `AUTH_AUTH0_CLIENT_ID`, `AUTH_AUTH0_SECRET`, and `AUTH_AUTH0_HOST` set
- **THEN** the registered provider's id is exactly `auth0`, regardless of any other environment variable value

### Requirement: Per-provider environment variables configure providers

The system SHALL read each provider's configuration from discrete environment variables named `AUTH_{PROVIDER_TYPE}_{FIELD_NAME}` (matching the reference DIAL Chat frontend convention).

#### Scenario: Auth0 configured via discrete variables

- **WHEN** `AUTH_AUTH0_CLIENT_ID`, `AUTH_AUTH0_SECRET`, and `AUTH_AUTH0_HOST` are set
- **THEN** the system registers an `auth0` provider using those values, deriving the OIDC issuer from `AUTH_AUTH0_HOST` with a trailing slash (`https://tenant.auth0.com/` for `AUTH_AUTH0_HOST=tenant.auth0.com`)

### Requirement: The legacy AUTH_PROVIDERS variable is no longer supported

The system SHALL NOT read or parse an `AUTH_PROVIDERS` environment variable. Provider registration SHALL always be assembled from the discrete `AUTH_{PROVIDER_TYPE}_{FIELD_NAME}` variables described in this capability.

#### Scenario: AUTH_PROVIDERS has no effect

- **WHEN** an `AUTH_PROVIDERS` environment variable is set (legacy JSON-array value, malformed value, or otherwise) alongside one or more discrete `AUTH_{PROVIDER_TYPE}_{FIELD_NAME}` variables
- **THEN** the system ignores `AUTH_PROVIDERS` entirely and registers providers using only the discrete variables

### Requirement: A provider is included only when its variables are present

For each of the nine providers, the system SHALL treat the provider's `CLIENT_ID` variable (`AUTH_{PROVIDER_TYPE}_CLIENT_ID`) as the presence signal. A provider whose `CLIENT_ID` variable is unset SHALL be entirely excluded from the assembled provider list, with no error raised for that provider.

#### Scenario: Unconfigured provider is skipped silently

- **WHEN** none of the `AUTH_OKTA_*` environment variables are set
- **THEN** no `okta` provider is registered and no error is raised for Okta specifically

#### Scenario: Only configured providers appear in the list

- **WHEN** only Auth0 and Google are configured via their respective environment variables
- **THEN** `ProviderRegistryService.listProviders()` returns exactly two entries, with ids `auth0` and `google`

### Requirement: Partial provider configuration fails application boot

When a provider's `CLIENT_ID` variable is set but another field required for that provider (its client secret field, and its host/tenant/issuer field) is missing, the system SHALL throw a descriptive error during application boot identifying the provider by its default label and naming the missing variable (`<Label> is configured but <VAR> is missing`, from `requireField` in `apps/chat-api/src/auth/providers/provider-builders.ts`), and SHALL NOT start serving requests. Azure B2C's secret variable is `AUTH_AZURE_B2C_CLIENT_SECRET` and Okta's is `AUTH_OKTA_CLIENT_SECRET`; every other provider uses `AUTH_{PROVIDER_TYPE}_SECRET`.

#### Scenario: Missing secret fails boot

- **WHEN** `AUTH_AUTH0_CLIENT_ID` and `AUTH_AUTH0_HOST` are set but `AUTH_AUTH0_SECRET` is not set
- **THEN** application boot fails with the error `Auth0 is configured but AUTH_AUTH0_SECRET is missing`

#### Scenario: Missing host/tenant/issuer fails boot

- **WHEN** `AUTH_AZURE_AD_CLIENT_ID` and `AUTH_AZURE_AD_SECRET` are set but `AUTH_AZURE_AD_TENANT_ID` is not set
- **THEN** application boot fails with the error `Azure AD is configured but AUTH_AZURE_AD_TENANT_ID is missing`

### Requirement: Provider-specific issuer derivation

The system SHALL derive each provider's OIDC issuer URL as follows, matching the reference app's documented formulas:

- Auth0: `${resolved AUTH_AUTH0_HOST}/`
- Azure AD: `https://login.microsoftonline.com/${AUTH_AZURE_AD_TENANT_ID}/v2.0`
- Azure B2C: `AUTH_AZURE_B2C_ISSUER` if set; otherwise `https://${AUTH_AZURE_B2C_TENANT_ID}.b2clogin.com/${AUTH_AZURE_B2C_TENANT_ID}.onmicrosoft.com/${AUTH_AZURE_B2C_USER_FLOW}/v2.0`
- GitLab: resolved `AUTH_GITLAB_HOST`
- Google: the fixed constant `https://accounts.google.com` (no host variable)
- Keycloak: resolved `AUTH_KEYCLOAK_HOST`
- PingID: resolved `AUTH_PING_ID_HOST`
- Cognito: resolved `AUTH_COGNITO_HOST`
- Okta: `AUTH_OKTA_ISSUER` directly

A host variable is "resolved" by taking its value as given when it already carries an `http://` or `https://` scheme, and by prepending `https://` when it does not; trailing slashes are stripped from the result. A host variable whose value carries any other scheme SHALL fail application boot with an error naming that variable.

#### Scenario: Bare host is assumed to be HTTPS

- **WHEN** `AUTH_KEYCLOAK_HOST=keycloak.example.com/realms/dial`
- **THEN** the derived issuer is `https://keycloak.example.com/realms/dial`

#### Scenario: Explicit scheme in a host variable is preserved

- **WHEN** `AUTH_KEYCLOAK_HOST=http://keycloak.internal:8080/realms/dial`
- **THEN** the derived issuer is exactly `http://keycloak.internal:8080/realms/dial`, with no `https://` prefix added

#### Scenario: Unsupported scheme in a host variable fails boot

- **WHEN** `AUTH_KEYCLOAK_HOST=ftp://keycloak.example.com/realms/dial`
- **THEN** application boot fails with an error naming `AUTH_KEYCLOAK_HOST`

#### Scenario: Azure B2C falls back to the tenant/user-flow formula

- **WHEN** `AUTH_AZURE_B2C_TENANT_ID=acme`, `AUTH_AZURE_B2C_USER_FLOW=B2C_1_signupsignin`, and `AUTH_AZURE_B2C_ISSUER` is not set
- **THEN** the derived issuer is `https://acme.b2clogin.com/acme.onmicrosoft.com/B2C_1_signupsignin/v2.0`

#### Scenario: Azure B2C explicit issuer overrides the formula

- **WHEN** `AUTH_AZURE_B2C_ISSUER=https://custom.example.com/b2c` is set alongside `AUTH_AZURE_B2C_TENANT_ID` and `AUTH_AZURE_B2C_USER_FLOW`
- **THEN** the derived issuer is exactly `https://custom.example.com/b2c`

#### Scenario: Okta reads its issuer directly

- **WHEN** `AUTH_OKTA_ISSUER=https://dev-123.okta.com/oauth2/default` is set
- **THEN** the derived issuer is exactly `https://dev-123.okta.com/oauth2/default`, with no additional URL construction

### Requirement: Per-provider default scope and label

When `AUTH_{PROVIDER_TYPE}_SCOPE` is not set, the system SHALL use a hardcoded default scope for that provider: Auth0/Google/Keycloak `openid email profile offline_access`; Azure AD `openid profile user.Read email offline_access`; Azure B2C `openid profile email offline_access`; GitLab `read_user`; PingID `offline_access`; Cognito/Okta `openid email profile`. When `AUTH_{PROVIDER_TYPE}_NAME` is not set, the system SHALL use a hardcoded human-readable default label for that provider (`Auth0`, `Azure AD`, `Azure B2C`, `GitLab`, `Google`, `Keycloak`, `PingID`, `Cognito`, `Okta`).

#### Scenario: Default scope applied when unset

- **WHEN** `AUTH_GITLAB_CLIENT_ID`, `AUTH_GITLAB_SECRET`, `AUTH_GITLAB_HOST` are set and `AUTH_GITLAB_SCOPE` is not set
- **THEN** the registered GitLab OIDC client requests scope `read_user`

#### Scenario: Explicit scope overrides the default

- **WHEN** `AUTH_GITLAB_SCOPE=read_user api` is set
- **THEN** the registered GitLab OIDC client requests scope `read_user api`, not the default

#### Scenario: Default label applied when unset

- **WHEN** `AUTH_AZURE_AD_NAME` is not set and Azure AD is otherwise fully configured
- **THEN** `listProviders()` returns the label `Azure AD` for the `azure-ad` entry

### Requirement: Fallback chain for admin roles and roles claim path

For each provider except Google, `adminRoles` SHALL resolve from `AUTH_{PROVIDER_TYPE}_ADMIN_ROLE_NAMES` (comma-separated) if set, else the app-wide `ADMIN_ROLE_NAMES` (comma-separated, default `admin`) if set, else `undefined`. `rolesClaim` SHALL resolve from `AUTH_{PROVIDER_TYPE}_DIAL_ROLES_FIELD` if set, else the app-wide `DIAL_ROLES_FIELD` (default `dial_roles`). Google has no `AUTH_GOOGLE_ADMIN_ROLE_NAMES` / `AUTH_GOOGLE_DIAL_ROLES_FIELD` variables: its `adminRoles` and `rolesClaim` always come from the app-wide `ADMIN_ROLE_NAMES` and `DIAL_ROLES_FIELD`.

#### Scenario: Provider-specific admin roles override the app-wide default

- **WHEN** `ADMIN_ROLE_NAMES=admin` and `AUTH_OKTA_ADMIN_ROLE_NAMES=super-admin,admin` are both set
- **THEN** the Okta provider's `adminRoles` is `['super-admin', 'admin']`

#### Scenario: App-wide default applies when no provider override is set

- **WHEN** `AUTH_GOOGLE_CLIENT_ID`/`SECRET` are set, `ADMIN_ROLE_NAMES` is not set, and Google has no admin-role override variable
- **THEN** the Google provider's `adminRoles` is `['admin']` (the app-wide default)

#### Scenario: App-wide roles claim default applies

- **WHEN** `DIAL_ROLES_FIELD` is not set and `AUTH_KEYCLOAK_DIAL_ROLES_FIELD` is not set, with Keycloak otherwise configured
- **THEN** the Keycloak provider's `rolesClaim` is `dial_roles`

### Requirement: Single app-wide post-logout redirect URI

The system SHALL read an app-wide environment variable, `AUTH_POST_LOGOUT_REDIRECT_URI`, and SHALL use its value as the `postLogoutRedirectUri` for every assembled provider, replacing the previous per-entry JSON `postLogoutRedirectUri` field. When `AUTH_POST_LOGOUT_REDIRECT_URI` is not set, the system SHALL default its value to `AUTH_CALLBACK_BASE_URL`. The variable remains explicitly overridable to any other value, including when one or more providers are configured.

#### Scenario: Post-logout redirect applied to every provider

- **WHEN** `AUTH_POST_LOGOUT_REDIRECT_URI=https://chat.example.com` is set, and both Auth0 and Google are configured
- **THEN** both the Auth0 and Google `ProviderConfig` entries have `postLogoutRedirectUri` equal to `https://chat.example.com`

#### Scenario: Missing redirect URI defaults to AUTH_CALLBACK_BASE_URL

- **WHEN** `AUTH_CALLBACK_BASE_URL=https://chat.example.com` is set, `AUTH_POST_LOGOUT_REDIRECT_URI` is not set, and at least one provider (e.g. Auth0) is fully configured
- **THEN** application boot succeeds and the Auth0 `ProviderConfig`'s `postLogoutRedirectUri` is `https://chat.example.com`

#### Scenario: Explicit redirect URI overrides the default

- **WHEN** `AUTH_CALLBACK_BASE_URL=https://chat.example.com` and `AUTH_POST_LOGOUT_REDIRECT_URI=https://accounts.chat.example.com/signed-out` are both set, and Auth0 is configured
- **THEN** the Auth0 `ProviderConfig`'s `postLogoutRedirectUri` is `https://accounts.chat.example.com/signed-out`, not `AUTH_CALLBACK_BASE_URL`

### Requirement: Provider listing response shape is unchanged

`ProviderRegistryService.listProviders()` SHALL continue to return an array of `{ id: string; label: string }`, unchanged in shape from before this change, so the `/api/v1/auth/providers` endpoint and its consumers (`spa-auth-session` capability) require no changes.

#### Scenario: Response shape stable across the migration

- **WHEN** Auth0 and Keycloak are configured via the new discrete environment variables
- **THEN** `GET /api/v1/auth/providers` returns `[{ "id": "auth0", "label": "Auth0" }, { "id": "keycloak", "label": "Keycloak" }]` in the same shape the endpoint returned when configuration came from the old `AUTH_PROVIDERS` JSON variable

### Requirement: Header-token authentication environment variables

The system SHALL read the following environment variables into `EnvironmentVariables`, controlling header bearer-token authentication independently of the per-provider OIDC configuration:

- `AUTH_HEADER_TOKEN_ENABLED` (boolean, default `false`): master feature flag.
- `AUTH_HEADER_TOKEN_ALLOWED_ISSUERS` (comma-separated string list, no default): allowlist of `iss` values accepted for header tokens, in addition to those values needing to match a registered provider's issuer.
- `AUTH_HEADER_TOKEN_CLOCK_TOLERANCE_SECONDS` (number, default `30`): clock-skew tolerance applied when verifying `exp`/`nbf`.
- `AUTH_HEADER_TOKEN_JWKS_CACHE_TTL_SECONDS` (number, default `600`): how long a provider's remote JWK set is reused before being recreated.
- `AUTH_HEADER_TOKEN_BUCKET_CACHE_TTL_SECONDS` (number, default `60`): TTL for cached DIAL Core bucket lookups keyed by hashed header token.

#### Scenario: Header-token auth is disabled by default

- **WHEN** the application boots with none of the `AUTH_HEADER_TOKEN_*` variables set
- **THEN** `AUTH_HEADER_TOKEN_ENABLED` resolves to `false` and every other `AUTH_HEADER_TOKEN_*` variable resolves to its documented default

#### Scenario: Explicit enablement with an issuer allowlist

- **WHEN** `AUTH_HEADER_TOKEN_ENABLED=true` and `AUTH_HEADER_TOKEN_ALLOWED_ISSUERS=https://accounts.google.com,https://example-tenant.b2clogin.com/...` are set
- **THEN** the application boots successfully and header tokens are accepted only from those two issuers (subject also to matching a registered provider)

### Requirement: Enabling header-token auth without an issuer allowlist fails boot

When `AUTH_HEADER_TOKEN_ENABLED` is `true`, the system SHALL require `AUTH_HEADER_TOKEN_ALLOWED_ISSUERS` to be set and non-empty, and SHALL fail application boot with a descriptive error naming `AUTH_HEADER_TOKEN_ALLOWED_ISSUERS` when it is not.

#### Scenario: Missing allowlist with the feature enabled fails boot

- **WHEN** `AUTH_HEADER_TOKEN_ENABLED=true` is set and `AUTH_HEADER_TOKEN_ALLOWED_ISSUERS` is unset
- **THEN** application boot fails with an error message naming `AUTH_HEADER_TOKEN_ALLOWED_ISSUERS`

#### Scenario: Disabled flag does not require an allowlist

- **WHEN** `AUTH_HEADER_TOKEN_ENABLED` is `false` (or unset) and `AUTH_HEADER_TOKEN_ALLOWED_ISSUERS` is unset
- **THEN** application boot succeeds

### Requirement: CORS origin defaults to the auth callback base URL

The system SHALL read an app-wide environment variable, `CORS_ORIGIN`, used as the allowed CORS origin for `app.enableCors(...)` and as an allowed origin in the auth domain's origin checks (the login `callbackUrl` validation in `AuthLoginService`, `apps/chat-api/src/auth/login/auth-login.service.ts` and the logout Origin/Referer check in `AuthLogoutService`, `apps/chat-api/src/auth/logout/auth-logout.service.ts`) and `CsrfGuard`'s Origin/Referer validation. When `CORS_ORIGIN` is not set, the system SHALL default its value to `AUTH_CALLBACK_BASE_URL`. The variable remains explicitly overridable to any other value. When `AUTH_SIGN_IN_DISABLED` is `true` and `CORS_ORIGIN` has the same origin as `AUTH_CALLBACK_BASE_URL` (its default, or the no-sign-in `http://localhost:{PORT}` placeholder), `app.enableCors(...)` SHALL be given `origin: false` and `credentials: false` (`resolveCorsOrigin` and `CORS_DISABLED_OPTIONS` in `apps/chat-api/src/config/cors.ts`), so no response carries `Access-Control-Allow-Origin` or `Access-Control-Allow-Credentials`; the login, logout and `CsrfGuard` origin checks still read the validated `CORS_ORIGIN` value.

#### Scenario: Unset CORS_ORIGIN defaults to AUTH_CALLBACK_BASE_URL

- **WHEN** `AUTH_CALLBACK_BASE_URL=https://chat.example.com` is set and `CORS_ORIGIN` is not set
- **THEN** the application allows CORS requests from `https://chat.example.com` and rejects requests from other origins

#### Scenario: Explicit CORS_ORIGIN overrides the default

- **WHEN** `AUTH_CALLBACK_BASE_URL=https://api.chat.example.com` and `CORS_ORIGIN=https://chat.example.com` are both set
- **THEN** the application allows CORS requests from `https://chat.example.com`, not from `https://api.chat.example.com`

#### Scenario: CORS setup reads the same validated value as the rest of the application

- **WHEN** the application boots with `CORS_ORIGIN` set to any valid value
- **THEN** `app.enableCors(...)`, the login and logout origin checks, and `CsrfGuard` all observe that same value, with no separate raw-`process.env` read producing a different effective origin

#### Scenario: No-sign-in mode sends no CORS headers by default

- **WHEN** `AUTH_SIGN_IN_DISABLED=true` and `CORS_ORIGIN` and `AUTH_CALLBACK_BASE_URL` are unset
- **THEN** a request with any `Origin` header gets a response without `Access-Control-Allow-Origin` and without `Access-Control-Allow-Credentials`

#### Scenario: No-sign-in mode keeps CORS for a separately served frontend

- **WHEN** `AUTH_SIGN_IN_DISABLED=true` and `CORS_ORIGIN=https://page.example.com` differs from the origin of `AUTH_CALLBACK_BASE_URL`
- **THEN** the application allows CORS requests from `https://page.example.com`

### Requirement: Additional public callback base URLs

The system SHALL read an optional app-wide environment variable, `AUTH_ADDITIONAL_CALLBACK_BASE_URLS`, as a comma-separated list of URLs (trimmed, trailing slashes stripped, each validated at boot as an `http`/`https` URL without a query or fragment) naming other public URLs on which browsers reach the same deployment, such as a Microsoft Entra application proxy external URL. When it is unset or empty, behaviour SHALL be unchanged. When it is set:

- `GET /api/v1/auth/login/:providerId` SHALL accept a `callbackUrl` on any of these origins, SHALL build the IdP `redirect_uri` on the listed URL whose origin matches the validated `callbackUrl` (on `AUTH_CALLBACK_BASE_URL` for any other origin), and SHALL record that `redirect_uri` in the transaction cookie.
- `GET /api/v1/auth/callback/:providerId` SHALL exchange the code with the recorded `redirect_uri` even when the current configuration no longer lists its URL, and SHALL use the `AUTH_CALLBACK_BASE_URL` redirect URI for a transaction cookie that recorded none.
- `POST /api/v1/auth/logout` SHALL accept these origins, and when the request comes from one of them SHALL move a post-logout redirect equal to, or under, `AUTH_CALLBACK_BASE_URL` onto that URL; a post-logout redirect elsewhere SHALL be sent as configured.
- `CsrfGuard` SHALL accept these origins next to `CORS_ORIGIN`.
- The offline-credentials sign-in SHALL accept a `redirectUri` on these origins.

The system SHALL NOT derive the public URL from the `Host` or `X-Forwarded-Host` request headers.

#### Scenario: Login through an application proxy URL

- **WHEN** `AUTH_CALLBACK_BASE_URL=https://chat.internal.example.com` and `AUTH_ADDITIONAL_CALLBACK_BASE_URLS=https://chat-proxy.example.net` are set, and the browser starts login with `callbackUrl=https://chat-proxy.example.net/conversation`
- **THEN** the IdP receives `redirect_uri=https://chat-proxy.example.net/api/v1/auth/callback/{providerId}`, and the callback exchanges the code with that same `redirect_uri`

#### Scenario: Unlisted origin is still rejected

- **WHEN** `AUTH_ADDITIONAL_CALLBACK_BASE_URLS` is not set and the browser starts login with `callbackUrl=https://chat-proxy.example.net/conversation`
- **THEN** the login answers `400 Invalid callbackUrl`

#### Scenario: Logout through an application proxy URL

- **WHEN** the same two URLs are configured, `AUTH_POST_LOGOUT_REDIRECT_URI` is not set, and the browser logs out with `Origin: https://chat-proxy.example.net`
- **THEN** the IdP end-session request carries `post_logout_redirect_uri=https://chat-proxy.example.net`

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
