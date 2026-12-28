# feature-flags-service Specification

## Purpose

Backend feature keys, `FeatureFlagsService.isEnabled`, and the route guard built on them.

## Requirements

### Requirement: FeatureKey enum enumerates all feature keys

The system SHALL define a `FeatureKey` string enum in `apps/chat-api/src/app-config/feature-flags/feature-key.enum.ts` containing:

```typescript
enum FeatureKey {
  AsrEnabled = 'features.asrEnabled',
  LlmConversationNaming = 'features.llmConversationNaming',
  LiveChatInteraction = 'features.liveChatInteraction',
  ToolsetLoginAll = 'features.toolsetLoginAll',
  ScheduledTasksEnabled = 'features.scheduledTasksEnabled',
  ProjectsEnabled = 'features.projectsEnabled',
  Footer = 'features.footer',
  ResponsesApiEnabled = 'features.responsesApiEnabled',
  ResponsesBackgroundEnabled = 'features.responsesBackgroundEnabled',
  DefaultDeploymentPinned = 'features.defaultDeploymentPinned',
  VisualizerSendMessages = 'features.visualizerSendMessages',
  InlineHtmlWidgets = 'features.inlineHtmlWidgets',
  UsageLimitsControl = 'features.usageLimitsControl',
  OrgUnitsEnabled = 'features.orgUnitsEnabled',
  ScheduledTaskBudgetsEnabled = 'features.scheduledTaskBudgetsEnabled',
}
```

New feature keys MUST be added to this enum before being used in any service, guard, or decorator. String values MUST match the corresponding `ConfigDefinition.key` exactly.

`FeatureKey.ResponsesApiEnabled` and `FeatureKey.ResponsesBackgroundEnabled` MAY be consulted directly from a domain service via `FeatureFlagsService.isEnabled` (as `ConversationStreamingService` does), not only from a `@RequireFeature`-decorated controller route via `FeatureGuard` — both consumption paths resolve through the same `AppConfigService`-backed mechanism and share the same fail-closed failure behavior.

`FeatureKey.ScheduledTaskBudgetsEnabled` gates the scheduled-task budget behaviour of capability `scheduled-tasks-api` ("Scheduled-task budgets are behind a feature flag"): it is consulted through `FeatureFlagsService.isEnabled` (the `ScheduledTaskBudgetsGate` in `apps/chat-api/src/scheduled-tasks/`) for create/update and at the start of the two per-task budgets handlers, which answer `403` when it is off; those routes still also require `FeatureKey.ScheduledTasksEnabled` through the class-level `@RequireFeature` (a handler-level key would replace the class-level one, and `FeatureGuard` opens a route when any listed key is on). It is exposed to the client as `features.scheduledTaskBudgetsEnabled`.

`FeatureKey.ProjectsEnabled` gates the `/api/v1/projects` endpoints through the class-level `@RequireFeature` on `ProjectsController` (`apps/chat-api/src/projects/projects.controller.ts`), and is exposed to the client as `features.projectsEnabled`.

**Feature flag:** Not gated. **RTL impact:** None. **i18n impact:** None.

#### Scenario: FeatureKey values match registry keys

- **WHEN** all `FeatureKey` enum values are compared to `CONFIG_DEFINITIONS`
- **THEN** every `FeatureKey` value MUST have a matching entry in the registry with `type='feature'`

#### Scenario: ProjectsEnabled has a client-visible registry entry

- **WHEN** `CONFIG_DEFINITIONS` is searched for `features.projectsEnabled`
- **THEN** exactly one entry exists, with `type: 'feature'`, `visibility: 'client'`, `defaultValue: false`, `envVar: 'PROJECTS_ENABLED'` and `allowedRolesEnvVar: 'PROJECTS_ENABLED_ROLES'`

#### Scenario: ResponsesApiEnabled is usable from a domain service without a controller guard

- **WHEN** `ConversationStreamingService` calls `featureFlagsService.isEnabled(FeatureKey.ResponsesApiEnabled, context)` directly (not via `@RequireFeature`/`FeatureGuard` on a controller route)
- **THEN** the call resolves a boolean using the same registry entry and the same fail-closed behavior as any other `FeatureKey`, with no `ForbiddenException` thrown by this call path since no `FeatureGuard` is involved

