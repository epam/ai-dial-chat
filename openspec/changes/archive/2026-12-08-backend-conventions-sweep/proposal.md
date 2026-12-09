## Why

Refactoring item B17 collects four places where `apps/chat-api` breaks its own conventions (`.claude/rules/nestjs-best-practices.md`, `apps/chat-api/AGENTS.md`) or keeps a duplicate in sync by hand. Each is small, and none of them changes behaviour. All four have survived three audits unchanged because nothing fails when they drift.

1. **`'.dial_folder'` is defined four times.**
   - `HIDDEN_FILE` in `apps/chat-api/src/constants/dial.constants.ts`;
   - `MARKER_NAME` in `apps/chat-api/src/files/files.constants.ts`;
   - `HIDDEN_FILE` in `libs/chat-shared/src/constants/dial.ts`;
   - a private `FOLDER_PLACEHOLDER_NAME` in `libs/chat-shared/src/file-manager/FileManagerDestinationPanel/FileManagerDestinationPanel.tsx`.

   Only a comment keeps the backend copies equal to the lib.
2. **`ConversationTitleStreamService.streamTitles` takes an Express `Response`** (`apps/chat-api/src/conversations/listing/conversation-title-stream.service.ts`). It is the only domain service that does. The controller does not own the SSE transport it opens.
3. **`findOwningOrgUnit` is implemented twice**, together with `normalizeOrgUnitFolder`, `canWriteAt` and `canWriteIntoOrgUnitAt`: in `apps/chat-api/src/org-units/org-unit-rights.util.ts` and in `libs/chat-shared/src/utils/org-unit.ts`. chat-api cannot import the browser-facing lib. The two specs copy each other's cases by hand ("Cases mirror …"), so a case added on one side is easily missed on the other.
4. **42 `as string` casts on 42 lines in 12 production files.** The rules ask for no `as string`. Most of the casts restate a check the code already made, and three of them hide a value that can only be undefined in theory.

## What Changes

**A. One marker constant per side, with a parity spec.**

- chat-api drops `MARKER_NAME`. Its three users import `HIDDEN_FILE`.
- `FileManagerDestinationPanel.tsx` imports the lib's `HIDDEN_FILE`.
- A new `apps/chat-api/src/constants/tests/dial-constants-parity.spec.ts` reads `libs/chat-shared/src/constants/dial.ts` as text and compares the two values. This follows `apps/chat-api/src/files/tests/html-preview-frame.spec.ts`.

**B. The controller owns the title-stream SSE.**

- `streamTitles` takes a narrow `SseSink` port instead of `Response`. The port has five operations: start, write, wait for drain, watch close, finish.
- The Express implementation, `createSseSink(res)`, lives in `apps/chat-api/src/common/utils/sse.ts` next to the helpers it wraps. `ConversationTitlesController` builds it from `res`.
- The service's stream loop, its timers and its backpressure logic do not change.

**C. One org-unit rights case table for both implementations.**

- `libs/chat-shared/src/utils/tests/org-unit-rights.cases.json` holds the cases both specs mirror today, for `normalizeOrgUnitFolder`, `findOwningOrgUnit`, `canWriteAt` and `canWriteIntoOrgUnitAt`.
- The lib spec and the chat-api spec both run the table and drop their hand-mirrored copies of those cases. Cases specific to one side stay where they are.
- The two implementations do not change.

**D. No `as string` in chat-api production code.**

- **Narrowed with no runtime change (36 casts):**
  - the celebration manifest normalizer (23): `requireThat` becomes an assertion function and its matchers become type predicates;
  - the background generation id (2), resource ownership (1), the user-config id (1), the content-source credential (1) and the Responses adapter (5): type predicates, an existing guard, or a value the type already allows;
  - the history builder's exhaustive `default` (1) and the marker-name validator (2): `String(…)`.
- **Documented exceptions (6 casts):** three gaps in the DIAL SDK types.
  - MCP text responses read with `parseAs: 'text'` (2);
  - multipart `FormData` upload bodies (2);
  - the localized application `description` (2).

  Each gap gets one named helper that holds the cast and a comment naming the gap.
