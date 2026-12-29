# Design

## Context

See proposal.md for motivation. The flag is read in one place in the app and turned into a prop chain:

- `ConversationView` reads `useFeatureFlag('inlineHtmlWidgets')` and passes `isInlineHtmlWidgetsEnabled` to `ConversationMessageItem`, which passes it as `isFeatureOn` to `useInlineHtmlWidgets`. The hook already keeps its other gates (`canOpenInCanvas`, not streaming, assistant role) in one `isEnabled` expression.
- In `chat-api` the flag is an env field on the client-UI env class, a `features.inlineHtmlWidgets` registry entry (client-visible, local-only for security policy) and a `FeatureKey` member. A characterization spec compares every `FeatureKey` to the registry, so the three must go together.
- `libs/*` never read the flag (`partitionInlineHtmlWidgets` takes no flag), so no lib or its README changes.
- The env validation (`apps/chat-api/src/config/validation.ts`) uses `plainToInstance` plus `validateSync` without `whitelist` or `forbidUnknownValues`, so a leftover `INLINE_HTML_WIDGETS_ENABLED` in an operator's environment is ignored, not a boot failure.

## Goals / Non-Goals

**Goals:**

- Inline widgets render for every deployment, gated only by the message-level conditions.
- The flag name, env var and registry key appear nowhere in the repo outside `openspec/changes/archive` and this change's own text.

**Non-Goals:**

- No new setting to disable widgets; no change to the sandbox, CSP or widget UI.

## Decisions

1. **Remove the parameter, not default it to `true`.** `isFeatureOn` and `isInlineHtmlWidgetsEnabled` are deleted along the whole chain, and `isEnabled` in `useInlineHtmlWidgets` becomes `canOpenInCanvas && !isStreaming && role === MessageRole.Assistant`. A default-true prop would leave a dead switch that tests keep exercising. Alternative rejected: keep the prop for hosts that embed the message item; there is no other caller (only `ConversationView`).
2. **Delete the registry entry, env field and enum member in one slice.** The registry/enum characterization specs fail if only one side is removed, so they prove nothing is left behind. Fixtures that list the key (`env-resolution.fixtures.ts`) and the env snapshot (`environment-composition.spec.ts`) are updated in the same slice.
3. **A unit test replaces the "flag off" scenarios.** The two "flag off" cases in `useInlineHtmlWidgets.spec.ts` and `ConversationMessageItem.inline-html.spec.tsx` are deleted; the remaining gates already have cases (streaming, user role, no canvas). Add a case only if one of those gates has none.
4. **Spec deltas.** The main specs name the flag as a requirement, so the change carries deltas. The tray-exclusion requirement is renamed (REMOVED + ADDED) because its old text and scenario names the flag and the archive check refuses to drop a scenario inside a MODIFIED block.
5. **Leftover env var needs no code.** Validation ignores unknown variables (see Context), so no warning or deprecation shim is added. Operators are told in the PR text to drop it.
6. **Docs.** `docs/inline-html-widgets.md` loses the operator paragraph (it is the contract for agent authors; the remaining text says the widget renders when the attachment qualifies). `docs/architecture.md` drops "behind the off-by-default flag". `docs/README.md` row drops the flag name. `apps/chat-api/README.md` loses the variable row and `.env.template` the commented line. `npm run validate:docs` and `npm run validate:specs` must pass.

## Risks / Trade-offs

- [No operator kill switch; a widget with an endless loop freezes the tab] → Accepted by the team. The mitigation is the existing isolation (opaque origin, canvas CSP, no network); a separate-origin frame stays the later option noted in the original design.
- [Existing messages with a `dial-inline` attachment change from a tile to a widget] → The marker is specific and was opt-in by agent authors, so only agents written for this feature are affected.
- [Environments keep the dead variable] → Harmless (ignored); cleanup belongs to the env-config owners, outside this repository.
- [Missed reference] → Final `git grep` for `INLINE_HTML_WIDGETS|features\.inlineHtmlWidgets|'inlineHtmlWidgets'|isInlineHtmlWidgetsEnabled|isFeatureOn` over `apps libs docs scripts tools .github` must return nothing; `openspec/specs` is checked after archive. The local variable `inlineHtmlWidgets` in `ConversationMessageItem.tsx` and the names `useInlineHtmlWidgets`, `partitionInlineHtmlWidgets`, `resolveInlineHtmlWidgetText` stay.

## Migration Plan

Single PR to `development`. Rollback is a revert; the flag returns off by default. No data migration.
