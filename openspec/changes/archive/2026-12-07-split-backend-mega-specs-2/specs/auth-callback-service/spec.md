## ADDED Requirements

### Requirement: Auth controller integration specs are organized per concern

The `AuthController` integration cases SHALL live in per-concern spec files in `apps/chat-api/src/auth/tests/`:

| File | Describe blocks |
| --- | --- |
| `auth.controller.login.spec.ts` | `GET /api/v1/auth/providers`, `GET /api/v1/auth/login/:providerId` |
| `auth.controller.callback.spec.ts` | `GET /api/v1/auth/callback/:providerId`, including `characterization: callback side effects` |
| `auth.controller.userinfo.spec.ts` | `job title and picture from Keycloak UserInfo` |
| `auth.controller.session.spec.ts` | `GET /api/v1/auth/me`, `Global SessionGuard (Slice 2)` |
| `auth.controller.logout.spec.ts` | `POST /api/v1/auth/logout`, including `characterization: logout side effects` |

Each file SHALL wrap its blocks in `describe('AuthController (integration)', …)`, so full test names are unchanged.

`auth-controller.fixtures.ts` SHALL hold the shared constants, the module-level mocks, the Nest application builder and the cookie helpers. Every function it exports SHALL declare its return type.

The `jose` mock and the overrides that tests reassign SHALL stay in each spec file.

Splitting SHALL NOT drop, rename or weaken a case. The five files together execute 118 tests.

#### Scenario: Case count and names survive the split

- **WHEN** the five `auth.controller.*.spec.ts` files run with the JSON reporter
- **THEN** they execute 118 tests, all passing, and the sorted list of full test names equals the one recorded from the former single `auth.controller.spec.ts`

#### Scenario: Each file passes alone

- **WHEN** any one of the five files runs on its own
- **THEN** all of its cases pass, without relying on mock values set by a describe in another file

## MODIFIED Requirements

### Requirement: Each service has a unit spec

`AuthCallbackService` and `AuthLogoutService` SHALL each have a unit spec under `apps/chat-api/src/auth/callback/tests/` and `apps/chat-api/src/auth/logout/tests/`, and the controller-level behaviour above SHALL be covered in the `auth.controller.*.spec.ts` files under `apps/chat-api/src/auth/tests/`.

#### Scenario: Both services are tested directly

- **WHEN** the chat-api suite runs
- **THEN** `apps/chat-api/src/auth/callback/tests/auth-callback.service.spec.ts` and `apps/chat-api/src/auth/logout/tests/auth-logout.service.spec.ts` exercise `AuthCallbackService` and `AuthLogoutService` without going through `AuthController`