#### Scenario: ResponsesBackgroundEnabled is usable from a domain service and fails closed

- **WHEN** `ConversationStreamingService` calls `featureFlagsService.isEnabled(FeatureKey.ResponsesBackgroundEnabled, context)` and resolution fails
- **THEN** the call resolves `false` without throwing, and no `FeatureGuard` is involved

#### Scenario: ScheduledTaskBudgetsEnabled has a client-visible registry entry

- **WHEN** `CONFIG_DEFINITIONS` is searched for `features.scheduledTaskBudgetsEnabled`
- **THEN** exactly one entry exists, with `type: 'feature'`, `visibility: 'client'`, `defaultValue: false` and `envVar: 'SCHEDULED_TASK_BUDGETS_ENABLED'`

### Requirement: FeatureFlagsService.isEnabled evaluates a feature key

`FeatureFlagsService` in `apps/chat-api/src/app-config/feature-flags/feature-flags.service.ts` SHALL expose:

```typescript
async isEnabled(key: FeatureKey, context: AppConfigEvalContext): Promise<boolean>
```

It SHALL first look the key up in `CONFIG_DEFINITIONS` and MUST reject calls for keys that are missing or not `type='feature'` by throwing `BadRequestException` (`Key "<key>" is not a valid feature flag key`). It SHALL then delegate to `AppConfigService.isEnabled(key, context)`. That method captures the managed view once, resolves the enabled bit through `CompositeConfigProvider.resolve`, and applies the deployment role gate. For a feature listed in `MANAGED_CONFIG_ACTIVE_KEYS`, it also applies the managed gates of `managed-config-activation`: usable state, policy present, capability, availability window, and role targeting. It returns `true` only when the result is `value === true` (no cast).

**Failure behavior:**
- If the resolved value is `undefined` or any non-`true` value (including non-boolean values), return `false` (fail closed) without logging; there is no `critical`-based branching at this layer.
- If `CompositeConfigProvider.resolve` throws, `AppConfigService.isEnabled` logs at `error` level and returns `false`.
- If `AppConfigService.isEnabled` throws anything other than `BadRequestException`, `FeatureFlagsService` logs at `warn` level and returns `false`; a `BadRequestException` is rethrown.
- `critical`-based `error`/`warn` logging exists only in `CompositeConfigProvider`, for provider exceptions.

**Feature flag:** Not gated. **RTL impact:** None. **i18n impact:** None.

#### Scenario: Returns true when feature is enabled

- **WHEN** `ASR_MODEL=whisper-1` is set and `featureFlagsService.isEnabled(FeatureKey.AsrEnabled, ctx)` is called
- **THEN** it returns `true`

#### Scenario: Returns false when feature is disabled

- **WHEN** `ASR_MODEL` is not set and `featureFlagsService.isEnabled(FeatureKey.AsrEnabled, ctx)` is called
- **THEN** it returns `false`

#### Scenario: Non-boolean value returns false

- **WHEN** the resolved value for a feature key is a non-boolean such as the string `'true'`
- **THEN** `featureFlagsService.isEnabled` returns `false` because only `value === true` enables the feature

#### Scenario: Returns false on resolution failure

- **WHEN** `CompositeConfigProvider.resolve` throws
- **THEN** `featureFlagsService.isEnabled` returns `false` without rethrowing

#### Scenario: Rejects config-type keys

- **WHEN** `featureFlagsService.isEnabled('asr.modelId' as FeatureKey, ctx)` is called (key is type='config', not 'feature')
- **THEN** it throws `BadRequestException`

---

#### Scenario: Unusable managed state fails closed

- **WHEN** an active managed feature's instance is `stale` and its environment variable is `true`
- **THEN** `featureFlagsService.isEnabled` returns `false`

#### Scenario: Window evaluated at call time

- **WHEN** an active managed feature has `endsAt` at `T`, and `isEnabled` is called at `T - 1 ms` and at `T`
- **THEN** the results are `true` and `false`

### Requirement: FeatureGuard protects routes behind a feature flag

The system SHALL provide `FeatureGuard` in `apps/chat-api/src/app-config/feature-flags/feature.guard.ts` implementing `CanActivate`. When `featureFlagsService.isEnabled(key, context)` returns `false`, the guard MUST throw `ForbiddenException`. When `true`, the guard passes. For an array of feature keys, the guard SHALL preserve its existing OR behavior: allow when any requested key is enabled, otherwise throw `ForbiddenException`.

