# config-registry-and-env-provider Specification

## Purpose

The backend configuration registry and the provider chain — env, static defaults, composite — that resolves every declared key.
## Requirements
### Requirement: ConfigDefinition registry declares all known keys

The system SHALL maintain a `CONFIG_DEFINITIONS` registry in `apps/chat-api/src/app-config/config-registry/config-registry.constants.ts` that is the single authoritative list of all known configuration keys. Each entry SHALL conform to the `ConfigDefinition` interface:

```typescript
interface ConfigDefinition {
  key: string;          // dot-notation name, e.g. 'asr.modelId'
  type: 'feature' | 'config';
  valueType: 'boolean' | 'string' | 'number' | 'json';
  visibility: 'client' | 'server';
  defaultValue: unknown;
  critical: boolean;
  description: string;
  owner: string;
  envVar?: keyof EnvironmentVariables;
  allowedRolesEnvVar?: StringListEnvironmentVariable; // a variable whose validated value is string[]
  expiresAt?: string;
  management?: KeyManagement; // absent: eligible but unmanaged, not in the exported managed contract
}
```

`KeyManagement` is defined by the `managed-config-contract` capability: a discriminated union of a managed config key (with its value schema), a managed feature, and a local-only key (with its reason). Every entry is therefore exactly one of managed, local-only, or eligible but unmanaged (`management` absent), and the type rules out any other combination. A managed classification has no effect on how any value is resolved in this capability, except that a blank managed text is not an operator value (see "EnvConfigProvider resolves values from ConfigService"); it only selects the key for the exported managed contract.

Every key with `visibility='client'` MUST have a `defaultValue` that is safe to expose publicly. Keys with `visibility='server'` MUST NOT appear in the client-config response.

The registry SHALL include a `dialCore.externalUrl` entry: `type='config'`, `valueType='string'`, `visibility='client'`, `defaultValue=null`, `critical=false`, `envVar='DIAL_CORE_EXTERNAL_URL'`. This is a distinct environment variable from `DIAL_CORE_URL` (the existing internal-only DIAL Core base URL used for server-to-server calls); `DIAL_CORE_URL` SHALL NOT be added to the registry and SHALL NOT become client-visible through this or any other entry.

The registry SHALL include a `features.responsesApiEnabled` entry: `type='feature'`, `valueType='boolean'`, `visibility='server'`, `defaultValue=false`, `critical=false`, `envVar='RESPONSES_API_ENABLED'`, and no `allowedRolesEnvVar` (role-based rollout via `RESPONSES_API_ENABLED_ROLES` is explicitly out of scope for this entry). This flag SHALL NOT be included in `AppConfigService.getClientConfig`'s response under any circumstance, by virtue of its `visibility='server'` classification — the same mechanism that already excludes `features.llmConversationNaming`.

The registry SHALL include a `features.responsesBackgroundEnabled` entry: `type='feature'`, `valueType='boolean'`, `visibility='server'`, `defaultValue=false`, `critical=false`, `envVar='RESPONSES_BACKGROUND_ENABLED'`, and no `allowedRolesEnvVar`. It SHALL NOT be included in `AppConfigService.getClientConfig`'s response under any circumstance. Its description SHALL state that it only affects how new generations start and that in-flight background jobs remain recoverable when it is disabled.

**Feature flag:** Not gated. The registry entries themselves have no user-visible flag; they declare the `features.responsesApiEnabled` and `features.responsesBackgroundEnabled` keys consumed elsewhere.

**RTL impact:** None.

**i18n impact:** None.

#### Scenario: Registry contains ASR model key

- **WHEN** the registry is imported
- **THEN** it MUST contain an entry with `key='asr.modelId'`, `type='config'`, `valueType='string'`, `visibility='client'`, `envVar='ASR_MODEL'`, and `defaultValue=null`

#### Scenario: Registry contains transcribe size limit key

- **WHEN** the registry is imported
- **THEN** it MUST contain an entry with `key='asr.transcribeSizeLimitBytes'`, `type='config'`, `valueType='number'`, `visibility='client'`, `envVar='TRANSCRIBE_SIZE_LIMIT_BYTES'`, and `defaultValue=5242880`

#### Scenario: Registry contains asrEnabled feature key

- **WHEN** the registry is imported
- **THEN** it MUST contain an entry with `key='features.asrEnabled'`, `type='feature'`, `valueType='boolean'`, `visibility='client'`, `critical=false`, and no direct `envVar` (derived from `ASR_MODEL` presence)

#### Scenario: Registry contains dialCore.externalUrl key

- **WHEN** the registry is imported
- **THEN** it MUST contain an entry with `key='dialCore.externalUrl'`, `type='config'`, `valueType='string'`, `visibility='client'`, `envVar='DIAL_CORE_EXTERNAL_URL'`, and `defaultValue=null`

#### Scenario: DIAL_CORE_URL is never registered as a client-visible key

- **WHEN** the registry is imported
- **THEN** no entry has `envVar='DIAL_CORE_URL'`

#### Scenario: Registry contains the responsesApiEnabled feature key with server-only visibility

- **WHEN** the registry is imported
- **THEN** it MUST contain an entry with `key='features.responsesApiEnabled'`, `type='feature'`, `valueType='boolean'`, `visibility='server'`, `critical=false`, `envVar='RESPONSES_API_ENABLED'`, `defaultValue=false`, and no `allowedRolesEnvVar`

#### Scenario: responsesApiEnabled is excluded from the client-config response

- **WHEN** `AppConfigService.getClientConfig(context)` is called, in any state of `RESPONSES_API_ENABLED`
- **THEN** the returned DTO's `features` map does not contain a `responsesApiEnabled` (or `features.responsesApiEnabled`) key

#### Scenario: Registry contains the responsesBackgroundEnabled feature key with server-only visibility

- **WHEN** the registry is imported
- **THEN** it MUST contain an entry with `key='features.responsesBackgroundEnabled'`, `type='feature'`, `valueType='boolean'`, `visibility='server'`, `critical=false`, `envVar='RESPONSES_BACKGROUND_ENABLED'`, `defaultValue=false`, and no `allowedRolesEnvVar`

#### Scenario: responsesBackgroundEnabled is excluded from the client-config response

- **WHEN** `AppConfigService.getClientConfig(context)` is called, in any state of `RESPONSES_BACKGROUND_ENABLED`
- **THEN** the returned DTO's `features` map does not contain a `responsesBackgroundEnabled` (or `features.responsesBackgroundEnabled`) key

#### Scenario: Every registry entry is classified

- **WHEN** the registry is imported
- **THEN** every entry is exactly one of managed, local-only, or eligible but unmanaged, and every managed config key is managed as a config key and every managed feature as a feature

#### Scenario: Marking a key managed does not change its resolved value

- **WHEN** a key is classified as managed and `getClientConfig` or `isEnabled` is evaluated with the same environment and roles as before
- **THEN** the returned value equals the value returned while the key was unmanaged

### Requirement: AppConfigEvalContext carries resolution context

The system SHALL define `AppConfigEvalContext` in `apps/chat-api/src/app-config/app-config.types.ts`:

```typescript
interface AppConfigEvalContext {
  appId: string;
  userId?: string;
  roles?: string[];
  /** Set only by AppConfigService: the managed snapshot captured for this evaluation. */
  managed?: ManagedResolutionView;
}
```

`AppConfigController` (`apps/chat-api/src/app-config/app-config.controller.ts`) builds the context from the validated `appId` query parameter and the optional session (`OptionalSessionGuard`). `userId` is the session user's `sub`. `roles` is `UserRolesService.getRoles(sessionUser)` (see "Session roles are read through the provider's rolesClaim"), which honors the provider's `rolesClaim`. It is not taken from a hardcoded `claims['roles']`. With no session, `userId` and `roles` are left unset. The context carries no environment field: no provider reads one, and the controller does not read `process.env`. Context fields MUST NOT be serialized into the client response. `managed` SHALL be set only by `AppConfigService`, once per evaluation, and any value supplied by a caller SHALL be replaced. It holds the mapped instance, the captured state, the captured snapshot when it is usable, and the evaluation instant. Providers receive the full context and MAY ignore user-specific fields. `AppConfigService` reads `roles` for the deployment role gate of definitions that declare `allowedRolesEnvVar` (see "Deployment role gates apply after value selection"), and to compute `catalogCreationPermissions` (see `catalog-creation-role-restrictions`).

**RTL impact:** None. **i18n impact:** None.

#### Scenario: Context is built from appId

- **WHEN** the controller receives `?appId=ai-dial-chat`
- **THEN** an `AppConfigEvalContext` with `appId='ai-dial-chat'` is constructed and passed to `AppConfigService`. When a session is present, the context also carries the session user's `userId` and the roles returned by `UserRolesService.getRoles`

#### Scenario: Roles follow the provider's rolesClaim

