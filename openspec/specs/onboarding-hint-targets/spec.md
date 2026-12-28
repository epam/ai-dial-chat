# onboarding-hint-targets Specification

## Purpose

Which `target` values chat-api accepts in onboarding hints: the built-in `OnboardingHintTarget` anchors plus the names a deployment lists in `ONBOARDING_HINT_EXTRA_TARGETS` for a custom chat application, how that variable is validated, how `target` is described in OpenAPI and the generated client, and how the chat app treats a target it has no resolver for.

## Requirements

### Requirement: A deployment can extend the accepted onboarding hint targets

chat-api SHALL read an optional, server-only environment variable `ONBOARDING_HINT_EXTRA_TARGETS`, declared in `apps/chat-api/src/config/env/client-ui.env.ts` and validated at startup. Its value SHALL be a JSON array of strings. Each entry SHALL be trimmed and SHALL then match `^[a-z0-9]+(-[a-z0-9]+)*$` and be at most 64 characters long; the array SHALL hold at most 100 entries. Unset, empty, blank or `[]` SHALL mean no extra targets. Malformed JSON, a non-array, a non-string entry, an entry outside the pattern or length, or more than 100 entries SHALL fail startup with a message that names `ONBOARDING_HINT_EXTRA_TARGETS`. Repeated entries and entries equal to a built-in `OnboardingHintTarget` value SHALL be accepted and de-duplicated.

The variable SHALL NOT be a `CONFIG_DEFINITIONS` registry key and SHALL NOT be sent to the browser: `AppConfigService` (`apps/chat-api/src/app-config/app-config.service.ts`) SHALL normalize it once, in its constructor, into a read-only set, the way it normalizes `CATALOG_CREATION_ROLES`. The value SHALL take effect on restart; no client-config cache key or TTL changes, because the set is fixed for the process lifetime.

The variable SHALL be listed in `apps/chat-api/README.md`, `apps/chat-api/.env.template` and the environment snapshot in `apps/chat-api/src/config/tests/environment-composition.spec.ts`.

**Feature flag:** not gated by `ENABLED_FEATURES` / `ENABLED_FEATURES_ROLES`; whether the tour is shown is still decided by the existing onboarding setting. **RTL impact:** none, no UI. **i18n impact:** none, no user-visible strings (warnings and startup errors are server logs). **Observability:** no new metrics; the existing per-hint warning is the signal.

#### Scenario: Unset variable means no extra targets

- **WHEN** `ONBOARDING_HINT_EXTRA_TARGETS` is unset, blank or `[]`
- **THEN** chat-api starts and accepts exactly the `OnboardingHintTarget` values, as before this change

#### Scenario: Valid list is accepted

- **WHEN** `ONBOARDING_HINT_EXTRA_TARGETS` is `["models", "models-search", "models", "new-chat"]`
- **THEN** chat-api starts and the extra-target set is `models` and `models-search` beyond the built-in values

#### Scenario: A selector-like entry fails startup

- **WHEN** `ONBOARDING_HINT_EXTRA_TARGETS` is `["#models"]`, `["Models"]`, `["models search"]` or `["-models"]`
- **THEN** startup fails with a validation message naming `ONBOARDING_HINT_EXTRA_TARGETS`

#### Scenario: Malformed JSON fails startup

- **WHEN** `ONBOARDING_HINT_EXTRA_TARGETS` is `models,models-search` or `{"a":1}`
- **THEN** startup fails with a validation message naming `ONBOARDING_HINT_EXTRA_TARGETS`

#### Scenario: Too many entries fail startup

- **WHEN** `ONBOARDING_HINT_EXTRA_TARGETS` lists 101 distinct valid names
- **THEN** startup fails with a validation message naming `ONBOARDING_HINT_EXTRA_TARGETS`

#### Scenario: The list never reaches the browser

- **WHEN** `ONBOARDING_HINT_EXTRA_TARGETS` is set and `GET /api/v1/client-config` is called
- **THEN** the response contains no field that lists the extra targets

### Requirement: Hint targets are accepted from the built-in list or the extra list

`normalizeOnboardingHints` (`apps/chat-api/src/app-config/onboarding-hints.normalizer.ts`) SHALL accept a hint whose `target` is a string equal to an `OnboardingHintTarget` value (`apps/chat-api/src/app-config/types/onboarding-hint-target.ts`) or to an entry of the deployment's extra-target set, and SHALL return that `target` unchanged. A hint whose `target` is in neither SHALL be dropped with a warning, as today; the warning SHALL name the hint id. All other hint rules — the id allowlist, the first-wins duplicate id rule, the non-blank title, plain-text description and the `pages` handling — SHALL be unchanged. The same rule SHALL apply whatever source selected the `onboarding.hints` value (environment or managed).