The guard SHALL build its `AppConfigEvalContext` with `appId: 'ai-dial-chat'`, `userId` set to the request user's `sub`, and `roles` set to `UserRolesService.getRoles(request.user)` (see `config-registry-and-env-provider`). The roles therefore follow the session provider's `rolesClaim`, exactly as client-config does. The guard SHALL NOT keep its own claim-reading helper. Nest instantiates a `@UseGuards(FeatureGuard)` guard in each consumer module's injector, so `AppConfigModule` SHALL re-export `AuthModule` (which exports `UserRolesService`) alongside `FeatureGuard`; every module importing `AppConfigModule` can then resolve the guard's dependencies.

`@RequireFeature(key: FeatureKey | FeatureKey[])` decorator SHALL set metadata consumed by `FeatureGuard` via `Reflector.getAllAndOverride(FEATURE_KEY_METADATA, [handler, class])`, so the decorator works on a handler or on the controller class, and a handler-level `@RequireFeature` overrides the class-level one. `ScheduledTasksController` relies on the class-level form for `FeatureKey.ScheduledTasksEnabled`.

#### Scenario: A class-level RequireFeature gates every handler

- **WHEN** a controller class carries `@UseGuards(FeatureGuard)` and `@RequireFeature(FeatureKey.ScheduledTasksEnabled)`, a handler has no decorator of its own, and the feature is disabled
- **THEN** `FeatureGuard` throws `ForbiddenException` for that handler

Feature guards MUST NOT replace authorization checks. Routes protected by `@RequireFeature` MUST also carry appropriate auth guards. Role checks and feature checks remain separate concerns.

**Authorization:** Guards using `@RequireFeature` apply feature gating only; session/role guards are orthogonal.

**RTL impact:** None. **i18n impact:** None.

#### Scenario: Guard allows request when feature is enabled

- **WHEN** `FeatureKey.AsrEnabled` is enabled and a request hits a route decorated with `@RequireFeature(FeatureKey.AsrEnabled)`
- **THEN** the guard returns `true` and the request proceeds

#### Scenario: Guard blocks request when feature is disabled

- **WHEN** `FeatureKey.AsrEnabled` is disabled and a request hits a route decorated with `@RequireFeature(FeatureKey.AsrEnabled)`
- **THEN** the guard throws `ForbiddenException` with status 403

#### Scenario: Missing RequireFeature metadata passes through

- **WHEN** a route has no `@RequireFeature` decorator
- **THEN** `FeatureGuard` returns `true` (no-op when no feature key is set)

#### Scenario: Role-restricted feature honors a non-default rolesClaim

- **WHEN** `SCHEDULED_TASKS_ENABLED=true` and `SCHEDULED_TASKS_ENABLED_ROLES=R` are set, the session provider's `rolesClaim` is `dial_roles`, and the session holds `claims.dial_roles = ["R"]`
- **THEN** a request to a `ScheduledTasksController` route passes `FeatureGuard`

#### Scenario: Same user without the role is still blocked

- **WHEN** the same configuration applies and the session holds `claims.dial_roles = ["other"]`
- **THEN** `FeatureGuard` throws `ForbiddenException`

#### Scenario: Array feature gates retain their existing OR semantics

- **WHEN** a handler requires an array of two feature keys and only the second is enabled for the provider-resolved roles
- **THEN** the guard allows the request

### Requirement: AppConfigService.resolveValue does not expose server-only values to callers that ask for client config

`AppConfigService.getClientConfig(context)` SHALL filter resolved values to only include definitions with `visibility='client'`. Server-only keys (e.g. hypothetical future server-side flags) MUST be excluded from the response even if they are in the registry.

**RTL impact:** None. **i18n impact:** None.

#### Scenario: Server-only key is excluded from getClientConfig

- **WHEN** a `ConfigDefinition` with `visibility='server'` exists in the registry
- **THEN** `AppConfigService.getClientConfig(context)` MUST NOT include that key in the returned DTO

#### Scenario: Client-only key is included in getClientConfig

- **WHEN** a `ConfigDefinition` with `visibility='client'` exists in the registry
- **THEN** `AppConfigService.getClientConfig(context)` MUST include that key under the appropriate `features` or `config` map