- **WHEN** the session's provider has `rolesClaim='dial_roles'`, the session holds `claims.dial_roles = ["R"]`, and `ASR_ENABLED_ROLES=R` is set with an ASR model configured
- **THEN** the context's `roles` is `["R"]` and `features.asrEnabled` is `true` for that user

#### Scenario: Context does not appear in response

- **WHEN** the client-config response is serialized
- **THEN** it MUST NOT contain `userId` or `roles` fields

#### Scenario: Caller cannot inject a managed view

- **WHEN** a caller passes a context with its own `managed` member to `AppConfigService.isEnabled`
- **THEN** the service replaces it with its own capture before resolution

### Requirement: ConfigProvider interface is implemented by all providers

The system SHALL define a `ConfigProvider` interface:

```typescript
interface ConfigProvider {
  resolve(key: string, context: AppConfigEvalContext): Promise<unknown | undefined>;
}
```

All providers MUST implement this interface. Providers MUST return `undefined` when they do not have a value for the key (not `null`, not throw).

**RTL impact:** None. **i18n impact:** None.

#### Scenario: Provider returns undefined for unknown key

- **WHEN** `EnvConfigProvider.resolve('unknown.key', context)` is called
- **THEN** it returns `undefined` without throwing

#### Scenario: Provider returns undefined when env var absent

- **WHEN** `EnvConfigProvider.resolve('asr.modelId', context)` is called and `ASR_MODEL` is not set
- **THEN** it returns `undefined`

---

### Requirement: EnvConfigProvider resolves values from ConfigService

`EnvConfigProvider` SHALL read values from `ConfigService<EnvironmentVariables>` (never from `process.env` directly) using the `envVar` field from the matching `ConfigDefinition`.

`EnvConfigProvider` SHALL return a value from a key's `envVar` only when that variable is explicitly present in the deployment environment. A value that exists only because the environment class declares a typed default (for example `SCHEDULED_TASKS_ENABLED = false`, `USAGE_LIMITS_WARNING_THRESHOLD_PERCENT = 75`, `UI_EVENT_ENABLED_BY_DEFAULT = true`) SHALL NOT be treated as explicit; the provider SHALL return `undefined` so that the next provider applies. Explicit presence SHALL be determined from the raw environment input (process variables and loaded `.env` files) before class defaults are applied; a variable set to the empty string is present. For a managed key, an explicit string value that is empty or whitespace-only SHALL resolve to `undefined`: the client mapping hides blank and null alike, so the effective value is unchanged, and a blank variable cannot shadow a lower-priority source. From schema 1.1.0 this rule applies to `announcement.title` and `announcement.description`; the celebration variables already reject or drop a blank value during environment validation. A blank text of an unmanaged key resolves to `''`, and its client-config field is `null` either way. Derived feature keys (`features.asrEnabled`, `features.llmConversationNaming`, `features.footer`) keep their documented derivations.

For `type='feature'` keys derived from a config key (e.g. `features.asrEnabled` derived from `asr.modelId`), the provider SHALL apply the derivation logic declared in the registry.

Type coercion MUST NOT be performed — `ConfigService` already returns typed values via the validated `EnvironmentVariables` schema.

**Cache:** None at the provider level — `ConfigService` values are boot-time constants. Caching is applied by `AppConfigService` at the service level.

**RTL impact:** None. **i18n impact:** None.

#### Scenario: Env var present returns typed value

- **WHEN** `ASR_MODEL=whisper-1` is set in the environment and `EnvConfigProvider.resolve('asr.modelId', ctx)` is called
- **THEN** it returns `'whisper-1'`

#### Scenario: Features.asrEnabled is true when ASR_MODEL is set

- **WHEN** `ASR_MODEL=whisper-1` is set and `EnvConfigProvider.resolve('features.asrEnabled', ctx)` is called
- **THEN** it returns `true`

#### Scenario: Features.asrEnabled is undefined when ASR_MODEL is absent

- **WHEN** `ASR_MODEL` is not set and `EnvConfigProvider.resolve('features.asrEnabled', ctx)` is called
- **THEN** it returns `undefined` (falls through to StaticDefaultsProvider which returns `false`)

---

#### Scenario: A typed default is not an explicit value

- **WHEN** `SCHEDULED_TASKS_ENABLED` is absent from the environment and `EnvConfigProvider.resolve('features.scheduledTasksEnabled', ctx)` is called
- **THEN** it returns `undefined`, and `AppConfigService.isEnabled` still returns `false` through the registry default

#### Scenario: An explicit value equal to the default is explicit

- **WHEN** `USAGE_LIMITS_WARNING_THRESHOLD_PERCENT=75` is set explicitly
- **THEN** `EnvConfigProvider.resolve('usageLimits.warningThresholdPercent', ctx)` returns `75`

#### Scenario: Variables from a .env file count as explicit

- **WHEN** `PROJECTS_ENABLED=true` is supplied only through a loaded `.env` file
- **THEN** it is treated as explicitly present exactly as a process variable would be

#### Scenario: A blank managed text is not an operator value

- **WHEN** `ANNOUNCEMENT_TITLE`, `ANNOUNCEMENT_DESCRIPTION` or `WELCOME_SCREEN_DESCRIPTION` is set to the empty string or to spaces
- **THEN** `EnvConfigProvider.resolve` returns `undefined` for that key, so a published value can apply, and with nothing published the client-config `announcementTitle`, `announcementDescription` or `welcomeScreenDescription` is `null` as before

#### Scenario: A blank unmanaged text is unchanged

- **WHEN** `MCP_APP_USER_AGENT`, unmanaged in 1.2.0, is set to spaces
- **THEN** `EnvConfigProvider.resolve('mcpApps.userAgent', ctx)` returns the spaces

#### Scenario: A typed delivery default does not shadow a published policy

- **WHEN** none of the `UI_EVENT_DELIVERY_*` or `UI_EVENT_EXTERNAL_*` variables is set
- **THEN** `EnvConfigProvider.resolve` returns `undefined` for each of the four `ui.celebrationDelivery.*` keys, although their class defaults are `bundled`, `"0"` and empty lists

#### Scenario: Effective values are unchanged for unset variables

- **WHEN** every registry key whose environment variable declares a typed default is resolved with that variable absent
- **THEN** the client-config response and every `FeatureFlagsService.isEnabled` result equal the values produced before explicit presence was introduced

#### Scenario: A typed usage default does not shadow a published value

- **WHEN** neither `USAGE_LIMITS_WARNING_THRESHOLD_PERCENT`, `SPENDING_LIMITS_MODE` nor `USAGE_LIMITS_CONTROL_ENABLED` is set
- **THEN** `EnvConfigProvider.resolve` returns `undefined` for `usageLimits.warningThresholdPercent`, `usageLimits.spendingLimitsMode` and `features.usageLimitsControl`, although their class defaults are `75`, `off` and `false`

### Requirement: StaticDefaultsProvider returns the registry defaultValue

`StaticDefaultsProvider` SHALL look up the `ConfigDefinition` for the given key and return its `defaultValue`. If the key is not in the registry, it MUST return `undefined`.

**RTL impact:** None. **i18n impact:** None.

#### Scenario: Returns defaultValue for known key

- **WHEN** `StaticDefaultsProvider.resolve('asr.transcribeSizeLimitBytes', ctx)` is called
- **THEN** it returns `5242880`

#### Scenario: Returns undefined for unknown key

- **WHEN** `StaticDefaultsProvider.resolve('not.a.key', ctx)` is called
- **THEN** it returns `undefined`

---

### Requirement: CompositeConfigProvider iterates providers in priority order

`CompositeConfigProvider` SHALL accept an injected array of `ConfigProvider` instances and iterate them in index order (0 = highest priority) calling `resolve(key, context)`. It SHALL return the first non-`undefined` value. If all providers return `undefined`, it SHALL return `undefined`.

On provider error: log warning, skip to next provider. For keys with `critical=true`, log at `error` level instead.

**Observability:** Log at `debug` level for each resolution: key name, provider class name that resolved it, and resolution outcome (resolved / fallthrough / error). MUST NOT log the resolved value itself.

**RTL impact:** None. **i18n impact:** None.

#### Scenario: First provider wins

- **WHEN** `EnvConfigProvider` returns a value for a key
- **THEN** `StaticDefaultsProvider.resolve` is NOT called for that key

#### Scenario: Falls through when first provider returns undefined

- **WHEN** `EnvConfigProvider` returns `undefined` for `'asr.transcribeSizeLimitBytes'`
- **THEN** `CompositeConfigProvider` calls `StaticDefaultsProvider.resolve` and returns `5242880`

#### Scenario: Provider error is caught and next provider is tried

- **WHEN** `EnvConfigProvider.resolve` throws an unexpected error
- **THEN** `CompositeConfigProvider` logs a warning, does NOT rethrow, and calls `StaticDefaultsProvider.resolve`

