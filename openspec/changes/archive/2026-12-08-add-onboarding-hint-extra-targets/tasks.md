Slicing strategy: **contract-first, then vertical**. Slice 1 fixes the OpenAPI contract (`target`
becomes `string`, the enum stays exported) and makes the chat app safe for any string target, so
the regenerated client never breaks a build. Slice 2 adds the variable and the accepted-target rule
end to end in chat-api. Slice 3 updates docs. Each slice ends green on its own.

## 1. Contract: string target, safe chat resolver

- [x] 1.1 In `apps/chat-api/src/app-config/dto/onboarding-hint.dto.ts`, declare `target` as `string` with `@ApiProperty({ type: String, … })` (no `enum`/`enumName`); describe it as a built-in anchor (`OnboardingHintTarget`) or a deployment-defined extra target that a client skips when it cannot resolve it; keep `example: OnboardingHintTarget.NewChat`.
  - Verification: `npm run test:file -- apps/chat-api/src/app-config/tests/onboarding-hints.normalizer.spec.ts` (normalizer return type still compiles).
- [x] 1.2 In `apps/chat-api/src/openapi/openapi.config.ts`, add a post-processing step next to `applyUnionSchemas` in `createOpenApiDocument` that registers `components.schemas.OnboardingHintTarget` (`type: string`, `enum: Object.values(OnboardingHintTarget)`), and cover it in `apps/chat-api/src/openapi/tests/openapi.config.spec.ts` (the schema exists, its enum equals the enum values in declaration order, and `OnboardingHintDto.target` has `type: string` and no `enum`).
  - Verification: `npm run test:file -- apps/chat-api/src/openapi/tests/openapi.config.spec.ts`.
- [x] 1.3 Run `npm run openapi` and `npm run openapi:check`; confirm in `libs/chat-api-client/src/generated/src/models/index.ts` that `OnboardingHintDto.target` is `string` and `OnboardingHintTarget` is still exported with every value. If the generator drops the unreferenced schema, switch 1.1/1.2 to the `anyOf` fallback from design Decision 5. Build and lint `chat-api-client` through Nx. Never hand-edit generated files.
  - Verification: `npm exec nx build chat-api-client` and `npm exec nx lint chat-api-client`.
- [x] 1.4 In `apps/chat/src/components/OnboardingHints/onboarding-targets.ts`, change `resolveOnboardingTarget` to take `target: string` and return `null` unless `Object.hasOwn` of the resolver map holds it; keep `buildResolvers` typed `Record<OnboardingHintTarget, AnchorResolver>`.
- [x] 1.5 In `apps/chat/src/components/OnboardingHints/OnboardingHints.tsx`, pass the target to `resolveOnboardingTarget` without the `as OnboardingHintTarget` cast and replace the "closed list" comment with one sentence on unknown targets resolving to `null`; keep the existing `useCallback`.
- [x] 1.6 Tests in `apps/chat/src/components/OnboardingHints/tests/onboarding-targets.spec.tsx`: an unknown target (`models`) and prototype keys (`constructor`, `toString`, `__proto__`) resolve to `null`. In `apps/chat/src/components/OnboardingHints/tests/OnboardingHints.spec.tsx`: with hints targeting `models` then `new-chat`, the tour shows the new-chat hint (query the dialog by role and its title).
  - Verification: `npm run test:file -- apps/chat/src/components/OnboardingHints/tests/onboarding-targets.spec.tsx` and `npm run test:file -- apps/chat/src/components/OnboardingHints/tests/OnboardingHints.spec.tsx`.
- [x] 1.7 Slice check: `npm run verify:changed`.

## 2. chat-api: ONBOARDING_HINT_EXTRA_TARGETS end to end

- [x] 2.1 In `apps/chat-api/src/config/env/client-ui.env.ts`, add `ONBOARDING_HINT_EXTRA_TARGETS?: string[]` following the `CLIENT_CONFIG_APP_IDS` pattern: a `@Transform` that parses a JSON array, trims and de-duplicates string entries, maps unset/blank to `[]` and leaves anything unparsable or non-array in a shape `@IsArray` rejects; then `@IsArray`, `@ArrayMaxSize(100)`, `@IsString({ each: true })`, `@MaxLength(64, { each: true })`, `@Matches(/^[a-z0-9]+(-[a-z0-9]+)*$/, { each: true })`, each message naming the variable. Put the pattern and the caps in named constants. Add the variable to the snapshot in `apps/chat-api/src/config/tests/environment-composition.spec.ts`.
- [x] 2.2 Env validation tests, in a new `apps/chat-api/src/config/tests/onboarding-hint-extra-targets-environment.spec.ts` modeled on `catalog-creation-environment.spec.ts`: unset/blank/`[]` → `[]`; a valid list with repeats and a built-in name → de-duplicated list; `["#models"]`, `["Models"]`, `["models search"]`, `["-models"]`, a 65-character name, 101 names, `models,models-search` and `{"a":1}` each fail with a message naming `ONBOARDING_HINT_EXTRA_TARGETS`.
  - Verification: `npm run test:file -- apps/chat-api/src/config/tests/onboarding-hint-extra-targets-environment.spec.ts` and `npm run test:file -- apps/chat-api/src/config/tests/environment-composition.spec.ts`.
