## MODIFIED Requirements

### Requirement: CORS origin defaults to the auth callback base URL

The system SHALL read an app-wide environment variable, `CORS_ORIGIN`, used as the allowed CORS origin for `app.enableCors(...)` and as an allowed origin in the auth domain's origin checks (the login `callbackUrl` validation in `AuthLoginService`, `apps/chat-api/src/auth/login/auth-login.service.ts` and the logout Origin/Referer check in `AuthLogoutService`, `apps/chat-api/src/auth/logout/auth-logout.service.ts`) and `CsrfGuard`'s Origin/Referer validation. When `CORS_ORIGIN` is not set, the system SHALL default its value to `AUTH_CALLBACK_BASE_URL`. The variable remains explicitly overridable to any other value.

#### Scenario: Unset CORS_ORIGIN defaults to AUTH_CALLBACK_BASE_URL

- **WHEN** `AUTH_CALLBACK_BASE_URL=https://chat.example.com` is set and `CORS_ORIGIN` is not set
- **THEN** the application allows CORS requests from `https://chat.example.com` and rejects requests from other origins

#### Scenario: Explicit CORS_ORIGIN overrides the default

- **WHEN** `AUTH_CALLBACK_BASE_URL=https://api.chat.example.com` and `CORS_ORIGIN=https://chat.example.com` are both set
- **THEN** the application allows CORS requests from `https://chat.example.com`, not from `https://api.chat.example.com`

#### Scenario: CORS setup reads the same validated value as the rest of the application

- **WHEN** the application boots with `CORS_ORIGIN` set to any valid value
- **THEN** `app.enableCors(...)`, the login and logout origin checks, and `CsrfGuard` all observe that same value, with no separate raw-`process.env` read producing a different effective origin