#### Scenario: Critical key provider error logs at error level

- **WHEN** a provider throws for a key with `critical=true`
- **THEN** `CompositeConfigProvider` logs at `error` level (not `warn`) and continues to the next provider

---

### Requirement: Type mismatch falls through to next provider

When `EnvConfigProvider`'s generic environment-variable path receives a value from `ConfigService` that does not match `definition.valueType` (e.g. `NaN` for a `valueType='number'` key), it MUST log a warning including the key name and return `undefined` so the next provider can supply a safe default. `valueType='json'` values are not type-checked on this path. Numeric env vars such as `TRANSCRIBE_SIZE_LIMIT_BYTES` are additionally validated with `@IsInt()`/`@Min(1)` in `EnvironmentVariables`, so a non-numeric value set in the real environment fails startup validation before any resolution happens; this provider-level check is the defensive fallback for values that bypass that schema.

**RTL impact:** None. **i18n impact:** None.

#### Scenario: Non-numeric TRANSCRIBE_SIZE_LIMIT_BYTES falls through

- **WHEN** `ConfigService` yields `NaN` for `TRANSCRIBE_SIZE_LIMIT_BYTES` and `EnvConfigProvider.resolve('asr.transcribeSizeLimitBytes', ctx)` is called
- **THEN** the provider logs a warning and returns `undefined`
- **AND** `CompositeConfigProvider` falls through to `StaticDefaultsProvider` and returns `5242880`

---

### Requirement: Registry declares the announcement.html key

The `CONFIG_DEFINITIONS` registry SHALL include an `announcement.html` entry so the operator-set announcement message is resolvable and client-visible. The entry SHALL be `type='config'`, `valueType='string'`, `visibility='client'`, `defaultValue=null`, `critical=false`, and `envVar='ANNOUNCEMENT_HTML_MESSAGE'`. The backing environment variable `ANNOUNCEMENT_HTML_MESSAGE` SHALL be declared as an optional string in `EnvironmentVariables` (a missing value is valid and resolves to the `null` default). No custom provider branch is required — the value SHALL resolve through the generic environment-variable path.

#### Scenario: Registry contains the announcement.html key

- **WHEN** the registry is imported
- **THEN** it MUST contain an entry with `key='announcement.html'`, `type='config'`, `valueType='string'`, `visibility='client'`, `envVar='ANNOUNCEMENT_HTML_MESSAGE'`, and `defaultValue=null`

#### Scenario: Announcement message resolves from the environment variable

- **WHEN** `ANNOUNCEMENT_HTML_MESSAGE` is set to a non-empty string
- **THEN** resolving `announcement.html` returns that string

#### Scenario: Announcement message defaults to null when unset

- **WHEN** `ANNOUNCEMENT_HTML_MESSAGE` is not set
- **THEN** resolving `announcement.html` returns `null` and startup validation does not fail

---

### Requirement: Registry contains the uiFeatures.enabledUiFeatures key

`CONFIG_DEFINITIONS` (`apps/chat-api/src/app-config/config-registry/config-registry.constants.ts`) SHALL include an entry with `key='uiFeatures.enabledUiFeatures'`, `type='config'`, `valueType='json'`, `visibility='client'`, `defaultValue=null`, `critical=false`, `envVar='ENABLED_UI_FEATURES'`. This key is deliberately namespaced `uiFeatures.*` to avoid collision with the pre-existing `features.*` boolean capability flags (`features.asrEnabled`, `features.liveChatInteraction`), which this key does not affect.

**Feature flag:** Not gated. The registry is a backend implementation detail with no user-visible flag.

**RTL impact:** None. **i18n impact:** None.

#### Scenario: Registry contains the enabledUiFeatures key

- **WHEN** the registry is imported
- **THEN** it MUST contain an entry with `key='uiFeatures.enabledUiFeatures'`, `type='config'`, `valueType='json'`, `visibility='client'`, `envVar='ENABLED_UI_FEATURES'`, and `defaultValue=null`

### Requirement: EnvConfigProvider resolves ENABLED_UI_FEATURES as a trimmed string array or null

`EnvironmentVariables.ENABLED_UI_FEATURES` SHALL be declared `string[] | null`, optional, defaulting to `null`, parsed with a comma-separated-list `@Transform` that trims entries, filters empty strings, and returns `null` when the value is absent, empty, or produces an empty array — so the compiled-in `DEFAULT_ENABLED_UI_FEATURES` baseline is used unless the operator explicitly provides a non-empty list. Validated with `@IsString({ each: true })` — no enum-membership validation at this layer, so new `OverlayFeature` values never require an env-schema change.

**Cache:** None at the provider level — `ConfigService` values are boot-time constants, matching every other `EnvConfigProvider`-resolved key.

**RTL impact:** None. **i18n impact:** None.

#### Scenario: Comma-separated env var parses to a trimmed array

- **WHEN** `ENABLED_UI_FEATURES=header, likes ` is set
- **THEN** `EnvConfigProvider.resolve('uiFeatures.enabledUiFeatures', ctx)` returns `['header', 'likes']`

#### Scenario: Unset env var resolves to null

- **WHEN** `ENABLED_UI_FEATURES` is not set
- **THEN** `EnvConfigProvider.resolve('uiFeatures.enabledUiFeatures', ctx)` returns `null`, and the compiled-in `DEFAULT_ENABLED_UI_FEATURES` baseline is used

### Requirement: Unrecognized entries are filtered with a warning at the service layer, not at env validation

`AppConfigService.getClientConfig` SHALL filter the resolved `uiFeatures.enabledUiFeatures` list to values that are members of the shared `OverlayFeature` enum before including it in the response — through `normalizeEnabledUiFeatures` (`apps/chat-api/src/app-config/enabled-ui-features.normalizer.ts`), applied by the `uiFeatures.enabledUiFeatures` entry of `CLIENT_CONFIG_MAPPINGS` (`client-config.mapper.ts`) with a `warn` callback bound to the service's logger — logging a `warn`-level message (naming the unrecognized value) for each entry dropped. When all entries are unrecognized, the service SHALL log an additional warning and return `null` (falling back to compiled-in defaults), rather than sending an empty array that would break the entire UI. This filtering SHALL NOT cause application boot to fail and SHALL NOT reject the request — the response always returns `200 OK`.

Membership SHALL be decided against the app-local `KNOWN_UI_FEATURES` allowlist and `DEPRECATED_UI_FEATURE_ALIASES` map (`apps/chat-api/src/app-config/known-ui-features.constants.ts`), which mirror `OverlayFeature` and `DEPRECATED_OVERLAY_FEATURE_ALIASES` without importing the browser-facing overlay package into this Node-only service.

Normalization SHALL apply the following rules, in this order:

1. A resolved value that is not an array — including the `null` default — SHALL yield `null` with no warning. An empty array SHALL likewise yield `null` with no warning.
2. Each entry SHALL be coerced with `String(entry)` before any lookup. No trimming, case folding, or other input canonicalization SHALL be applied at this layer; `ENABLED_UI_FEATURES` trimming remains the responsibility of `EnvConfigProvider`.
3. The deprecated-alias map SHALL be consulted **before** the allowlist. An entry matching an alias SHALL emit one `warn` naming both the deprecated value and its replacement, and SHALL contribute the replacement value.
4. An entry not matching an alias but present in the allowlist SHALL contribute its own value unchanged.
5. Any other entry SHALL emit one `warn` naming it, and SHALL contribute nothing.
6. Warnings SHALL be emitted per occurrence, in input order, before deduplication. A repeated deprecated or unrecognized entry SHALL therefore warn once per occurrence.
7. Accepted values SHALL be deduplicated **after** alias resolution, preserving first occurrence, so an alias and its canonical name supplied together collapse to one value at the earlier position.
8. A non-empty input that yields no accepted values SHALL emit one additional `warn` stating that compiled-in defaults are used, and SHALL yield `null`.

The resolved input array, the allowlist, and the alias map SHALL NOT be mutated, and no state SHALL be retained between requests.

A cached client-config response SHALL be returned without re-resolving providers, so a cache hit SHALL produce no normalization warnings.

#### Scenario: Unrecognized entry is dropped and logged

- **WHEN** `ENABLED_UI_FEATURES=header,not-a-real-feature` is set
- **THEN** `config.enabledUiFeatures` in the client-config response is `['header']`, and a warning naming `'not-a-real-feature'` is logged

#### Scenario: All-unrecognized input falls back to null, not an empty list

- **WHEN** `ENABLED_UI_FEATURES=totally-invalid` is set
- **THEN** the response is still `200 OK` with `config.enabledUiFeatures: null` (compiled-in defaults are used), and a warning is logged

#### Scenario: Absent, non-array, or empty input yields null silently

