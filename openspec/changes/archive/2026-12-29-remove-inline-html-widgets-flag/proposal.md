# Proposal

## Why

Inline HTML widgets (`text/html;profile=dial-inline`) shipped behind the off-by-default `INLINE_HTML_WIDGETS_ENABLED` flag (`features.inlineHtmlWidgets`). The team decided the feature should be always on, so the flag is dead weight: a second environment variable operators must set before an agent's widget shows up, and a gate in four layers of code, tests and docs.

## What Changes

- Remove the `INLINE_HTML_WIDGETS_ENABLED` environment variable and the `features.inlineHtmlWidgets` config-registry entry, with the `FeatureKey.InlineHtmlWidgets` member. The client config no longer carries the key.
- Remove the flag read from `apps/chat` (`useFeatureFlag('inlineHtmlWidgets')` in `ConversationView`), the `isInlineHtmlWidgetsEnabled` prop of `ConversationMessageItem` and the `isFeatureOn` parameter of `useInlineHtmlWidgets`. The remaining gates stay: assistant role, finished (not streaming) message, host can open the canvas.
- **BREAKING (behavior):** every deployment now renders `text/html;profile=dial-inline` attachments inline, with no operator kill switch. Before, such an attachment showed as an ordinary `text/html` tile unless the flag was set. The accepted trade-off is the existing isolation: opaque-origin sandbox, the canvas CSP, no sanitizer; a script that loops forever can freeze the tab (known limitation, unchanged).
- Remove the flag from `.env.template`, `apps/chat-api/README.md`, `docs/inline-html-widgets.md`, `docs/architecture.md`, `docs/README.md`, and from every test and fixture that mentions it. No mention of the flag is left in code, docs or main specs.

### Non-goals

- No change to widget rendering, the sandbox, the CSP, height rules, labels or the `dial-inline` marker.
- No replacement switch (no per-role, per-deployment or managed-config setting).
- No change to the unrelated `ALLOW_VISUALIZER_SEND_MESSAGES` flag.

### Alternatives considered

- Keep the flag but default it to `true`: rejected, the team wants no operator switch and no trace of the flag.
- Keep a managed-config kill switch: rejected for the same reason; the cost is accepted in the team decision.

### Rollback / backward compatibility

Revert the change commit; the flag returns off by default. An operator who still sets `INLINE_HTML_WIDGETS_ENABLED` after this change gets no effect from it (unknown variables are not part of the validated env classes, see design). No stored data is touched.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `inline-html-widgets`: remove the "behind an off-by-default feature flag" requirement; the widget renders whenever the message gate holds; the agent contract no longer says the operator must set the variable.
- `attachment-response-display`: the tile exclusion no longer depends on the feature being on; remove the "Feature off keeps the tile" scenario.
- `feature-flags-service`: remove `InlineHtmlWidgets` from the `FeatureKey` enum list.

## Impact

- `apps/chat-api`: `config/env/client-ui.env.ts`, `app-config/config-registry/config-registry.constants.ts`, `app-config/feature-flags/feature-key.enum.ts`, `.env.template`, `README.md`, and the specs `environment-composition`, `validation`, `app-config.service.client-config`, `app-config.service.client-config-caching`, `config-registry/env-resolution-characterization`, `config-registry/env-resolution.fixtures`, `config-registry/config-registry.constants`.
- `apps/chat`: `ConversationView.tsx`, `ConversationMessageItem.tsx`, `hooks/conversation/useInlineHtmlWidgets.ts` and the specs `useInlineHtmlWidgets.spec.ts`, `ConversationMessageItem.inline-html.spec.tsx`.
- Docs: `docs/inline-html-widgets.md`, `docs/architecture.md`, `docs/README.md`.
- Libs: none (`libs/*` never read the flag; isolation is unchanged).
- i18n: no new or removed user-visible strings. RTL, accessibility and loading skeletons: no UI change.
- Operators: deployments that set the variable should drop it from their environment config.
