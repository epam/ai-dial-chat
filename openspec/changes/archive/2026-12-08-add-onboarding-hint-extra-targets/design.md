## Context

The onboarding tour is configured with `ONBOARDING_HINTS` (registry key `onboarding.hints`, also
manageable through Config Studio). chat-api normalizes it in `normalizeOnboardingHints`
(`apps/chat-api/src/app-config/onboarding-hints.normalizer.ts`): a hint survives only when its
`target` is an `OnboardingHintTarget` value. The enum is the anchor list of this repository's chat
UI; `apps/chat` maps every member to a resolver (`buildResolvers` in
`apps/chat/src/components/OnboardingHints/onboarding-targets.ts`) and `docs/onboarding-anchors.md`
is generated from it.

Custom chat applications read the same `/api/v1/client-config` and render the tour with
`OnboardingHints` from `@epam/ai-dial-onboarding-tour`, passing their own
`resolveOnboardingTarget`. They have screens and elements the enum does not name, so today they
cannot use `ONBOARDING_HINTS` for them and fall back to `CUSTOM_CLIENT_VARIABLES`, which the BFF
never validates.

Constraints that shape the design:

- The closed list exists for two reasons that must survive: a typo in a target is logged instead
  of silently doing nothing, and config can never carry a CSS selector.