- **WHEN** the resolved `uiFeatures.enabledUiFeatures` value is `null`, a non-array value, or an empty array
- **THEN** `config.enabledUiFeatures` is `null` and no normalization warning is logged

#### Scenario: Recognized entries keep their input order

- **WHEN** `ENABLED_UI_FEATURES=likes,header,prompts` is set
- **THEN** `config.enabledUiFeatures` is `['likes', 'header', 'prompts']` in that order, and no warning is logged

#### Scenario: A deprecated alias resolves to its replacement with a naming warning

- **WHEN** `ENABLED_UI_FEATURES=likes,custom-applications` is set
- **THEN** `config.enabledUiFeatures` is `['likes', 'schema-apps']`, and one warning naming both `'custom-applications'` and `'schema-apps'` is logged

#### Scenario: An alias and its canonical name collapse at the first occurrence

- **WHEN** `ENABLED_UI_FEATURES=schema-apps,custom-applications` is set
- **THEN** `config.enabledUiFeatures` is `['schema-apps']` — one entry, at the position of the first occurrence

#### Scenario: Repeated invalid entries warn once per occurrence

- **WHEN** the resolved list contains the same unrecognized value twice, or the same deprecated alias twice
- **THEN** the corresponding warning is logged twice, in input order, and the accepted result still carries the value at most once

#### Scenario: Non-string entries are coerced before lookup

- **WHEN** the resolved list contains a non-string entry such as `42`
- **THEN** it is evaluated as `'42'`, fails both the alias and allowlist lookups, and is reported by a warning naming `"42"`

#### Scenario: Normalization leaves its inputs untouched

- **WHEN** a client-config response is produced from any resolved `uiFeatures.enabledUiFeatures` value
- **THEN** the resolved input array is unchanged, and `KNOWN_UI_FEATURES` and `DEPRECATED_UI_FEATURE_ALIASES` still hold exactly their declared members

#### Scenario: A cache hit produces no warnings

- **WHEN** a second `GET /api/v1/client-config` request hits the cached response for the same app, user, and roles
- **THEN** the cached `config.enabledUiFeatures` value is returned, no provider is re-resolved, and no normalization warning is logged

---

### Requirement: Registry declares the customVisualizers key

The `CONFIG_DEFINITIONS` registry (`apps/chat-api/src/app-config/config-registry/config-registry.constants.ts`) SHALL include a new entry:

- `key='customVisualizers'`
- `type='config'`
- `valueType='json'`
- `visibility='client'`
- `defaultValue=[]`
- `critical=false`
- `envVar='CUSTOM_VISUALIZERS'`
- `description` — human-readable summary of the visualizer registry semantics.
- `owner` — matches the ownership convention used by other registry entries.

The parsed value type MUST be `CustomVisualizer[]` (see `custom-visualizers` capability). Elements that fail per-entry validation (`CustomVisualizerDto` requires a non-empty `title` and `contentType` and an absolute HTTP(S) `url`) SHALL be dropped with an error log when the key is resolved; total parse failure SHALL yield `[]`. Boot never fails on malformed config.

**Feature flag:** none. The registry entry is a backend implementation detail.

#### Scenario: Registry contains customVisualizers key

- **WHEN** the registry is imported
- **THEN** it MUST contain an entry with `key='customVisualizers'`, `type='config'`, `valueType='json'`, `visibility='client'`, `envVar='CUSTOM_VISUALIZERS'`, and `defaultValue=[]`

#### Scenario: Env resolves to parsed array

- **WHEN** `CUSTOM_VISUALIZERS='[{"title":"my-viz","contentType":"application/x-my-viz","url":"https://viz.example.com"}]'` and the config is resolved
- **THEN** the `customVisualizers` value on the resolved config is one entry with `title: 'my-viz'`, `contentType: 'application/x-my-viz'`, and `url: 'https://viz.example.com'`

#### Scenario: Missing env falls back to default

- **WHEN** `CUSTOM_VISUALIZERS` is unset
- **THEN** the `customVisualizers` value on the resolved config equals `[]`

---

### Requirement: Registry declares the announcement.title key

The `CONFIG_DEFINITIONS` registry SHALL include an `announcement.title` entry so the operator-set announcement heading is resolvable and client-visible. The entry SHALL be `type='config'`, `valueType='string'`, `visibility='client'`, `defaultValue=null`, `critical=false`, and `envVar='ANNOUNCEMENT_TITLE'`. The backing environment variable `ANNOUNCEMENT_TITLE` SHALL be declared as an optional string in `EnvironmentVariables` (a missing value is valid and resolves to the `null` default). No custom provider branch is required — the value SHALL resolve through the generic environment-variable path.

#### Scenario: Registry contains the announcement.title key

- **WHEN** `CONFIG_DEFINITIONS` is inspected
- **THEN** it MUST contain an entry with `key='announcement.title'`, `type='config'`, `valueType='string'`, `visibility='client'`, `envVar='ANNOUNCEMENT_TITLE'`, and `defaultValue=null`

#### Scenario: Announcement title resolves from the environment variable

- **WHEN** `ANNOUNCEMENT_TITLE` is set to `🎉 Welcome to DIAL! 🎉`
- **THEN** resolving `announcement.title` returns that exact string, emoji included

#### Scenario: Announcement title defaults to null when unset

- **WHEN** `ANNOUNCEMENT_TITLE` is not set
- **THEN** resolving `announcement.title` returns `null` and startup validation does not fail

---

### Requirement: Registry declares the announcement.description key

The `CONFIG_DEFINITIONS` registry SHALL include an `announcement.description` entry so the operator-set announcement body copy is resolvable and client-visible. The entry SHALL be `type='config'`, `valueType='string'`, `visibility='client'`, `defaultValue=null`, `critical=false`, and `envVar='ANNOUNCEMENT_DESCRIPTION'`. The backing environment variable `ANNOUNCEMENT_DESCRIPTION` SHALL be declared as an optional string in `EnvironmentVariables`.

The registry SHALL resolve the raw value through the generic environment-variable path; sanitization of the resolved HTML is the responsibility of the `client-config-endpoint` capability, not the registry.

#### Scenario: Registry contains the announcement.description key

- **WHEN** `CONFIG_DEFINITIONS` is inspected
- **THEN** it MUST contain an entry with `key='announcement.description'`, `type='config'`, `valueType='string'`, `visibility='client'`, `envVar='ANNOUNCEMENT_DESCRIPTION'`, and `defaultValue=null`

#### Scenario: Announcement description resolves from the environment variable

- **WHEN** `ANNOUNCEMENT_DESCRIPTION` is set to a non-empty string
- **THEN** resolving `announcement.description` returns that string unmodified, with sanitization applied downstream

#### Scenario: Announcement description defaults to null when unset

- **WHEN** `ANNOUNCEMENT_DESCRIPTION` is not set
- **THEN** resolving `announcement.description` returns `null` and startup validation does not fail

---

### Requirement: Registry declares the announcement.items key

The `CONFIG_DEFINITIONS` registry SHALL include an `announcement.items` entry so the operator-set announcements list is resolvable and client-visible. The entry SHALL be `type='config'`, `valueType='json'`, `visibility='client'`, `defaultValue=[]`, `critical=false`, and `envVar='ANNOUNCEMENTS'`. The backing environment variable `ANNOUNCEMENTS` SHALL be declared as an optional string in `EnvironmentVariables`.

The environment provider SHALL parse the `ANNOUNCEMENTS` string into an array before returning it. The generic environment-variable path SHALL NOT be relied on for this key: it performs no type coercion for `valueType='json'` and would hand the raw string downstream, where an `Array.isArray` guard silently resolves it to an empty list. A dedicated parse branch is required, as for `customVisualizers`.

Malformed JSON in `ANNOUNCEMENTS` SHALL NOT fail application startup or environment validation: resolution SHALL fall back to the empty-array default. Entry-level validation and sanitization are the responsibility of the `client-config-endpoint` capability.

#### Scenario: Registry contains the announcement.items key

- **WHEN** `CONFIG_DEFINITIONS` is inspected
- **THEN** it MUST contain an entry with `key='announcement.items'`, `type='config'`, `valueType='json'`, `visibility='client'`, `envVar='ANNOUNCEMENTS'`, and `defaultValue=[]`

#### Scenario: Announcements resolve from valid JSON

- **WHEN** `ANNOUNCEMENTS` is set to `[{"title":"Upgraded to DIAL 1.43","link":{"label":"Changelog","href":"https://dialx.ai"}}]`
- **THEN** resolving `announcement.items` returns an array with one entry carrying that title and link

#### Scenario: The resolved value is an array, not the raw string

- **WHEN** `ANNOUNCEMENTS` holds any valid JSON array
- **THEN** `Array.isArray` of the resolved value is `true`, so downstream array guards do not silently discard it

#### Scenario: Malformed announcements JSON does not fail startup

