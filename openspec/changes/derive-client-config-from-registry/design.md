## Context

`GET /api/v1/client-config` is assembled by `AppConfigService.getClientConfig` (`apps/chat-api/src/app-config/app-config.service.ts`), which works in three steps:

1. Start from `createDefaultClientConfig()`.
2. For every client-visible registry definition except `app.version`, resolve the value and pass `value ?? def.defaultValue` to `applyClientConfigValue`. That function runs the key's `CLIENT_CONFIG_MAPPINGS` entry (`client-config.mapper.ts`).
3. Spread the result into `response.config`, between the service-owned fields.

`client-config.mapper.spec.ts` guarantees that every mapped field is written by exactly one entry. Every default literal is therefore overwritten in each request. Only the literal's key order is observable, and the `client-config-endpoint` spec pins it ("Response field set and order are unchanged").

The shadow comparison (`managed-runtime/shadow-comparison.ts`) starts from `createDefaultClientConfig()` and applies one key to compare one field. Other fields' defaults do not affect its result.

On the frontend, `AppConfigContext.tsx` declares the config type by hand, writes every default in `INITIAL_STATE.config`, and writes every field again in `toProviderState` with a `?? default` fallback. The generated `ClientConfigDto` already types these fields as required, except a few optional ones. The `response.config?.` chains and fallbacks are defensive: they cover tests that mock partial responses, and an older BFF during a rolling deploy.

Checked against `development`: the default literal and the mapping table hold the same 34 fields. Their orders differ only for `customVariables`, `customVisualizers` and `applicationVisualizers`.

## Goals / Non-Goals

**Goals:**

- Write each backend default once: the registry `defaultValue`, plus a named constant where the mapper also uses it as a wrong-shape fallback.
- Write each frontend config field's type once (from the DTO) and its default once.
- Keep every observable output byte-identical: the response body, the key order and the context values.

**Non-Goals:**

- Generating the DTO class from the registry.
- Moving converters into the registry.
- Changing the API contract, the provider order, the env schema or `AppConfigService`.

## Decisions

### D1: Derive `createDefaultClientConfig` by running the mappings over registry defaults

```ts
export const createDefaultClientConfig = (): MappedClientConfig => {
  const config = {} as MappedClientConfig;
  for (const [key, mapping] of CLIENT_CONFIG_MAPPINGS) {
    mapping.apply(config, {
      resolved: DEFINITIONS_BY_KEY.get(key)?.defaultValue,
      appVersion: '',
      warn: () => undefined,
      onboardingHintExtraTargets: new Set(),
    });
  }
  return config;
};
```

`DEFINITIONS_BY_KEY` is a module-level `Map` built once from `CONFIG_DEFINITIONS`. The mapper gains a runtime import of the registry. No cycle results, because the registry imports nothing from the mapper. The `as MappedClientConfig` start is filled completely by the loop, and the existing coverage test proves every field has exactly one entry.

`celebrationDelivery` is built from four part entries, each spreading the previous value. Starting from `undefined` gives the same object, because together the four parts cover every `CelebrationDeliveryDto` field. The characterization test pins this. If any part were missing, the test would show the gap, and the entry would seed from `createDefaultCelebrationDelivery()` as it does today.

The registry defaults are module constants, and some converters pass a resolved array or object through by reference. So `createDefaultClientConfig` clones arrays and objects with `structuredClone` before conversion. This keeps the existing guarantee that each call returns fresh arrays and objects (`client-config.mapper.spec.ts` "returns a new object with new arrays and objects on each call").

Built from the table, the object is typed `MappedClientConfig` by assertion, so `tsc` no longer rejects a missing field. The completeness guard is the spec "covers every ClientConfigDto field together with the mapped fields", which compares the default keys and the service-assembled fields with the DTO's Swagger metadata. A spec that compared the table's fields with `createDefaultClientConfig()` keys would compare the table with itself, so it is not kept.

_Alternative:_ keep the literal and add a test that it equals the derived value. Rejected: that keeps two lists to edit and only catches drift.

### D2: Reorder three mapping entries

To match today's order, `customVisualizers` and `applicationVisualizers` move ahead of `customVariables` in `CLIENT_CONFIG_MAPPINGS`. Iteration order is not observable anywhere else: the request loop follows `CONFIG_DEFINITIONS` order, and fields already exist from the defaults.

### D3: Shared default constants module

A new module, `apps/chat-api/src/app-config/config-registry/client-config-defaults.ts`, exports:

- `DEFAULT_TRANSCRIBE_SIZE_LIMIT_BYTES`;
- `DEFAULT_MAX_ATTACHMENT_FILE_SIZE_BYTES`;
- `DEFAULT_USAGE_LIMITS_WARNING_THRESHOLD_PERCENT`;
- `DEFAULT_PUBLICATION_FILTER_SOURCES`, a `readonly` tuple.