- **Guard, deferred:** a `no-restricted-syntax` rule against `as string` must join the rule entry that open PR #10193 adds. Two entries for the same files would silently override each other. It therefore ships as a follow-up PR once #10193 merges (design D6).

**Not in scope:**

- the other Express-typed edges (`responses.adapter.ts`, `conversation-completions.responder.ts`), which are transport adapters, not domain services;
- `as string[]`;
- test code;
- merging the two org-unit implementations;
- F19's other frontend items.

**Alternatives considered** (details in design):

- *Rewrite the title stream as an async generator the controller drains.* This would restructure the single-writer loop, the close detection and the drain budget that `conversation-title-stream.service.spec.ts` pins. The port moves the Express type out with no logic change, so it was chosen (D2).
- *Have chat-api import the lib's constants and org-unit rules.* `@epam/ai-dial-chat-shared` is a browser package, and chat-api imports none of it today. Parity specs keep the boundary, so they were chosen (D1, D3).
- *Leave the SDK-gap casts inline.* A guard can only hold if the exceptions sit in named places, so the helpers were chosen (D5).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `chat-api-code-conventions` gains four requirements:
  - the marker constant has one copy per side, checked by a parity spec;
  - domain services take no Express types, and the title stream writes through `SseSink`;
  - the org-unit rights cases are shared by both implementations;
  - chat-api production code has no `as string`, except in three named SDK-gap helpers, and lint enforces this.
- `file-manager-folder-creation` is prose without `### Requirement` blocks. Its "MARKER_NAME constant" paragraph is corrected in place to name `HIDDEN_FILE` and the parity spec.

## Impact

- **chat-api code:**
  - `constants/dial.constants.ts`, `files/files.constants.ts`, `files/batch/files-batch-operations.service.ts`, `files/folder/files-folder.service.ts`, `files/dto/marker-name.validator.ts`;
  - `common/utils/sse.ts`, `conversations/listing/conversation-title-stream.service.ts`, `conversations/conversation-titles.controller.ts`, `conversations/conversation.service.ts` (binding type only);
  - the 12 files with casts (see design D4), plus the three helper locations;
  - `apps/chat-api/eslint.config.mjs`.
- **Lib code:** `libs/chat-shared/src/file-manager/FileManagerDestinationPanel/FileManagerDestinationPanel.tsx` gets one import. No public export or README entry changes.
- **Tests:**
  - new `constants/tests/dial-constants-parity.spec.ts` and `common/utils/tests/sse-sink.spec.ts`;
  - `org-unit-rights.util.spec.ts` and `libs/chat-shared/src/utils/tests/org-unit.spec.ts` switch to the shared table;
  - `conversation-title-stream.service.spec.ts` wraps its fake response in `createSseSink`;
  - every other spec is unchanged and is the guard.
- **API / OpenAPI / generated client:** none. No route, DTO or decorator changes.
- **Docs:** `openspec/specs/file-manager-folder-creation/spec.md`, as above.
- **i18n, RTL, feature flags, env:** none.
- **Rollback:** revert the branch.

## Acceptance criteria

- `git grep "'.dial_folder'"` finds exactly two definitions, one per side, and the parity spec passes.
- No file under `apps/chat-api/src` outside `common/utils/sse.ts` and its tests imports Express `Response` for SSE into a service.
- Outside specs, tests and fixtures, `as string` appears only in the two SDK-gap helpers that cast to `string`. The lint guard follows in its own PR after #10193 (design D6).
- Both org-unit specs run every row of the shared table and pass.
- The guard specs, the title-stream specs, the org-unit specs, and the specs of every file with a removed cast pass. Their test names are unchanged, except in the two org-unit specs, where the replaced mirrored cases are listed in tasks.
- Typecheck shows no new error, with declaration errors reported. ESLint is clean on every touched file.
- `openspec validate backend-conventions-sweep --strict`, `npm run validate:specs` and `npm run validate:docs` pass.