- **WHEN** `ANNOUNCEMENTS` is set to `not-json`
- **THEN** startup validation does not fail and resolving `announcement.items` returns `[]`

#### Scenario: Announcements default to an empty array when unset

- **WHEN** `ANNOUNCEMENTS` is not set
- **THEN** resolving `announcement.items` returns `[]`

---

### Requirement: Client-owned variables have a generic environment entry

The registry SHALL declare `customVariables` as a non-critical, client-visible JSON config entry sourced from `CUSTOM_CLIENT_VARIABLES`, defaulting to an empty object. The environment schema SHALL accept an optional string. EnvConfigProvider SHALL parse this string as JSON and accept only a non-null, non-array object. The BFF SHALL NOT register or interpret individual client-owned keys.

#### Scenario: Valid custom variables

- **WHEN** the environment value is a JSON object
- **THEN** the provider returns it unchanged, preserving nested objects, arrays, strings, numbers, booleans and null values

#### Scenario: Missing or invalid custom variables

- **WHEN** the environment value is unset, blank, malformed JSON, an array, null or a primitive
- **THEN** the provider resolves to undefined and the registry default is used

### Requirement: Registry declares the attachments.maxFileSizeBytes key

The `CONFIG_DEFINITIONS` registry SHALL include an `attachments.maxFileSizeBytes` entry: `type='config'`, `valueType='number'`, `visibility='client'`, `defaultValue=536870912`, `critical=false`, and `envVar='FILE_UPLOAD_MAX_BYTES'`. This entry SHALL reuse the existing `FILE_UPLOAD_MAX_BYTES` environment variable — the same one that already backs the `MulterModule` file-size limit on `POST /api/v1/files` (`apps/chat-api/src/files/files.module.ts`) — rather than declaring a new environment variable, so the frontend's pre-upload check and the backend's actual enforcement can never diverge. `FILE_UPLOAD_MAX_BYTES` is already declared as an optional numeric `EnvironmentVariables` field with the same default; no change to `environment.config.ts` is needed.

#### Scenario: Registry contains the attachments.maxFileSizeBytes key

- **WHEN** the registry is imported
- **THEN** it MUST contain an entry with `key='attachments.maxFileSizeBytes'`, `type='config'`, `valueType='number'`, `visibility='client'`, `envVar='FILE_UPLOAD_MAX_BYTES'`, and `defaultValue=536870912`

#### Scenario: Operator-configured limit is resolved

- **WHEN** `FILE_UPLOAD_MAX_BYTES=104857600` is set
- **THEN** `EnvConfigProvider.resolve('attachments.maxFileSizeBytes', ctx)` resolves to `104857600`

#### Scenario: Unconfigured limit falls back to the default

- **WHEN** `FILE_UPLOAD_MAX_BYTES` is not set
- **THEN** the key resolves to the registry's `defaultValue` of `536870912`, matching `MulterModule`'s own hardcoded fallback in `files.module.ts`
- **AND** invalid nonblank values produce a diagnostic without logging the payload or parser error text

### Requirement: UI_EVENT selects one decorative event

UI_EVENT SHALL be an optional validated lowercase kebab-case identifier. An absent value or `none` SHALL resolve to null; other valid identifiers SHALL be exposed as config.activeEventId:string|null by existing GET /api/v1/client-config. The value `none` SHALL map to null for every source, so a `ui.activeEventId` of `none` published through Config Studio also yields `config.activeEventId: null`; an explicit `UI_EVENT=none` SHALL still win over a published event. Unknown valid IDs SHALL be allowed through the API and result in no decoration when absent from the frontend registry. HALLOWEEN_ENABLED and features.halloweenEnabled SHALL be removed with no fallback. There SHALL be no new role-gating flag or scheduling behavior. Existing endpoint authentication, status codes, configuration cache and refresh behavior SHALL be retained. Swagger and the generated AppConfigApi.getClientConfig response model SHALL reflect the new config field; callers SHALL continue using the normal method through the existing app adapter.

#### Scenario: Event explicitly selected
- **WHEN** UI_EVENT is halloween or new-year
- **THEN** GET /api/v1/client-config returns the corresponding string in config.activeEventId

#### Scenario: Old configuration only
- **WHEN** only the removed HALLOWEEN_ENABLED variable is set
- **THEN** config.activeEventId is null and no seasonal decoration is enabled

#### Scenario: Explicit off
- **WHEN** UI_EVENT is none
- **THEN** config.activeEventId is null

#### Scenario: Published off
- **WHEN** `ui.activeEventId` is active, UI_EVENT is not set, and the fresh snapshot sets `none`
- **THEN** config.activeEventId is null

#### Scenario: Environment off wins over a published event
- **WHEN** `ui.activeEventId` is active, UI_EVENT is none, and the fresh snapshot sets `new-year`
- **THEN** config.activeEventId is null

#### Scenario: Unknown published event passes through
- **WHEN** `ui.activeEventId` is active, UI_EVENT is not set, and the fresh snapshot sets `easter`
- **THEN** config.activeEventId is `easter`

### Requirement: Registry declares the applicationVisualizers key

The `CONFIG_DEFINITIONS` registry (`apps/chat-api/src/app-config/config-registry/config-registry.constants.ts`) SHALL include a new entry:

- `key='applicationVisualizers'`
- `type='config'`
- `valueType='json'`
- `visibility='client'`
- `defaultValue={}`
- `critical=false`
- `envVar='APPLICATION_VISUALIZERS'`
- `description` — human-readable summary of the application-scoped grouped visualizer registry, including that each entry's origin must also be listed in `ALLOWED_IFRAME_ORIGINS` and that application visualizers take precedence over `CUSTOM_VISUALIZERS` for the attachments they claim.
- `owner` — matches the ownership convention used by other registry entries.

The parsed value type MUST be `Record<string, ApplicationVisualizer>` (see the `application-visualizers` capability). Entries that fail per-entry validation SHALL be dropped with an error log when the key is resolved; total parse failure SHALL yield `{}`. Boot never fails on malformed config.

**Feature flag:** none. The registry entry is a backend implementation detail.

#### Scenario: Registry contains applicationVisualizers key

- **WHEN** the registry is imported
- **THEN** it MUST contain an entry with `key='applicationVisualizers'`, `type='config'`, `valueType='json'`, `visibility='client'`, `envVar='APPLICATION_VISUALIZERS'`, and `defaultValue={}`

#### Scenario: Env resolves to a parsed object

- **WHEN** `APPLICATION_VISUALIZERS='{"app-1":{"title":"my-viz","url":"https://viz.example.com"}}'` and the config is resolved
- **THEN** the `applicationVisualizers` value on the resolved config equals `{ 'app-1': { title: 'my-viz', url: 'https://viz.example.com' } }`

#### Scenario: Missing env falls back to default

- **WHEN** `APPLICATION_VISUALIZERS` is unset
- **THEN** the `applicationVisualizers` value on the resolved config equals `{}`

---

### Requirement: EnvConfigProvider parses APPLICATION_VISUALIZERS fail-open

`EnvConfigProvider` (`apps/chat-api/src/app-config/config-registry/env-config.provider.ts`) SHALL resolve `applicationVisualizers` through the pure `admitApplicationVisualizers` function (`apps/chat-api/src/app-config/env-admission/visualizers.admission.ts`), structurally mirroring `admitCustomVisualizers` in the same module:

- Unparseable JSON SHALL log an error and resolve to `{}`.
- A parsed value that is not a plain object — including an array or `null` — SHALL log an error and resolve to `{}`.
- Each value SHALL be validated independently via `plainToInstance(ApplicationVisualizerDto, …)` + `validateSync`. A failing entry SHALL be dropped with an error log naming its key; the remaining entries SHALL still resolve.
- A value that is not an object SHALL be dropped with an error log naming its key.
- When an entry declares `contentType`, it SHALL be dropped with an error log if splitting on `,` and trimming yields no non-empty MIME type. An entry that omits `contentType` SHALL NOT be subject to this check.
- `title` SHALL NOT be trimmed or normalised — it is an opaque postMessage namespace, and a whitespace-only value is a legitimate `appName` for some deployed visualizers. Only absent and empty-string titles are rejected, by `@IsNotEmpty()` on the DTO.
- Unrecognised fields on an entry SHALL be logged as a warning listing their names and then ignored; they MUST NOT cause the entry to be dropped.

Boot MUST NOT fail for any of these cases.

Additionally, the provider SHALL log a warning when a surviving entry's URL origin is absent from `ALLOWED_IFRAME_ORIGINS`, naming the entry key and the missing origin. The entry is still returned — CSP, not this provider, is what blocks the iframe — but the warning gives the operator the only server-side signal of a misconfiguration that is otherwise invisible in the browser.