The extra-target set SHALL reach the normalizer through the client-config mapping input (`ClientConfigMappingInput` in `apps/chat-api/src/app-config/client-config.mapper.ts`), supplied by `AppConfigService`; the normalizer SHALL stay a pure function that reads no environment.

#### Scenario: An extra target is accepted

- **WHEN** `ONBOARDING_HINT_EXTRA_TARGETS` is `["models"]` and `ONBOARDING_HINTS` is `[{"id":"tour-models","target":"models","title":"Available models"}]`
- **THEN** the client-config `onboardingHints` is `[{ "id": "tour-models", "target": "models", "title": "Available models", "description": null, "pages": [] }]`

#### Scenario: Built-in targets still work with an extra list

- **WHEN** `ONBOARDING_HINT_EXTRA_TARGETS` is `["models"]` and a hint targets `new-chat`
- **THEN** that hint is in the client-config `onboardingHints`

#### Scenario: A typo is still dropped

- **WHEN** `ONBOARDING_HINT_EXTRA_TARGETS` is `["models"]` and a hint with id `tour-models` targets `modles`
- **THEN** that hint is not in the client-config `onboardingHints` and a warning naming `tour-models` is logged

#### Scenario: An extra target without the variable is dropped

- **WHEN** `ONBOARDING_HINT_EXTRA_TARGETS` is unset and a hint targets `models`
- **THEN** that hint is dropped with a warning, as before this change

### Requirement: OpenAPI describes the hint target as a string

`OnboardingHintDto.target` (`apps/chat-api/src/app-config/dto/onboarding-hint.dto.ts`) SHALL be declared in OpenAPI as `type: string` with no `enum`, with a description saying that it is a built-in anchor (`OnboardingHintTarget`) or a deployment-defined extra target, and that a client skips a hint whose target it cannot resolve. The `OnboardingHintTarget` enum SHALL remain a component schema of the OpenAPI document (`libs/chat-api-client/openapi.json`), so the generated `@epam/ai-dial-chat-api-client` keeps exporting `OnboardingHintTarget` with the built-in values, while its `OnboardingHintDto.target` type is `string`. No endpoint, path, operationId or SDK method changes; `GET /api/v1/client-config` keeps its response DTO.

#### Scenario: Generated client widens target

- **WHEN** `npm run openapi` and `npm run openapi:check` are run after this change
- **THEN** both pass, `OnboardingHintDto.target` in the generated models is typed `string`, and `OnboardingHintTarget` is still exported with every built-in value

### Requirement: The chat app resolves only targets it knows

`resolveOnboardingTarget` (`apps/chat/src/components/OnboardingHints/onboarding-targets.ts`) SHALL accept any `string` target and SHALL return `null` for a string that is not an own key of the resolver map, including inherited object keys such as `constructor`, `toString` or `__proto__`. `OnboardingHints` (`apps/chat/src/components/OnboardingHints/OnboardingHints.tsx`) SHALL pass the target through without casting it to `OnboardingHintTarget`. A hint whose target resolves to `null` SHALL behave like a hint whose element is not on screen: it is not shown and it does not block the other hints of the page; the seen-id rules are unchanged. The anchor view (`?onboarding-anchors`) SHALL keep listing the built-in anchors only. No new memoisation is required; the existing `useCallback` around the resolver stays.

The host that owns an extra target (a custom chat application) SHALL resolve it with its own resolver passed to `OnboardingHints` from `@epam/ai-dial-onboarding-tour`; the lib takes targets as plain strings and needs no change.

**Accessibility:** unchanged; the tour's dialog, focus and keyboard behaviour (`onboarding-tour-interaction`) apply as before.

#### Scenario: Unknown target resolves to nothing

- **WHEN** `resolveOnboardingTarget` is called with `models`
- **THEN** it returns `null`

#### Scenario: Prototype keys resolve to nothing

- **WHEN** `resolveOnboardingTarget` is called with `constructor`, `toString` or `__proto__`
- **THEN** it returns `null` and calls no function

#### Scenario: Other hints still show

- **WHEN** the home page receives hints targeting `models` and then `new-chat`, and the new-chat control is on screen
- **THEN** the tour shows the `new-chat` hint as its only step

#### Scenario: The project-file search is a built-in anchor

- **WHEN** the project view renders its Details file tree and receives an unseen hint targeting `project-context-search` for the Projects page
- **THEN** the target resolves to the search named by `projects.view.projectFilesSearch` ("Search project files")
- **AND** the configured hint can be shown over that search