The registry entries set `defaultValue` from these constants, with `[...]` for the array so the registry entry never aliases the constant. The mapper fallbacks import the same constants. This follows `projects/constants/project-context.constants.ts`, which both files already import.

### D4: Frontend config type from the DTO

```ts
interface AppConfigOverrides {
  aiTextRefinementAvailable?: boolean;
  iconGenerationAvailable?: boolean;
  projectContextMaxFiles?: number;
  skillUploadMaxFiles?: number;
  skillFileUploadMaxBytes?: number;
  skillUploadMaxTotalBytes?: number;
  themesBaseUrl: string | null;
  announcements: AnnouncementListItem[];
  customVisualizers: CustomVisualizer[];
  applicationVisualizers: ApplicationVisualizerRegistry;
  spendingLimitsMode: SpendingLimitsMode;
}

type HiddenConfigFields = 'catalogCreationPermissions' | 'customVariables' | 'modelCatalogAvailable';

export type AppConfigValues = Required<
  Omit<ClientConfigDto, keyof AppConfigOverrides | HiddenConfigFields>
> & AppConfigOverrides;
```

The exact override list is settled during implementation by `tsc` on `apps/chat`. The rule is that every existing reader of `useAppConfig().config.<field>` compiles unchanged. A DTO field type that differs from today's hand-written type, for example `customVisualizers` typed by the generated model instead of `@epam/ai-dial-chat-shared`'s `CustomVisualizer`, stays an override rather than being widened at the call sites.

The per-field JSDoc moves to the generated model descriptions, which the DTO's `@ApiProperty({ description })` already supplies.

_Alternative:_ keep the interface and add a type test that it matches the DTO. Rejected: it keeps the duplicate.

### D5: One defaults object and a typed `??` merge

```ts
type DerivedConfigField =
  | 'announcements'
  | 'spendingLimitsMode'
  | 'projectContextFileMaxBytes'
  | 'projectContextTotalMaxBytes'
  | 'projectContextAllowedExtensions';
type PassThroughConfig = Omit<AppConfigValues, DerivedConfigField>;

const withDefaults = <T extends object>(
  defaults: T,
  source: { [K in keyof T]?: T[K] | null } | undefined,
): T =>
  Object.fromEntries(
    Object.entries(defaults).map(([key, fallback]) => [key, source?.[key as keyof T] ?? fallback]),
  ) as T;
```

`toProviderState` returns `{ ...withDefaults<PassThroughConfig>(DEFAULT_APP_CONFIG, response.config), ...transformedFields }`.

- `source` is typed per field, so `response.config` must be assignable to it: every pass-through field, including the overridden `customVisualizers`, `applicationVisualizers` and `themesBaseUrl`, is checked against the context type at the call site. The cast inside the helper covers only `Object.fromEntries`.
- The five derived fields are left out of `PassThroughConfig`, because their response shape differs from the context shape and `toProviderState` derives them itself.

- Key order follows `DEFAULT_APP_CONFIG`, which copies today's `INITIAL_STATE.config` order.
- `toProviderState`'s current order differs in a few places. Nothing reads config key order: the context compares states with `isSameJson`, which is order-sensitive, but only between two outputs of the same function. The characterization test therefore compares values with `toEqual`.
- Fields that `?? default` handled keep exactly that semantic: `null` and `undefined` fall back, `0`, `false` and `''` pass through.

The optional limits have no default. Listing them as `undefined` would add keys to the state before the first response, so `toProviderState` copies them explicitly after the merge.

### D6: Characterization first

- **Backend.** Before deleting the literal, a test is added that runs `createDefaultClientConfig()` and compares it with an inline copy of the literal: deep-equal plus `Object.keys` order. That inline copy becomes the spec's fixture. The derived implementation must pass it unchanged.
- **Frontend.** A test renders the provider against three mocked responses (no `config`, every nullable field `null`, fully populated) and records `useAppConfig().config`. It is written and passed against the old code first, then must pass against the new code unchanged.

## Risks / Trade-offs

- **A converter is not idempotent on its own default.** For example, a normalizer warns on the registry default, or rewrites it. Mitigation: the D6 test compares values; `warn` is a no-op in defaults; any mismatch is visible before the literal is deleted.
- **A generated DTO type is wider than the hand-written one.** Mitigation: D4 overrides that field instead of changing callers. `tsc` on `apps/chat` is the gate.
- **The frontend key order changes.** Accepted, since no reader depends on it (D5).

## Migration Plan

This is an internal refactor and needs no migration. It ships as one PR in two slices, backend then frontend. Rollback means reverting the PR.

## Open Questions

None.