`ApplicationVisualizerDto` (`apps/chat-api/src/app-config/dto/application-visualizer.dto.ts`) SHALL mirror `CustomVisualizerDto` with `contentType` optional plus the application-only `borderless` and `withoutTitle` fields, and SHALL carry full `@ApiProperty` metadata on every field.

#### Scenario: Invalid JSON resolves to an empty registry

- **WHEN** `APPLICATION_VISUALIZERS` is `'not-json'`
- **THEN** `resolve('applicationVisualizers', ctx)` returns `{}`
- **AND** an error is logged

#### Scenario: A JSON array is rejected

- **WHEN** `APPLICATION_VISUALIZERS` is `'[{"title":"my-viz","url":"https://viz.example.com"}]'`
- **THEN** `resolve('applicationVisualizers', ctx)` returns `{}`
- **AND** an error is logged stating the value must be a JSON object

#### Scenario: One invalid entry does not drop the others

- **WHEN** the object contains a valid entry under `app-1` and an entry under `app-2` whose `url` is not an absolute HTTP(S) URL
- **THEN** the resolved registry contains only `app-1`
- **AND** an error naming `app-2` is logged

#### Scenario: Entry without contentType is accepted

- **WHEN** an entry declares `title` and `url` but no `contentType`
- **THEN** the entry is accepted with `contentType` absent

#### Scenario: Entry with an unusable contentType is dropped

- **WHEN** an entry declares `contentType: " , "`
- **THEN** the entry is dropped with an error log

#### Scenario: Whitespace-only title is preserved

- **WHEN** an entry's `title` is `" "`
- **THEN** the entry is accepted and `title` is preserved verbatim, including its whitespace
- **AND** no error is logged

#### Scenario: Unknown fields are warned about and ignored

- **WHEN** an entry carries `expanded: true`
- **THEN** the entry is still accepted
- **AND** a warning naming `expanded` as an ignored field is logged

#### Scenario: Origin missing from the iframe allowlist is warned about

- **WHEN** a valid entry's `url` is `https://viz.example.com` and `ALLOWED_IFRAME_ORIGINS` does not contain that origin
- **THEN** the entry is still returned in the resolved registry
- **AND** a warning naming the entry key and the missing origin is logged

### Requirement: Client-visible registry keys stay in sync with the client-config mapping

Every `CONFIG_DEFINITIONS` entry with `visibility: 'client'` and `type: 'config'` SHALL
fall into exactly one of two groups. Either it has exactly one entry in the
client-config mapping table, or it is `app.version`, which `AppConfigService` resolves
through its documented special path. Every mapping-table entry SHALL name a key that
exists in `CONFIG_DEFINITIONS` with `visibility: 'client'` and `type: 'config'`. No two
mapping entries SHALL write the same response field. The mapped fields, together with
`appVersion`, `aiTextRefinementAvailable`, and `catalogCreationPermissions`, SHALL cover every
`ClientConfigDto` field. `AppConfigService` computes `catalogCreationPermissions` itself, from
the startup-normalized `CATALOG_CREATION_ROLES` map and the request's roles. It is not
a registry key, because `CATALOG_CREATION_ROLES` is server-only and is never sent to
the browser.

The mapping table is `CLIENT_CONFIG_MAPPINGS` in `apps/chat-api/src/app-config/client-config.mapper.ts`. A unit test in `apps/chat-api/src/app-config/tests/` (`client-config.mapper.spec.ts`) SHALL enforce these properties
against the real `CONFIG_DEFINITIONS`, so a new unmapped client key fails the test
suite during development. `ConfigDefinition.key` SHALL stay typed as `string`, and
`CONFIG_DEFINITIONS` SHALL stay annotated as `ConfigDefinition[]`. This requirement
does not require a type-level rewrite of the registry. Server-visible keys, such as
`utility.modelId`, and `type: 'feature'` keys SHALL have no mapping entry.

This requirement SHALL NOT change the contents or order of `CONFIG_DEFINITIONS`,
provider priority, or provider fallback behavior.

#### Scenario: A new client key without a mapping is caught

- **WHEN** a developer adds a `visibility: 'client'`, `type: 'config'` definition to `CONFIG_DEFINITIONS` without adding a mapping entry
- **THEN** the registry-coverage test fails and names the unmapped key

#### Scenario: A stale mapping is caught

- **WHEN** a mapping entry names a key that is absent from `CONFIG_DEFINITIONS`, or that is server-visible or a feature
- **THEN** the registry-coverage test fails and names the stale key

#### Scenario: Duplicate field ownership is caught

- **WHEN** two mapping entries write the same `ClientConfigDto` field
- **THEN** the registry-coverage test fails and names the field

#### Scenario: app.version is the only unmapped client config key

- **WHEN** the coverage test lists client-visible `type: 'config'` keys without a mapping entry
- **THEN** the only key listed is `app.version`

#### Scenario: Server-only keys stay out of the mapping

- **WHEN** the mapping table is inspected
- **THEN** it has no entry for `utility.modelId` or for any `features.*` key

#### Scenario: catalogCreationPermissions is assembled by the service

- **WHEN** the mapping table and `CONFIG_DEFINITIONS` are inspected
- **THEN** neither contains a `catalogCreationPermissions` entry or a `CATALOG_CREATION_ROLES` key, and the client-config response still carries `config.catalogCreationPermissions`

### Requirement: UI_EVENT_ENABLED_BY_DEFAULT sets the operator default for the celebrations preference

`UI_EVENT_ENABLED_BY_DEFAULT` SHALL be an optional boolean on `EnvironmentVariables`
(`apps/chat-api/src/config/environment.config.ts`) that defaults to `true`. An absent value SHALL
resolve to `true`. `false`, `0` and `no` (trimmed, case-insensitive) SHALL resolve to `false`;
any other value SHALL resolve to `true`. It SHALL back the registry entry
`ui.celebrationsEnabledByDefault` in `CONFIG_DEFINITIONS`
(`apps/chat-api/src/app-config/config-registry/config-registry.constants.ts`) with
`type: 'config'`, `valueType: 'boolean'`, `visibility: 'client'`, `defaultValue: true` and
`critical: false`. `CLIENT_CONFIG_MAPPINGS` and `createDefaultClientConfig`
(`apps/chat-api/src/app-config/client-config.mapper.ts`) SHALL expose it as
`config.celebrationsEnabledByDefault: boolean` on the existing `GET /api/v1/client-config`. A
non-boolean resolved value SHALL map to `true`.

The value SHALL be honoured whether or not `UI_EVENT` is set; without an event it has no visible
effect. It SHALL NOT be role-gated, SHALL NOT be an `ENABLED_FEATURES` key, and SHALL NOT appear
under `features`. Existing endpoint authentication, status codes, configuration cache and refresh
behaviour SHALL be retained.

**Endpoint/client impact:** no new endpoint. `ClientConfigDto`
(`apps/chat-api/src/app-config/dto/client-config-response.dto.ts`) gains a required
`celebrationsEnabledByDefault: boolean` with `@ApiProperty`. The generated
`AppConfigApi.getClientConfig` response model gains the field after `npm run openapi`. The frontend
keeps calling the normal (non-`Raw`) method through `apps/chat/src/server-api/app-config.api.ts`.

Example response excerpt:

```json
{ "config": { "activeEventId": "new-year", "celebrationsEnabledByDefault": true } }
```

**Cache:** none new. The field rides the existing client-config cache and refresh lifecycle.

#### Scenario: Unset defaults to on

- **WHEN** `UI_EVENT_ENABLED_BY_DEFAULT` is not set
- **THEN** `GET /api/v1/client-config` returns `config.celebrationsEnabledByDefault: true`

#### Scenario: An explicit false turns the default off

- **WHEN** `UI_EVENT_ENABLED_BY_DEFAULT` is `false`, `0`, `no` or `FALSE`
- **THEN** `config.celebrationsEnabledByDefault` is `false`

#### Scenario: Any other value keeps it on

- **WHEN** `UI_EVENT_ENABLED_BY_DEFAULT` is `true`, `1` or `yes`
- **THEN** `config.celebrationsEnabledByDefault` is `true`

#### Scenario: The field is not a feature flag

- **WHEN** the client config is fetched
- **THEN** `celebrationsEnabledByDefault` is present under `config` and absent from `features`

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

### Requirement: Registry declares the project context limit keys

`CONFIG_DEFINITIONS` (`apps/chat-api/src/app-config/config-registry/config-registry.constants.ts`) SHALL include three entries, each with `type='config'`, `visibility='client'`, `critical=false` and `owner='chat-team'`:

| Key | `valueType` | `defaultValue` | `envVar` |
| --- | --- | --- | --- |
| `projects.contextFileMaxBytes` | `number` | `1048576` | `PROJECT_CONTEXT_FILE_MAX_BYTES` |
| `projects.contextTotalMaxBytes` | `number` | `10485760` | `PROJECT_CONTEXT_TOTAL_MAX_BYTES` |
| `projects.contextAllowedExtensions` | `json` | `['csv', 'pdf', 'xlsx']` | `PROJECT_CONTEXT_ALLOWED_EXTENSIONS` |

