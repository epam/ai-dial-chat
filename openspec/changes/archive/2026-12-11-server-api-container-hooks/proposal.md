## Why

Views in `apps/chat` still call the backend directly: 32 non-test modules under `apps/chat/src/components` and `apps/chat/src/pages` import runtime values from `apps/chat/src/server-api` (about 12k lines; the largest are `ScheduledTaskDetailPage.tsx`, `AppEditorIframe.tsx`, `SkillEditor.tsx`, `Conversation.tsx`, `NewConversationComposer.tsx`). This is Phase 3.4 of the frontend refactoring plan ("container hooks own the API calls"). Three things make it worth doing now:

- the app already has the target layer: 41 hooks under `apps/chat/src/hooks/<domain>/` call `server-api`, for example `apps/chat/src/hooks/scheduled-tasks/useScheduledTaskRuns.ts`;
- F12, F13 and F20 left their last API calls in the view on purpose and deferred them to this item;
- nothing prevents a new view from adding one more import.

## What Changes

- **Move the API calls out of the views.** Each of the 31 views on `development` stops importing runtime values from `server-api`. The calls move into app hooks under `apps/chat/src/hooks/<domain>/`, existing ones or new ones. The 32nd module, `CatalogView.tsx`, is cleaned up by `split-catalog-view-publishing` (PR #10270).
- **Two kinds of move.**
  - **Binding hooks.** When a view only hands a configured client or a `server-api` function to a `@epam/ai-dial-chat-hooks` hook, an app hook binds the client and the view calls that hook instead. This applies to `shareApi`, `filesApi`, `rateApi`, `conversationsApi`, `externalServicesApi`, `offlineCredentialsApi`, `dialFilesApiAdapter`, `getUserUsage` and `getDeploymentUsage`.
  - **Controller hooks.** When a view loads data or runs mutations itself, that sequence moves into a controller hook.
- **Non-view modules under `pages/`.**
  - The three `ApplicationEditor` definitions keep their registry role. Their persistence functions (`createApplication`, `updateApplication`, `getDeploymentDetails` calls) move to `apps/chat/src/hooks/application-editor/`.
  - `application-schema-request.ts` and `useDialFileManagerHostOptions.ts` move there and to `hooks/files/`.
- **Add a lint ratchet.** `eslint.config.mjs` reports any runtime-value import of `server-api` from `apps/chat/src/components/**` and `apps/chat/src/pages/**`. `import type` stays allowed.
  - Specs and tests are exempt.
  - Files not migrated yet are listed in the rule's `ignores`, and each slice removes its own entries. The list is empty at the end, apart from `CatalogView.tsx` if #10270 has not merged yet.
  - `tools/module-boundaries.spec.mjs` proves the rule.
- **Contexts keep their calls.** `apps/chat/src/context/**` is the provider layer that `AGENTS.md` counts as the application edge.
- **Update the docs.** `docs/architecture.md` (the layout tree and module-boundary rules) and `.claude/rules/apps.md` gain the layering rule.
- No behaviour, string, route or public-API change. Not breaking.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `frontend-code-conventions`: adds the requirement that `apps/chat` views do not import runtime values from `server-api`, enforced by lint.

## Impact

- **Code:** 31 modules in `apps/chat/src/components` and `apps/chat/src/pages`, plus new or extended hooks in `apps/chat/src/hooks/{sharing,conversation,usage,auth,skills,toolsets,publish,scheduled-tasks,prompts,application-editor,files,externalServices}`. Libraries are not touched; every client is still built in `apps/chat/src/server-api/api-client.ts` and passed into `chat-hooks` as a parameter.
- **Tests:**
  - Page specs keep mocking `server-api` modules. A hook importing the same module sees the same mock, so they stay valid as characterization tests.
  - Each new controller hook gets a hook spec.
  - Full `apps/chat` test totals must match the baseline by test name, plus the new tests.
- **Lint and docs:** `eslint.config.mjs`, `tools/module-boundaries.spec.mjs`, `docs/architecture.md`, `.claude/rules/apps.md`.
- **i18n:** no new user-visible strings.
- **Loading skeletons:** none added or changed. Loading state moves into hooks unchanged, and the views keep rendering the same skeletons from the same flags.

## Problem

`server-api` calls are spread between views and hooks with no rule about which layer owns them. Views mix fetching, error handling and rendering, page specs must mock the network edge to test layout, and nothing stops the pattern from spreading.

## Solution

Move each view's calls into binding or controller hooks in four slices, one commit each, in one PR. A lint rule with a shrinking ignore list keeps the boundary closed.

## Non-goals

- Moving the 13 context providers' calls into hooks.
- Changing any `server-api` function, generated client or `chat-hooks` signature.
- Splitting large views beyond removing their API calls. `ScheduledTaskDetailPage` and `AppEditorIframe` keep their current size, less the moved code.
- `CatalogView.tsx`, which #10270 covers.

## Alternatives considered

1. **Baseline: lint freeze only.** Add the rule with all 31 files ignored and move nothing. This is cheap and stops growth, but leaves the debt in place. It remains the rollback position.
2. **An `ApiClientsContext` provider that views read through `useApiClients()`.** Rejected:
   - the view still chooses the client and orchestrates the calls;
   - it adds a global provider and a wrapper to every spec;
   - the generated clients are already module singletons.
3. **Configured clients as defaults inside `chat-hooks`.** Rejected because the lib must never construct or configure a client (`AGENTS.md`).
4. **Chosen: app binding and controller hooks with a lint ratchet.** This follows the existing hooks layer and needs no lib or provider change.

## Acceptance criteria

- No non-test module under `apps/chat/src/components` or `apps/chat/src/pages` imports a runtime value from `server-api`, except `CatalogView.tsx` while #10270 is open. The lint rule fails on a new import.
- The full `apps/chat` suite passes. The set of test names equals the baseline plus the new hook specs. Typecheck and lint are clean.
- `apps/chat` builds, and i18n keys are unchanged.
- `npm run validate:docs` and `npm run validate:specs` pass.

## Rollback

Every slice is a self-contained commit that moves code and shrinks the ignore list, so reverting a commit restores the previous state. Reverting the lint block alone drops the enforcement without touching code.
