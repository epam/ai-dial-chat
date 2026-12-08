## Why

`ONBOARDING_HINTS` accepts a hint only when its `target` is an `OnboardingHintTarget` member
(`apps/chat-api/src/app-config/onboarding-hints.normalizer.ts:10`, `:92`). That closed list names
the anchors of this repository's chat UI only. A custom chat application that reads the same
`/api/v1/client-config` and renders its own screens cannot point a hint at its own elements: every
such hint is dropped with a warning. Operators work around it by putting the tour into
`CUSTOM_CLIENT_VARIABLES` (an opaque object the BFF never interprets), which loses the server-side
validation — id allowlist, duplicate ids, blank titles, unknown pages, typo warnings — and leaves
two variables for one feature.

## What Changes

- New optional, server-only environment variable `ONBOARDING_HINT_EXTRA_TARGETS`: a JSON array of
  extra target names a deployment accepts in `ONBOARDING_HINTS`, in addition to the built-in
  `OnboardingHintTarget` values. Example: `ONBOARDING_HINT_EXTRA_TARGETS='["models","models-search"]'`.
- chat-api accepts a hint's `target` when it is a built-in target **or** an extra target. Unset,
  blank or `[]` behaves exactly as today. Repeats and names that duplicate a built-in target are
  harmless. A hint whose target is in neither list is still dropped with a warning, so a typo such
  as `modles` is still caught.
- Each extra name must be a lowercase kebab-case token (`^[a-z0-9]+(-[a-z0-9]+)*$`, at most 64
  characters, at most 100 entries). Config still can never carry a CSS selector. An invalid value
  fails startup and names the variable.
- OpenAPI: `OnboardingHintDto.target` becomes a plain `string`, because the accepted set now
  depends on the deployment. `OnboardingHintTarget` stays the source of the built-in values for
  server validation and stays a schema of the OpenAPI document, so the generated client keeps
  exporting it.
- The chat app resolves only the built-in targets. A target it has no resolver for resolves to
  "no element" (an own-property lookup, never a prototype key), so that hint never shows in this
  app, as with any element that is not on screen. The host that owns the extra target resolves it.
- Not changed: the Config Studio schema of `onboarding.hints` keeps its closed `target` enum (see
  Non-goals); `onboardingEnabled` still decides whether the tour is shown; `CUSTOM_CLIENT_VARIABLES`
  is untouched.

Alternatives considered: (a) **status quo** — custom apps keep the tour in
`CUSTOM_CLIENT_VARIABLES`; rejected, it duplicates the feature and loses validation. (b) **replace
the list** (`ONBOARDING_HINT_TARGETS` overrides the enum); rejected, every deployment would have to
re-list every built-in target it uses and would miss new built-in anchors on upgrade; it is only
useful for forbidding built-in targets, which nobody needs. (c) **accept any string**; rejected, it
drops typo detection for every deployment. (d) **extend the list** — chosen.

## Non-goals

- Making extra targets publishable through Config Studio. The managed schema is a versioned,
  deployment-independent artifact; its `target` enum stays the built-in list, and a deployment
  that needs extra targets sets `ONBOARDING_HINTS` (which wins over a managed value anyway).
- Resolving extra targets in this repository's chat UI, or adding new built-in anchors.
- Forbidding individual built-in targets.
- Merging or deprecating `CUSTOM_CLIENT_VARIABLES`.

## Capabilities

### New Capabilities

- `onboarding-hint-targets`: which `target` values chat-api accepts in onboarding hints (built-in
  list plus the deployment's `ONBOARDING_HINT_EXTRA_TARGETS`), how the variable is validated, how
  `target` is described in OpenAPI, and how the chat app treats a target it cannot resolve.

### Modified Capabilities

- None. `managed-config-contract` keeps its requirement that the managed `target` enum equals the
  `OnboardingHintTarget` values; this change adds no requirement there.

## Impact

- **chat-api**: `config/env/client-ui.env.ts` (new variable, validated at boot like
  `CLIENT_CONFIG_APP_IDS`, `client-ui.env.ts:117`), `app-config/onboarding-hints.normalizer.ts`
  (accepts an extra-target set), `app-config/client-config.mapper.ts` (`ClientConfigMappingInput`
  carries the set), `app-config/app-config.service.ts` (normalizes the set once in the constructor,
  following `catalogCreationPolicy` at `app-config.service.ts:68`), `dto/onboarding-hint.dto.ts`,
  the OpenAPI document and the regenerated `libs/chat-api-client`.
- **apps/chat**: `components/OnboardingHints/onboarding-targets.ts:622` (`resolveOnboardingTarget`
  takes a `string` and looks up own properties only) and `OnboardingHints.tsx:229` (drop the cast
  and its "closed list" comment).
- **Docs**: `apps/chat-api/README.md`, `apps/chat-api/.env.template`,
  `docs/onboarding-anchors.md` (via `scripts/generate-onboarding-anchors.mjs`),
  `docs/managed-config-schema.md` (managed tour stays built-in only), `.claude/rules/onboarding-anchors.md`.
- **Libs**: no lib code changes. `libs/onboarding-tour` already takes targets as plain strings and a
  host resolver; `libs/chat-api-client` is regenerated only.
- **i18n**: no new user-visible strings (warnings are server logs).
- **Compatibility / rollback**: additive and non-breaking for deployments — unset means today's
  behavior. For TypeScript consumers of the generated client, `OnboardingHintDto.target` widens
  from `OnboardingHintTarget` to `string`; code that relied on the narrow type needs a check or a
  cast (the chat app is updated in this change). Rollback: revert the change and unset the
  variable; hints with extra targets are then dropped with a warning, as today.