- Env admission for `ONBOARDING_HINTS` is fail-open; the normalizer must stay a pure function that
  reads no environment (`config-registry-and-env-provider`, "Environment admission, capability and
  policy are separate from shared normalization").
- The managed schema (`ONBOARDING_HINTS_SCHEMA` in
  `apps/chat-api/src/app-config/config-registry/config-registry.constants.ts`) is a versioned,
  deployment-independent artifact whose `target` enum must equal the `OnboardingHintTarget` values
  (`managed-config-contract`).
- `apps/chat` imports `OnboardingHintTarget` from the generated client and keys its resolver map
  by it.

## Goals / Non-Goals

**Goals:**

- A deployment can add target names that chat-api accepts, without re-listing the built-ins and
  without losing typo warnings.
- New built-in anchors reach every deployment on upgrade with no config change.
- The generated client keeps the built-in enum; the chat app stays safe for any string target.

**Non-Goals:**

- Extra targets in Config Studio, forbidding built-in targets, new built-in anchors, changes to
  `libs/onboarding-tour`, changes to `CUSTOM_CLIENT_VARIABLES`.

## Decisions

### 1. Extend the list, do not replace it

`ONBOARDING_HINT_EXTRA_TARGETS` adds names to the built-in set; the accepted set is the union.

- *Replace* (`ONBOARDING_HINT_TARGETS` overrides the enum) would force each deployment to list
  every built-in target it uses and to edit config whenever the chat adds an anchor. Its only gain,
  forbidding a built-in target, has no use case. Rejected.
- *Accept any string* removes typo detection for everyone. Rejected.

### 2. Server-only, startup-normalized, not a registry key

The variable is declared in `ClientUiEnv` (`apps/chat-api/src/config/env/client-ui.env.ts`) and
normalized once in the `AppConfigService` constructor into a `ReadonlySet<string>`, next to
`catalogCreationPolicy` (same pattern as `CATALOG_CREATION_ROLES`).

- A *client-visible registry key* would have to be mapped into `ClientConfigDto`
  ("Client-visible registry keys stay in sync with the client-config mapping") and would ship an
  operator-only list to the browser for no reason.
- A *server-visible registry key* resolved per request would go through the provider chain and the
  managed layer for a value that is deployment topology, not tour content, and would re-run its
  validation on every request. The constructor path validates once.

Rejected both; the list is a deployment fact fixed for the process lifetime.

### 3. Validate the variable at boot and fail fast

The env class parses the JSON array with a `@Transform` (trim, de-duplicate), then validates with
`@IsArray`, `@ArrayMaxSize(100)`, `@MaxLength(64, { each: true })` and
`@Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/, { each: true })`, every message naming the variable — the
`CLIENT_CONFIG_APP_IDS` pattern in the same file. Unparsable JSON is turned into a value the
validators reject (for example, keep the raw string so `@IsArray` fails), never into `[]`.

- *Fail-open like `ONBOARDING_HINTS`* was considered: a broken hint should not take down
  `/api/v1/client-config`. But this variable is a short, operator-owned allowlist; silently
  treating a malformed value as `[]` would drop every hint that relies on it with a per-hint
  warning that points at the hint, not at the real cause. Startup validation names the cause, and
  `apps/chat-api/AGENTS.md` asks for env validated at boot. Hints themselves stay fail-open.
- The kebab-case pattern keeps the guarantee that config never carries a selector (`#`, `.`, `[`,
  spaces, upper case are impossible) and matches every built-in value, so a built-in name repeated
  in the list is valid.

### 4. Pass the set to the normalizer through the mapping input

`normalizeOnboardingHints(value, warn, extraTargets)` takes the set as a parameter (default
empty). `ClientConfigMappingInput` (`apps/chat-api/src/app-config/client-config.mapper.ts`) gains
`onboardingHintExtraTargets: ReadonlySet<string>`, filled by `AppConfigService` the way it fills
`appVersion`; the `onboarding.hints` mapping passes it on. The normalizer stays pure, and the same
rule applies to an environment or a managed value.

- *A closure-built normalizer per service instance* would make `CLIENT_CONFIG_MAPPINGS` non-static.
  Rejected for a one-field input extension.

The drop warning keeps its shape (`Ignoring onboarding hint "<id>": target must be one of …`) and
lists the built-in values followed by the extra ones, so an operator sees what is accepted.

### 5. OpenAPI: `target` is a string, the enum stays a component

`OnboardingHintDto.target` becomes `@ApiProperty({ type: String, description, example })` and the
TS type `string`. Because no DTO references `OnboardingHintTarget` any more, the enum is registered
explicitly as a component schema of the document, so the generated client keeps exporting it and
`apps/chat` keeps keying its resolvers by it. Preferred place: one more post-processing step in
`createOpenApiDocument` (`apps/chat-api/src/openapi/openapi.config.ts`), next to
`applyUnionSchemas`, that adds `components.schemas.OnboardingHintTarget` (`type: string`,
`enum: Object.values(OnboardingHintTarget)`), covered in
`apps/chat-api/src/openapi/tests/openapi.config.spec.ts`.

- *`anyOf: [$ref OnboardingHintTarget, string]` on the property* documents the intent, but
  typescript-fetch output for an `anyOf` of an enum and a string is an extra wrapper model and
  collapses to `string` anyway. Kept as the fallback only if the explicit component is not emitted
  by the generator.
- *`oneOf`* is invalid: a built-in value matches both branches.
- *Copy the enum into `apps/chat`* would duplicate chat-api's list and drift
  (`.claude/rules/apps.md`, "Use the generated client's enums"). Rejected.

No endpoint, operationId or SDK method changes. Authorization is unchanged: `GET
/api/v1/client-config` keeps its current guards.

### 6. The chat app treats an unknown target as "not on screen"

`resolveOnboardingTarget(target: string, …)` checks `Object.hasOwn(resolvers, target)` before
calling, so an extra target — or a prototype key such as `constructor` — returns `null`. Without the
guard, a string target `constructor` would call `Object` and return a non-element. `OnboardingHints`
drops the `as OnboardingHintTarget` cast and its "closed list" comment. The lib already treats
`null` as "element not on screen", so no lib change is needed and the lib stays unaware of any
host's anchors (`AGENTS.md`, "Library isolation").

### 7. Config Studio keeps the built-in enum

`ONBOARDING_HINTS_SCHEMA` and the managed schema version are untouched. A deployment that needs
extra targets uses `ONBOARDING_HINTS`, which wins over a managed value. `docs/managed-config-schema.md`
and the `onboarding.hints` registry description say so.

## Risks / Trade-offs

- [The generated `OnboardingHintDto.target` widens to `string`; an external TypeScript consumer that
  switched over the enum loses exhaustiveness] → Note it in the chat-api README and the change's PR
  description; the enum is still exported for narrowing.
- [The generator might not emit an unreferenced component schema] → `npm run openapi:check` and a
  type check of `apps/chat` fail immediately; fall back to the `anyOf` form (Decision 5).
- [A typo in `ONBOARDING_HINT_EXTRA_TARGETS` itself (`modles` listed as an extra) whitelists the
  typo] → Accepted; the hint then reaches the client, whose resolver finds nothing and skips it.
  The list is short and reviewed with the hints that use it.
- [Fail-fast boot on a malformed list blocks a rollout] → The message names the variable;
  unset/`[]` is always valid, so removing the variable recovers.
- [Extra targets in a managed payload] → Impossible through Config Studio (schema enum); if a
  payload carried one, the normalizer would accept it exactly like an environment value.

## Migration Plan

1. Ship chat-api and the chat app together (regenerated client).
2. Deployments with no extra targets change nothing.
3. A custom chat application lists its own target names in `ONBOARDING_HINT_EXTRA_TARGETS`, moves
   its hints into `ONBOARDING_HINTS`, and removes the tour from `CUSTOM_CLIENT_VARIABLES` once its
   client reads `onboardingHints`.
4. Rollback: revert and unset the variable. Hints with extra targets are dropped with a warning; no
   stored data changes (seen ids live in each browser's `localStorage` and are keyed by hint id).

## Open Questions

- None blocking. Caps (100 entries, 64 characters) are a proposal default; raise them if a real
  deployment needs more.
