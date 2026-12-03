## ADDED Requirements

### Requirement: client-config exposes publicationFilterSources

`GET /api/v1/client-config` SHALL include an additional `visibility='client'` key under `config`: `publicationFilterSources: string[]` (sourced from `EnvironmentVariables.PUBLICATION_FILTER_SOURCES` via the `publish.publicationFilterSources` registry entry, default `['title', 'role', 'dial_roles']`) — added to the same cached response `client-config-endpoint` already returns, with no change to the endpoint's existing path, query parameters, authorization (none required), or cache key/TTL. The field SHALL be mapped immediately before `additionalContentLocales`, where it was before #9975, so `Object.keys(response.config)` keeps every other field in its current order. The value is returned whatever `features.orgUnitsEnabled` resolves to; the client decides whether to use it.

`ClientConfigResponseDto.config` (`apps/chat-api/src/app-config/dto/client-config-response.dto.ts`) SHALL add an `@ApiProperty` field for `publicationFilterSources: string[]` so the generated `@epam/ai-dial-chat-api-client` types it concretely.

**Generated client impact:** `operationId` `getClientConfig` is unchanged; its response type's `config` property gains `publicationFilterSources: string[]`. Request DTO unchanged. Frontend callers continue to use the normal (non-`Raw`) generated method.

**RTL impact:** None. **i18n impact:** None — values are raw claim/category strings, not localized copy.

#### Scenario: Default sources returned when unconfigured

- **WHEN** `GET /api/v1/client-config?appId=ai-dial-chat` is called and `PUBLICATION_FILTER_SOURCES` is unset
- **THEN** the response includes `config.publicationFilterSources: ["title", "role", "dial_roles"]`

#### Scenario: Operator-configured sources are returned

- **WHEN** `PUBLICATION_FILTER_SOURCES=roles,department` is set
- **THEN** the response includes `config.publicationFilterSources: ["roles", "department"]`

#### Scenario: Generated client type includes the new field

- **WHEN** `npm run openapi` is run
- **THEN** the generated `ClientConfigDto` type (the `config` property of `ClientConfigResponseDto`) includes `publicationFilterSources: string[]`

### Requirement: Frontend AppConfigContext exposes publicationFilterSources with a safe default

`AppConfigContext.tsx`'s `AppConfigState.config` SHALL gain `publicationFilterSources: string[]`, initialized in `INITIAL_STATE` and on fetch failure to a new `DEFAULT_PUBLICATION_FILTER_SOURCES = ['title', 'role', 'dial_roles']` constant (mirroring `DEFAULT_FILE_MANAGER_TABS`'s existing pattern), and populated in `loadConfig` from `response.config?.publicationFilterSources ?? DEFAULT_PUBLICATION_FILTER_SOURCES`. Consumers (`PublishConversationPanelContainer`, `PublishProjectPanelContainer`, `CatalogView`, `ResourceSavePanelContainer`) SHALL read this value via `useAppConfig().config.publicationFilterSources` to populate `ruleSourceOptions`, rather than hardcoding a list.

#### Scenario: Source list is available before the panel opens

- **WHEN** `AppConfigProvider` has resolved its initial fetch
- **THEN** `useAppConfig().config.publicationFilterSources` reflects the value returned by `GET /api/v1/client-config`

#### Scenario: Config fetch failure still yields a usable default

- **WHEN** `getClientConfig` rejects (network error)
- **THEN** `useAppConfig().config.publicationFilterSources` remains `DEFAULT_PUBLICATION_FILTER_SOURCES`, so the access-rules source picker is never left with zero options

### Requirement: The chat app decides once whether publication access rules are enabled

`apps/chat/src/context/AppConfigContext.tsx` SHALL export `usePublishAccessRulesEnabled(): boolean` next to `useFeatureFlag`. It SHALL return `true` only when `useAppConfig().status` is `UserConfigStatus.Ready` and `features.orgUnitsEnabled` is not `true`. Every publish surface (`CatalogView`, `PublishConversationPanelContainer`, `PublishProjectPanelContainer`, `ResourceSavePanelContainer`) SHALL use this hook rather than reading the flag itself, so the rule "org units or access rules, never both" lives in one place. The hook only derives a value from `AppConfigContext`; it adds no state and no context. `useFeatureFlag` returns `false` while the config is not ready, so a bare `!useFeatureFlag('orgUnitsEnabled')` would wrongly offer rules during loading or after a failed load; the hook therefore checks `status` explicitly.

**Feature gate:** the existing `features.orgUnitsEnabled` registry key (env `ORG_UNITS_ENABLED`, local-only, default `false`, evaluated per user by the BFF), inverted. No `ENABLED_FEATURES` key is added.

#### Scenario: Org units off and config ready
- **WHEN** the client config is `Ready` and `features.orgUnitsEnabled` is `false`
- **THEN** `usePublishAccessRulesEnabled()` returns `true`

#### Scenario: Org units on
- **WHEN** the client config is `Ready` and `features.orgUnitsEnabled` is `true`
- **THEN** `usePublishAccessRulesEnabled()` returns `false`

#### Scenario: Config loading or failed
- **WHEN** the client config status is `Loading` or `Error`
- **THEN** `usePublishAccessRulesEnabled()` returns `false`

