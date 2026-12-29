# Tasks

Slicing strategy: vertical by layer, backend first (the app slice does not depend on it, but removing the registry key first lets the characterization specs prove the key is gone). Read `apps/chat-api/AGENTS.md` before group 1.

## 1. chat-api: remove the env var, registry key and feature key

- [ ] 1.1 Delete the `INLINE_HTML_WIDGETS_ENABLED` field from `apps/chat-api/src/config/env/client-ui.env.ts`, the `features.inlineHtmlWidgets` entry from `apps/chat-api/src/app-config/config-registry/config-registry.constants.ts` and `InlineHtmlWidgets` from `apps/chat-api/src/app-config/feature-flags/feature-key.enum.ts`. Verification: `npm exec nx build chat-api` compiles once the specs in 1.2 are updated.
- [ ] 1.2 Remove the flag from the chat-api specs and fixtures: `config/tests/environment-composition.spec.ts`, `config/tests/validation.spec.ts`, `app-config/tests/app-config.service.client-config.spec.ts`, `app-config/tests/app-config.service.client-config-caching.spec.ts`, `app-config/tests/config-registry/env-resolution-characterization.spec.ts`, `app-config/tests/config-registry/env-resolution.fixtures.ts`, `app-config/tests/config-registry/config-registry.constants.spec.ts`. Verification: `npm run test:file -- apps/chat-api/src/config/tests/environment-composition.spec.ts`, then the same command for each of the other six files; all pass, and the registry/`FeatureKey` comparison spec passes.
- [ ] 1.3 Remove the `INLINE_HTML_WIDGETS_ENABLED` row from `apps/chat-api/README.md` and the commented line from `apps/chat-api/.env.template`. Verification: `grep -rn INLINE_HTML_WIDGETS apps/chat-api` prints nothing.

## 2. apps/chat: drop the flag read and the prop chain

- [ ] 2.1 Remove `useFeatureFlag('inlineHtmlWidgets')` and the `isInlineHtmlWidgetsEnabled` prop pass in `apps/chat/src/components/ConversationView/ConversationView.tsx`; remove the prop, its JSDoc and its default from `ConversationMessageItem.tsx`; remove `isFeatureOn` (parameter, interface field, JSDoc, `isEnabled` term) from `apps/chat/src/hooks/conversation/useInlineHtmlWidgets.ts` and update its JSDoc. Keep the remaining gates. Verification: `npm exec nx typecheck chat` has no error in these files (specs fixed in 2.2).
- [ ] 2.2 Update `apps/chat/src/hooks/conversation/tests/useInlineHtmlWidgets.spec.ts` (drop the `isFeatureOn` option and the "feature off" case; keep streaming, user-role and no-canvas cases) and `apps/chat/src/components/ConversationView/tests/ConversationMessageItem.inline-html.spec.tsx` (drop the `isInlineHtmlWidgetsEnabled` argument and the disabled case). Verification: `npm run test:file -- apps/chat/src/hooks/conversation/tests/useInlineHtmlWidgets.spec.ts` and `npm run test:file -- apps/chat/src/components/ConversationView/tests/ConversationMessageItem.inline-html.spec.tsx` pass; add a case only if a remaining gate has none.
- [ ] 2.3 Architecture guard: `libs/*` is untouched. Verification: `git diff --stat origin/development -- libs` is empty and `grep -rniE "INLINE_HTML_WIDGETS|inlineHtmlWidgets" libs` prints nothing.

## 3. Docs and specs

- [ ] 3.1 Edit `docs/inline-html-widgets.md` (remove the operator-must-set-the-variable paragraph and the flag mention near the end, describe `ConversationView` without the flag read), `docs/architecture.md` (the inline HTML widgets paragraph) and the `docs/README.md` index row. Verification: `npm run validate:docs` passes and `grep -rniE "INLINE_HTML_WIDGETS|inlineHtmlWidgets" docs` prints nothing except function names that do not carry the flag.
- [ ] 3.2 Confirm the delta specs in `openspec/changes/remove-inline-html-widgets-flag/specs/` match the final code. Verification: `openspec validate remove-inline-html-widgets-flag --strict` passes and `npm run validate:specs` passes.

## 4. Integration

- [ ] 4.1 Run `npm run verify:changed`, then `npm run verify:full` once. Verification: both exit 0.
- [ ] 4.2 Final trace check: `grep -rniE "INLINE_HTML_WIDGETS|features\.inlineHtmlWidgets|isInlineHtmlWidgetsEnabled|isFeatureOn" apps libs docs openspec/specs scripts tools .github` prints nothing (identifiers such as `partitionInlineHtmlWidgets` and `useInlineHtmlWidgets` are expected and not matched by this pattern). Verification: the command output is empty.
