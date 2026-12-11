## ADDED Requirements

### Requirement: Mapping defaults come from the registry through the mapping entries

`createDefaultClientConfig` in `apps/chat-api/src/app-config/client-config.mapper.ts` SHALL contain no per-field default literal. It SHALL build a fresh `MappedClientConfig` on each call by applying every `CLIENT_CONFIG_MAPPINGS` entry, in table order, to the `defaultValue` of the matching `CONFIG_DEFINITIONS` entry. The conversion SHALL be the same one `AppConfigService.getClientConfig` runs, with:

- an empty `appVersion`;
- a `warn` callback that logs nothing;
- an empty set of extra onboarding hint targets.

The result SHALL deep-equal the per-field object the module returned before this change, and SHALL have the same `Object.keys` order. `CLIENT_CONFIG_MAPPINGS` SHALL be ordered so that this holds. Each call SHALL return new arrays and objects, as before.

Each of the following defaults SHALL be declared once in `apps/chat-api/src/app-config/config-registry/client-config-defaults.ts`. Both the registry `defaultValue` and the mapping entry's wrong-shape fallback SHALL import it:

- the transcription size limit, `5 * 1024 * 1024`;
- the attachment size limit, `536_870_912`;
- the usage-limit warning threshold, `75`;
- the publication filter sources, `['title', 'role', 'dial_roles']`.

This requirement SHALL NOT change any field of the `GET /api/v1/client-config` response, its order, the OpenAPI document, or the generated `@epam/ai-dial-chat-api-client` types.

#### Scenario: Derived defaults match the former literal

- **WHEN** `createDefaultClientConfig()` is called
- **THEN** its result deep-equals the former literal defaults, with the same key order, starting with `activeEventId` and ending with `projectContextAllowedExtensions`

#### Scenario: A new mapped key needs no separate default

- **WHEN** a developer adds a client-visible registry key with a `defaultValue` and its `CLIENT_CONFIG_MAPPINGS` entry
- **THEN** `createDefaultClientConfig()` includes that field, converted from the registry default, with no other edit to the mapper

#### Scenario: Response order is unchanged

- **WHEN** `GET /api/v1/client-config?appId=ai-dial-chat` is called with all providers returning `undefined`
- **THEN** `Object.keys(response.config)` lists the same fields in the same order as before this change