The keys reuse the same environment variables that `ProjectsService.createProject` enforces, through the `EnvironmentVariables` fields declared in `project-create-api`. The browser's pre-upload checks and the BFF's enforcement can therefore never diverge.

`CLIENT_CONFIG_MAPPINGS` (`apps/chat-api/src/app-config/client-config.mapper.ts`) SHALL map the three keys to these `ClientConfigDto` fields:

- `projectContextFileMaxBytes` (`number`);
- `projectContextTotalMaxBytes` (`number`);
- `projectContextAllowedExtensions` (`string[]`).

Each field has `@ApiProperty` and is always emitted, like every other mapped field (`MappedClientConfig` is `Required`), so the existing registry-coverage test stays green. The keys are not gated by `projectsEnabled`, because they are plain limits with no secret value. Like other client config values, they are boot-time constants, so there is no cache and no invalidation.

**Feature flag:** none on the keys themselves. **RTL impact:** none. **i18n impact:** none.

#### Scenario: Registry contains the three keys

- **WHEN** the registry is imported
- **THEN** it contains the three entries with exactly the `valueType`, `defaultValue` and `envVar` above

#### Scenario: Operator-configured values are resolved

- **WHEN** `PROJECT_CONTEXT_FILE_MAX_BYTES=2097152` and `PROJECT_CONTEXT_ALLOWED_EXTENSIONS=csv, PDF ,.md` are set
- **THEN** `EnvConfigProvider` resolves `projects.contextFileMaxBytes` to `2097152` and `projects.contextAllowedExtensions` to `['csv', 'pdf', 'md']`

#### Scenario: Unset values fall back to defaults

- **WHEN** none of the three variables is set
- **THEN** the client config response carries `projectContextFileMaxBytes: 1048576`, `projectContextTotalMaxBytes: 10485760` and `projectContextAllowedExtensions: ['csv', 'pdf', 'xlsx']`

### Requirement: Registry declares the content.additionalLocales key

`CONFIG_DEFINITIONS` (`apps/chat-api/src/app-config/config-registry/config-registry.constants.ts`) SHALL include an entry:

- `key='content.additionalLocales'`
- `type='config'`
- `valueType='json'`
- `visibility='client'`
- `defaultValue=[]`
- `critical=false`
- `envVar='ADDITIONAL_CONTENT_LOCALES'`
- `owner='chat-team'`
- `description`: summarizes that this is the list of content locale codes, beyond the fixed primary locale, that authors may translate toolset and application Name/Description into, and that `AVAILABLE_LOCALES` is read as a deprecated fallback.

The empty default is deliberate. With no locale configured, the "Add locale" control stays hidden, which is the behaviour before this key existed. Content locales are user-authored data, not UI languages, so this key SHALL NOT affect `SUPPORTED_LANGUAGES` or the primary locale.

**Feature flag:** not gated, and no role gating (`allowedRolesEnvVar` is not set). **RTL impact:** none. **i18n impact:** none; values are locale codes.

#### Scenario: Registry contains the content.additionalLocales key

- **WHEN** the registry is imported
- **THEN** it contains an entry with `key='content.additionalLocales'`, `type='config'`, `valueType='json'`, `visibility='client'`, `envVar='ADDITIONAL_CONTENT_LOCALES'`, and `defaultValue=[]`

#### Scenario: Unconfigured deployment resolves to an empty list

- **WHEN** neither `ADDITIONAL_CONTENT_LOCALES` nor `AVAILABLE_LOCALES` is set
- **THEN** the key resolves to `[]`

### Requirement: EnvConfigProvider resolves content locales with a deprecated legacy fallback

`EnvConfigProvider` (`apps/chat-api/src/app-config/config-registry/env-config.provider.ts`) SHALL resolve `content.additionalLocales` through a dedicated branch, using this precedence:

1. When `ADDITIONAL_CONTENT_LOCALES` is present in the environment, including as an empty string, its list SHALL be used and `AVAILABLE_LOCALES` SHALL be ignored. Present-but-empty is an explicit "no additional locales" and resolves to `[]`.
2. Otherwise, when `AVAILABLE_LOCALES` is present, its list SHALL be used. This is the `development-0.x` variable, so `[`, `]`, `'` and `"` characters SHALL be stripped before splitting. This matches the former 0.x `resolveAvailableLocales`, so `["ar","en"]` and `ar,en` both parse.
3. Otherwise the key resolves to `undefined`, and the registry default `[]` applies.

Each list SHALL be split on commas and trimmed, with empty entries dropped. Every code SHALL be canonicalised with `Intl.getCanonicalLocales` (`de-de` → `de-DE`), and the list SHALL be deduplicated after canonicalisation, keeping the first occurrence. The provider SHALL NOT remove the primary locale; that filter belongs to the frontend (see `content-locale-configuration`), so the backend never encodes which locale is primary.

When the legacy fallback is used, a single `Logger.warn` SHALL be emitted at provider initialisation, not per request. It names `AVAILABLE_LOCALES` as deprecated and `ADDITIONAL_CONTENT_LOCALES` as its replacement. It SHALL NOT be emitted when `ADDITIONAL_CONTENT_LOCALES` is present.

**Observability:** the deprecation warning is the only new log line. No new metric.

#### Scenario: New variable resolves to canonical, deduplicated codes

- **WHEN** `ADDITIONAL_CONTENT_LOCALES=de, fr-fr ,de-DE,de` is set
- **THEN** the resolved value is `['de', 'fr-FR', 'de-DE']`

#### Scenario: Legacy variable is used when the new one is absent

- **WHEN** `ADDITIONAL_CONTENT_LOCALES` is absent and `AVAILABLE_LOCALES=["ar","en"]` is set
- **THEN** the resolved value is `['ar', 'en']` and one deprecation warning naming both variables is logged at startup

#### Scenario: New variable wins over the legacy one even when empty

- **WHEN** `ADDITIONAL_CONTENT_LOCALES=` (empty) and `AVAILABLE_LOCALES=ar,en` are both set
- **THEN** the resolved value is `[]` and no deprecation warning is logged

#### Scenario: Deprecation warning is not repeated per request

- **WHEN** only `AVAILABLE_LOCALES` is set and `content.additionalLocales` is resolved for many requests
- **THEN** the deprecation warning has been logged exactly once

### Requirement: Content locale variables are validated as BCP-47 tags at boot

`EnvironmentVariables` (`apps/chat-api/src/config/environment.config.ts`) SHALL declare `ADDITIONAL_CONTENT_LOCALES?: string[]` and `AVAILABLE_LOCALES?: string[]`. A `@Transform` SHALL keep an absent value `undefined`, which is what distinguishes "absent" from "present but empty", and SHALL split a present value into a trimmed, non-empty list (`[]` for an empty string). For `AVAILABLE_LOCALES` the transform SHALL also strip the legacy bracket and quote characters.

Each entry SHALL pass, per item:

- `@Matches(/^[A-Za-z0-9-]+$/)`, an allowlist, because the value reaches the browser and log lines;
- `@MaxLength(35)`;
- a custom constraint that accepts the entry only when `Intl.getCanonicalLocales(entry)` does not throw.

A failing entry SHALL fail environment validation at startup, and the error SHALL name the variable and the rejected value. A region subtag SHALL NOT be required, so short codes such as `de` and `ar` (the 0.x convention) are valid.

#### Scenario: Short and regional codes are accepted

- **WHEN** `ADDITIONAL_CONTENT_LOCALES=de,ar,pt-BR,zh-Hant` is set
- **THEN** environment validation passes

#### Scenario: A malformed code fails startup

- **WHEN** `ADDITIONAL_CONTENT_LOCALES=de,not a tag` is set
- **THEN** environment validation fails at application startup and the error names `ADDITIONAL_CONTENT_LOCALES`

#### Scenario: A malformed legacy code fails startup

- **WHEN** `ADDITIONAL_CONTENT_LOCALES` is absent and `AVAILABLE_LOCALES=en,e$`
- **THEN** environment validation fails at application startup and the error names `AVAILABLE_LOCALES`

#### Scenario: Absent variables pass validation

- **WHEN** neither variable is set
- **THEN** environment validation passes and both properties are `undefined`

### Requirement: Deployment role gates apply after value selection

