## MODIFIED Requirements

### Requirement: Session roles are read through the provider's rolesClaim

The auth domain (`apps/chat-api/src/auth/`) SHALL provide `UserRolesService`, registered in and exported from `AuthModule`. It SHALL be the only place in `apps/chat-api` that turns a `SessionUser` into a list of role names. `UserRolesService.getRoles(user: SessionUser | undefined): string[]` SHALL:

1. Return `[]` for an `undefined` user, or for a user whose `providerId` the `ProviderRegistryService` does not know.
2. Use the provider's `rolesClaim`, or `roles` when the provider has none.
3. Read `user.claims[rolesClaim]` as a flat key first. This is how the OIDC callback (`AuthCallbackService` in `apps/chat-api/src/auth/callback/auth-callback.service.ts`) stores the value. When that key is absent, it SHALL resolve `rolesClaim` as a dot-separated path into `user.claims`. This is how a header-token session (`apps/chat-api/src/auth/strategies/header-token.strategy.ts`) keeps the full verified payload.
4. Convert the value into a list. An array is converted with `map(String)`, preserving the existing `AdminRoleService` coercion, and a string becomes a one-element list. Anything else yields `[]`.

The dot-path resolver SHALL live in the shared `apps/chat-api/src/auth/utils/claims.util.ts` helper (`resolveClaimPath`). `AuthCallbackService` and `UserRolesService` SHALL both import it, so the two cannot interpret a path differently. `AdminRoleService.isAdmin` SHALL get its roles from `UserRolesService.getRoles`. Its admin rule itself SHALL stay unchanged: the provider's `adminRoles` must intersect the user's roles.

**RTL impact:** None. **i18n impact:** None.

#### Scenario: Default dial_roles claim is honored

- **WHEN** the provider's `rolesClaim` is `dial_roles` and a cookie session holds `claims.dial_roles = ["R"]`
- **THEN** `getRoles` returns `["R"]`

#### Scenario: Header-token session with a dotted claim

- **WHEN** the provider's `rolesClaim` is `realm_access.roles` and a header-token session holds `claims.realm_access.roles = ["R"]`
- **THEN** `getRoles` returns `["R"]`

#### Scenario: Flat key wins over the nested path

- **WHEN** `rolesClaim` is `realm_access.roles` and `claims` holds both the flat key `"realm_access.roles": ["A"]` and a nested `realm_access.roles = ["B"]`
- **THEN** `getRoles` returns `["A"]`

#### Scenario: Unknown provider or no session yields no roles

- **WHEN** `getRoles` receives `undefined`, or a user whose `providerId` is not registered
- **THEN** it returns `[]`

#### Scenario: Admin detection shares the lookup

- **WHEN** a provider's `adminRoles` is `["admin"]`, its `rolesClaim` is `realm_access.roles`, and a header-token user holds `realm_access.roles = ["admin"]`
- **THEN** `AdminRoleService.isAdmin` returns `true`

#### Scenario: Existing admin role-array coercion is retained

- **WHEN** the configured claim contains `["R", 7]`
- **THEN** the shared reader returns `["R", "7"]`, as the existing admin helper does

