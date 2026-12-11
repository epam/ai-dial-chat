## Why

Refactoring item B20. Today one client-config key is written down in several places, and some of those copies say the same thing:

- `apps/chat-api/src/app-config/client-config.mapper.ts`:
  - `createDefaultClientConfig` lists a default for all 34 mapped fields;
  - four `DEFAULT_*` constants repeat registry `defaultValue`s from `config-registry.constants.ts` (`5 * 1024 * 1024`, `536_870_912`, `75`, `['title', 'role', 'dial_roles']`).
- `apps/chat/src/context/AppConfigContext.tsx`:
  - the hand-written `AppConfigState['config']` interface restates the generated `ClientConfigDto` field by field;
  - `INITIAL_STATE.config` lists every field with its default;
  - `toProviderState` lists every field again, each with a `response.config?.x ?? <the same default>` fallback;
  - five `DEFAULT_*` constants repeat the backend defaults.

The default list in `createDefaultClientConfig` does no work in the response. `AppConfigService.getClientConfig` applies every mapped key with `value ?? definition.defaultValue`, so it overwrites each of those values in the same request. The list only fixes the response field order. Its one other caller is the shadow comparison (`managed-runtime/shadow-comparison.ts`), which applies a single key onto it.

The audit's original proposal, deriving the response DTO from the registry, is not possible. Swagger and the generated client need `@ApiProperty` on each `ClientConfigResponseDto` field. The registry-to-mapper link is already a table, `CLIENT_CONFIG_MAPPINGS`, whose sync with `CONFIG_DEFINITIONS` is enforced by `client-config.mapper.spec.ts`. This change removes the copies that remain.

## What Changes

**Backend (`apps/chat-api/src/app-config/`)**

- `createDefaultClientConfig` builds its object by applying every `CLIENT_CONFIG_MAPPINGS` entry, in table order, to its registry definition's `defaultValue`. This is the same conversion the request loop runs, with a no-op `warn`, an empty `appVersion` and no extra onboarding targets. The 34-line literal is deleted.
- Three entries of `CLIENT_CONFIG_MAPPINGS` move so the table order matches the current literal order: `customVariables`, `customVisualizers`, `applicationVisualizers`. Response field order stays the same.
- A new module, `config-registry/client-config-defaults.ts`, exports the four shared defaults. Both the registry's `defaultValue` and the mapper's wrong-shape fallbacks import them, so each value is written once. `project-context.constants.ts` already uses this pattern.

**Frontend (`apps/chat/src/context/AppConfigContext.tsx`)**

- The config type is derived from the generated `ClientConfigDto`, with overrides only where the context's shape differs:
  - `catalogCreationPermissions` is held outside the config, and `customVariables` and `modelCatalogAvailable` stay unexposed, as today;
  - announcements carry a mapped severity;
  - `spendingLimitsMode` is the hooks enum;
  - `mcpAppTheme` is a literal union;
  - `themesBaseUrl` is `null` instead of absent;
  - `customVisualizers` and `applicationVisualizers` keep their `@epam/ai-dial-chat-shared` types;
  - the two availability flags are required booleans.
- One `DEFAULT_APP_CONFIG` object holds every default. `INITIAL_STATE.config` is that object.
- `toProviderState` merges the response over `DEFAULT_APP_CONFIG` with `??` semantics per field, through a typed helper. It then applies the transforms that are more than a fallback:
  - announcement severity;
  - the `onboardingHints` array check;
  - `parseSpendingLimitsMode`;
  - `resolveByteLimit` and `resolveExtensionList` for the project context limits.

**Specs and tests**

- A backend characterization test pins the derived `createDefaultClientConfig()`: it deep-equals the deleted literal, and its key order matches.
- A frontend characterization test pins `toProviderState` output for an empty, a null-filled and a fully populated response.

## Non-goals

- The `/api/v1/client-config` contract does not change: no new field, type, order or status. No OpenAPI regeneration.
- `ClientConfigResponseDto` stays hand-written with its decorators.
- `CONFIG_DEFINITIONS` contents, provider priority and the env classes do not change.
- `AppConfigService` orchestration does not change.
- Backend and frontend defaults stay separate. They run in different processes, and the frontend needs its defaults before the first response arrives.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `client-config-endpoint`: adds a requirement that the mapping module's defaults come from registry `defaultValue`s through the mapping entries, and that each shared default value is declared once.
- `app-config-context`: adds a requirement that each config field's type comes from the generated DTO and its default is declared once.

## Impact

- **Code:**
  - `apps/chat-api/src/app-config/client-config.mapper.ts`, `config-registry/config-registry.constants.ts`, a new `config-registry/client-config-defaults.ts`, and their specs;
  - `apps/chat/src/context/AppConfigContext.tsx` and its spec.
- **API:** none. The generated client and `openapi.json` are unchanged.
- **Library isolation:** no lib changes. The frontend change stays in an app context.
- **i18n / RTL / a11y / loading:** none. No UI change.
- **Rollback:** non-breaking. Revert the PR.

## Alternatives considered

- **Generate `ClientConfigResponseDto` from the registry.** Rejected: Swagger reads decorator metadata from a class, and a generated class would hide each field's documentation and example from review.
- **Put the converters on the registry definitions.** Rejected: `managed-config-schema.ts` and the env provider import `CONFIG_DEFINITIONS`, and the converters pull in `sanitize-html` and the normalizers.
- **Close B20 with no change.** Rejected by the user in favour of removing the duplicate defaults and the hand-written frontend type.

## Acceptance criteria

- `createDefaultClientConfig` has no field literal. It deep-equals the former literal and has the same key order, which the new test proves.
- Each of the four shared backend defaults appears once as a value.
- `AppConfigContext.tsx` lists each config default once (`DEFAULT_APP_CONFIG`), and no field type is restated from `ClientConfigDto`.
- `toProviderState` output is unchanged for empty, null-filled and populated responses, which the new test proves.
- `client-config.mapper.spec.ts`, the `app-config.service` specs and `AppConfigContext.spec.tsx` pass with no edits to their existing cases.
- `chat-api` and `apps/chat` typecheck, lint and tests pass. Regenerating with `npm run openapi` leaves `libs/chat-api-client/openapi.json` unchanged. `validate:docs` and `validate:specs` pass.