- [x] 2.3 In `apps/chat-api/src/app-config/onboarding-hints.normalizer.ts`, add a third parameter `extraTargets: ReadonlySet<string>` (default an empty set); accept a string target in `OnboardingHintTarget` values or in `extraTargets`; keep the drop warning's shape and list built-in values followed by the extra ones.
- [x] 2.4 Normalizer tests in `apps/chat-api/src/app-config/tests/onboarding-hints.normalizer.spec.ts`: an extra target is kept unchanged; a built-in target still works with an extra set; a typo (`modles`) is dropped with a warning naming the hint id; an extra target with an empty set is dropped; id, title and pages rules are unchanged with a non-empty set.
  - Verification: `npm run test:file -- apps/chat-api/src/app-config/tests/onboarding-hints.normalizer.spec.ts`.
- [x] 2.5 In `apps/chat-api/src/app-config/client-config.mapper.ts`, add `onboardingHintExtraTargets: ReadonlySet<string>` to `ClientConfigMappingInput` and pass it from the `onboarding.hints` mapping to `normalizeOnboardingHints`. In `apps/chat-api/src/app-config/app-config.service.ts`, build the set once in the constructor from `ONBOARDING_HINT_EXTRA_TARGETS` (next to `catalogCreationPolicy`) and supply it wherever the service builds the mapping input. Update every other construction of `ClientConfigMappingInput` (tests and fixtures) the compiler points at.
- [x] 2.6 Service tests in `apps/chat-api/src/app-config/tests/app-config.service.client-config.spec.ts` (fixtures in `app-config-service.fixtures.ts`): with `ONBOARDING_HINT_EXTRA_TARGETS` `["models"]` a hint targeting `models` is in `onboardingHints`; without it the hint is dropped; the response has no field listing the extra targets. In `apps/chat-api/src/app-config/tests/client-config.mapper.spec.ts`, keep the registry/mapping sync test green.
  - Verification: `npm run test:file -- apps/chat-api/src/app-config/tests/app-config.service.client-config.spec.ts` and `npm run test:file -- apps/chat-api/src/app-config/tests/client-config.mapper.spec.ts`.
- [x] 2.7 Slice check: `npm run verify:changed`.

## 3. Docs

- [x] 3.1 `apps/chat-api/README.md`: add an `ONBOARDING_HINT_EXTRA_TARGETS` row (format, pattern, caps, fail-fast on invalid, server-only, takes effect on restart, accepted together with the built-in anchors, Config Studio does not accept extra targets); in the `ONBOARDING_HINTS` row, say `target` is a built-in anchor or an extra target, and note that the generated client types `OnboardingHintDto.target` as `string`.
- [x] 3.2 `apps/chat-api/.env.template`: a commented `ONBOARDING_HINT_EXTRA_TARGETS` example next to `ONBOARDING_HINTS`, with a custom-application hint that uses an extra target.
- [x] 3.3 `scripts/generate-onboarding-anchors.mjs`: update the intro so it says chat-api accepts these anchors plus the deployment's `ONBOARDING_HINT_EXTRA_TARGETS`, which only a custom chat application that resolves them can show; run `npm run docs:onboarding-anchors` to regenerate `docs/onboarding-anchors.md`.
- [x] 3.4 `docs/managed-config-schema.md` ("The onboarding tour") and the `onboarding.hints` description in `apps/chat-api/src/app-config/config-registry/config-registry.constants.ts`: the managed `target` enum stays the built-in anchors; extra targets are environment-only. Do not change `ONBOARDING_HINTS_SCHEMA` or the schema version.
- [x] 3.5 `.claude/rules/onboarding-anchors.md`: replace "chat-api accepts only enum members" with the built-in-plus-extra rule and the kebab-case guarantee that keeps selectors out of config.
- [x] 3.6 `npm run validate:docs` and `npm run validate:specs`.

## 4. Close

- [x] 4.1 `npm run verify:full`.