The allowed-roles restriction of a feature (`allowedRolesEnvVar`) SHALL be applied once, after a value has been selected from the provider chain, for every resolution path of `AppConfigService` (`getClientConfig`, `isEnabled`, `resolveValue`). When the allowed-roles variable is non-empty and the caller has none of the listed roles, the effective value SHALL be `false`. When it is empty, including its typed default `[]` when the variable is absent, the selected value SHALL be returned unchanged. The gate SHALL be conjunctive: no provider can bypass it by returning `true`. For a feature listed in `MANAGED_CONFIG_ACTIVE_KEYS`, the deployment role gate SHALL be one of the conjunctive gates defined by `managed-config-activation` and SHALL still apply. For every combination of environment and roles supported today, effective feature values SHALL equal the values produced when the gate lived inside `EnvConfigProvider`.

**Feature flag:** Applies to `features.asrEnabled` (`ASR_ENABLED_ROLES`), `features.liveChatInteraction` (`LIVE_CHAT_INTERACTION_ENABLED_ROLES`), `features.scheduledTasksEnabled` (`SCHEDULED_TASKS_ENABLED_ROLES`) and `features.projectsEnabled` (`PROJECTS_ENABLED_ROLES`). **RTL impact:** None. **i18n impact:** None. **Cache:** As defined by `client-config-endpoint` ("GET /api/v1/client-config returns client-safe configuration").

#### Scenario: Restricted user is gated off

- **WHEN** `SCHEDULED_TASKS_ENABLED=true` and `SCHEDULED_TASKS_ENABLED_ROLES=beta` and the caller has roles `['staff']`
- **THEN** `isEnabled('features.scheduledTasksEnabled')` returns `false` and the client-config `features.scheduledTasksEnabled` is `false`

#### Scenario: Allowed user keeps the selected value

- **WHEN** the same environment applies and the caller has roles `['beta']`
- **THEN** both results are `true`

#### Scenario: Anonymous caller with a role restriction

- **WHEN** a role restriction is configured and the request has no session
- **THEN** the effective value is `false`

#### Scenario: No restriction configured

- **WHEN** `SCHEDULED_TASKS_ENABLED_ROLES` is absent
- **THEN** the selected value is returned for every caller

#### Scenario: Managed policy cannot bypass the deployment role gate

- **WHEN** `SCHEDULED_TASKS_ENABLED_ROLES=beta` and a managed policy would enable the feature for a caller with roles `['staff']`
- **THEN** the effective value is `false`

### Requirement: Environment admission, capability and policy are separate from shared normalization

Resolving a key SHALL proceed through distinct stages: source admission (parsing and admitting a raw environment value with the key's existing fail-open rules), selection by the provider chain, shared normalization (the client-config mapping stage: sanitizers, trimming, caps and allow-lists that run on the selected value whatever its source), capability checks, and policy (deployment role gates). The environment-specific parsing currently inside `EnvConfigProvider` (announcements, custom client variables, custom and application visualizers, file-manager tabs, publication filter sources, content locales) SHALL be pure functions independent of `ConfigService`, so that another source can reuse normalization without environment parsing. Capability rules (`ASR_MODEL` for ASR; `UTILITY_MODEL`, `DIAL_API_KEY` and `LLM_CONVERSATION_NAMING_ENABLED` for conversation naming; `FOOTER_HTML_MESSAGE` for the footer) SHALL be expressed as pure checks that return the same results as today. Environment admission SHALL keep today's behavior, including dropping malformed entries with a warning, and SHALL NOT apply managed-contract bounds.

**RTL impact:** None. **i18n impact:** None.

#### Scenario: Existing parser behavior is preserved

- **WHEN** the characterization matrices for each special parser (valid, malformed, empty and absent input) are run after the extraction
- **THEN** every resolved value and every emitted warning text equals the result recorded before the extraction

#### Scenario: Environment values are not bounded by managed constraints

- **WHEN** `ONBOARDING_HINTS` holds 60 hints with 300-character titles and 800-character descriptions
- **THEN** the client-config `onboardingHints` holds all 60 hints unchanged, although a published tour is limited to 50 hints, 100-character titles and 500-character descriptions

#### Scenario: Capability checks are unchanged

- **WHEN** `ASR_MODEL` is absent
- **THEN** `features.asrEnabled` is `false` for every caller, and when `ASR_MODEL` is set and no role restriction applies it is `true`

### Requirement: Managed source sits between explicit environment and the registry default

`CompositeConfigProvider` SHALL resolve in this order: `EnvConfigProvider`, a managed provider, then `StaticDefaultsProvider`. The managed provider SHALL return a value only when all of the following hold:

- `MANAGED_CONFIG_MODE` is `active`;
- the key is listed in `MANAGED_CONFIG_ACTIVE_KEYS`;
- the context's captured `managed` view is usable;
- the captured payload has a member for the key.

The value it returns SHALL be the member's value for a configuration key, or the member's `enabled` for a feature. Otherwise it SHALL return `undefined`. It SHALL NOT read the environment, call Core, or use any snapshot other than the captured one. Because `EnvConfigProvider` returns a value only for an explicitly present variable, the selected value is explicit environment → managed → registry default. The existing per-provider error handling SHALL apply: a managed provider error falls through to the registry default and is logged without values. Feature policy beyond the enabled bit is applied after selection (`managed-config-activation`).

**RTL impact:** None. **i18n impact:** None.

#### Scenario: Managed value is selected when the environment is silent

- **WHEN** `onboarding.hints` is active, `ONBOARDING_HINTS` is not set, and the captured fresh payload sets a tour
- **THEN** `CompositeConfigProvider.resolve` returns that tour

#### Scenario: Typed default does not shadow the managed value

- **WHEN** a feature variable holds only its typed class default and the captured payload sets `enabled: true`
- **THEN** the selected enabled bit is `true`

#### Scenario: Managed provider is silent outside active mode

- **WHEN** the mode is `shadow`
- **THEN** the managed provider returns `undefined` for every key

### Requirement: Registry declares the publish.publicationFilterSources key

`CONFIG_DEFINITIONS` (`apps/chat-api/src/app-config/config-registry/config-registry.constants.ts`) SHALL include a new entry:

- `key='publish.publicationFilterSources'`
- `type='config'`
- `valueType='json'`
- `visibility='client'`
- `defaultValue=['title', 'role', 'dial_roles']`
- `critical=false`
- `envVar='PUBLICATION_FILTER_SOURCES'`
- `description` — summarizes that this is the allowed set of claim/category names selectable as a publication access rule's `source`.
- `owner` — matches the ownership convention used by other registry entries (`'chat-team'`).

This follows the exact pattern of the existing `customVisualizers` and `uiFeatures.enabledUiFeatures` entries: a `valueType='json'` array resolved from a comma-separated environment variable, with a non-empty compiled-in default so the feature (the access-rules source picker) is always usable even when the operator has not configured anything.

**Management:** `localOnlyKey(LocalOnlyReason.Capability)` (see `managed-config-contract`), because the sources are the claim and category names the Core and identity-provider deployment defines. `PUBLICATION_FILTER_SOURCES` SHALL be declared as an optional string in `apps/chat-api/src/config/env/client-ui.env.ts` and added to the snapshot in `apps/chat-api/src/config/tests/environment-composition.spec.ts`, with its admission in `apps/chat-api/src/app-config/env-admission/`, and listed in `apps/chat-api/README.md` and `apps/chat-api/.env.template`.

**Feature flag:** The key itself is not gated and always resolves. It only matters while publication access rules are offered, that is while `features.orgUnitsEnabled` is off for the user (see `publish-access-rules-editor`); it controls the *content* of the source list, not whether the editor renders.

**RTL impact:** None. **i18n impact:** None (raw claim/category strings, not localized labels — see design.md's Open Questions).

#### Scenario: Registry contains the publish.publicationFilterSources key

- **WHEN** the registry is imported
- **THEN** it MUST contain an entry with `key='publish.publicationFilterSources'`, `type='config'`, `valueType='json'`, `visibility='client'`, `envVar='PUBLICATION_FILTER_SOURCES'`, and `defaultValue=['title', 'role', 'dial_roles']`

#### Scenario: Env resolves to a parsed, trimmed array

- **WHEN** `PUBLICATION_FILTER_SOURCES=roles, department , title` is set and the config is resolved
- **THEN** the resolved value is `['roles', 'department', 'title']` (trimmed, comma-separated)

#### Scenario: Missing env falls back to the product default

- **WHEN** `PUBLICATION_FILTER_SOURCES` is unset
- **THEN** the resolved value is `['title', 'role', 'dial_roles']`

#### Scenario: Empty env value falls back to the default, not an empty list

- **WHEN** `PUBLICATION_FILTER_SOURCES` is set to an empty string
- **THEN** the resolved value is `['title', 'role', 'dial_roles']`, not `[]` — an empty source list would make the access-rules source picker unusable, the same footgun already prevented for `uiFeatures.enabledUiFeatures`

#### Scenario: Oversized source fails environment validation

- **WHEN** any comma-separated `PUBLICATION_FILTER_SOURCES` entry is longer than 200 characters after trimming
- **THEN** environment validation fails at application startup instead of exposing the oversized value through client config
