# Tasks

**Slicing strategy: vertical, compatible order.**
- **Slices 1 and 2** make the front-end send a plain path everywhere. With the current chat-api this changes no request for names without `%`, so each slice can ship alone.
- **Slice 3** switches chat-api to the plain encoder, which completes the fix for opening and editing.
- **Slice 4** fixes the read state and scheduler run ids.
- **Slice 5** fixes attachment urls in share; it is independent and can be done at any point.
- **Slice 6** closes docs, specs and verification.

Each slice ends green on `npm run verify:changed`.

**Branch.** Work on `fix/scheduled-conversation-special-chars` in the worktree `.claude/worktrees/conversation-special-chars`.

**Fixture names.** Every test that pins a path uses the two names from the specs:
- `gpt-4o__50%25 done%2FQ1__r1`, whose Core url segment is `gpt-4o__50%2525%20done%252FQ1__r1`;
- a plain name with spaces, `gpt-4o__My chat__r2`.

**Architecture guard for the lib task.** `libs/chat-hooks` gets JSDoc, README and test changes only. It contains no `/api` path, no server-api import, no app context, no route knowledge, no env, flag, storage or telemetry access. The route reader lives in `apps/chat`, and the lib keeps receiving ids as values. Relative imports are extensionless.

## 1. Front-end: the route id keeps the list's form

- [x] 1.1 Add `getRouteConversationId(pathname: string): string | null` to `apps/chat/src/constants/routes.ts`, next to `getConversationRoute`, with a JSDoc that says why the router splat cannot be used.
  - It returns the part after `/conversations/` unchanged, without decoding.
  - It returns `null` when the path has no conversation part, or when any segment decoded with `safeDecodeURIComponent` fails `isSafePathSegment`.
- [x] 1.2 Tests in `apps/chat/src/constants/tests/routes.spec.ts`:
  - `/conversations/bkt/gpt-4o__50%2525%20done%252FQ1__r1` → `bkt/gpt-4o__50%2525%20done%252FQ1__r1`;
  - the spaces name;
  - a quick-app path with an encoded deployment segment;
  - `/conversations/bkt/%2E%2E/x` → `null`;
  - `/conversations/` → `null`;
  - a non-conversation path → `null`;
  - `getConversationRoute(getRouteConversationId(p))` round-trips `p`.
  - Verification: `npm run test:file -- apps/chat/src/constants/tests/routes.spec.ts`
- [x] 1.3 `apps/chat/src/pages/Conversation/Conversation.tsx`: take the conversation id from `getRouteConversationId(useLocation().pathname)` inside a `useMemo`, instead of `useParams()['*']`. Remove the `useParams` import if it is now unused.
  - In the same file, `handleDuplicateConversation` passes the id to the context, which now decodes once (1.6).
- [x] 1.4 `apps/chat/src/app/app.tsx`: derive `activeConversationId` from `getRouteConversationId(location.pathname)` with no extra `decodeURIComponent`.
  - `apps/chat/src/context/ActiveScheduledTaskContext.tsx`: make `useRouteConversationId` delegate to the same helper. No behaviour change there, because it already keeps the raw path.
- [x] 1.5 Before the page's load calls `getConversation` (`apps/chat/src/server-api/conversations.api.ts`), turn the route id into a bucket-qualified plain path by decoding each segment once. Done in `createRegularConversationDataSource` (`apps/chat/src/hooks/conversation/regular-conversation-data-source.ts`), which serves both `useConversationLoader` and the custom-viewer reload, so the loader itself is unchanged.
  - Add that conversion as `toConversationRequestId(id: string): string` in `apps/chat/src/constants/routes.ts`, tested in 1.2's spec file.
  - Keep the map key on `getConversationPath(id)`.
- [x] 1.6 `apps/chat/src/context/ConversationsContext.tsx`:
  - `duplicateConversation` sends `getConversationPath(normalizeConversationId(id))` instead of the still-encoded id;
  - `watchForDisplayNameUpdate` and its inner `getConversation` use `toConversationRequestId`, so the route id is decoded exactly once.
- [x] 1.7 Tests (the page save path is covered through `getConversationPath` in 2.2: the page passes its now-encoded route id to it unchanged; `ConversationsContext.spec.tsx` gains a duplicate block, and `app.spec.tsx` pins the panel's active id):
  - `apps/chat/src/pages/Conversation/tests/Conversation.spec.tsx`: opening `/conversations/bkt/gpt-4o__50%2525%20done%252FQ1__r1` loads `path=bkt/gpt-4o__50%25 done%2FQ1__r1`; saving after a reply sends `path=gpt-4o__50%25 done%2FQ1__r1`; the spaces name keeps today's requests.
  - `apps/chat/src/hooks/conversation/tests/useConversationLoader.spec.ts`
  - `apps/chat/src/context/tests/ConversationsContext.spec.tsx`: duplicate from a list id and from a route id send the same plain `path`; the display-name watch reads the plain path.
  - `apps/chat/src/app/tests/app.spec.tsx`: the open `%` conversation is the active panel row.
  - `apps/chat/src/context/tests/ActiveScheduledTaskContext.spec.tsx`: still green.
  - Verification: `npm run test:file -- apps/chat/src/pages/Conversation/tests/Conversation.spec.tsx`, `npm run test:file -- apps/chat/src/hooks/conversation/tests/useConversationLoader.spec.ts`, `npm run test:file -- apps/chat/src/context/tests/ConversationsContext.spec.tsx`, `npm run test:file -- apps/chat/src/app/tests/app.spec.tsx`, `npm run test:file -- apps/chat/src/context/tests/ActiveScheduledTaskContext.spec.tsx`
- [x] 1.8 Slice check: `npm run verify:changed`.

## 2. Front-end: `getConversationPath` contract

- [x] 2.1 `libs/chat-hooks/src/conversation/useConversationStream/conversation-path.ts`: rewrite the JSDoc of `getConversationPath` to state the input contract: an encoded id (list, route or create id), never an id that has already been decoded. The output is the plain path that chat-api encodes once. No code change.
  - Update the `getConversationPath` entry in `libs/chat-hooks/README.md` to match.
- [x] 2.2 Tests in `libs/chat-hooks/src/conversation/useConversationStream/tests/conversation-path.spec.ts`:
  - `bkt/gpt-4o__50%2525%20done%252FQ1__r1` → `gpt-4o__50%25 done%2FQ1__r1`;
  - a mixed create id with an encoded deployment segment → the plain path;
  - the spaces name in encoded and in plain form → the same plain path.
  - Verification: `npm run test:file -- libs/chat-hooks/src/conversation/useConversationStream/tests/conversation-path.spec.ts`
- [x] 2.3 Audit: list every `apps/chat` and `libs/chat-hooks` call that passes a conversation path to a server-api wrapper or to a chat-hooks transport. For each, confirm the input is an encoded id going through `getConversationPath` or `toConversationRequestId`. Use the design's call-site inventory and grep for `normalizeConversationId(` and `toPanelConversationId(` used as a request argument. Fix any caller that is not.
  - Verification: the specs of each fixed caller, named in the commit.
- [x] 2.4 Slice check: `npm run verify:changed` (run together with 3.9).

## 3. chat-api: encode a front-end path without decoding it

- [x] 3.1 Add `toConversationRequestPath(plainSubPath: string): string` in `apps/chat-api/src/conversations/utils/conversation.utils.ts`.
  - It delegates to `encodePlainDialResourcePath` and carries a JSDoc that cites the `conversation-path-forms` contract.
  - Unit tests in `apps/chat-api/src/conversations/tests/conversation.utils.spec.ts` cover both fixture names.
  - Verification: `npm run test:file -- apps/chat-api/src/conversations/tests/conversation.utils.spec.ts`
- [x] 3.2 Persistence: in `apps/chat-api/src/conversations/persistence/conversation-persistence.service.ts`, `getStoredConversation`, `readConversationWithEtag`, `saveConversationIfMatch`, `saveConversation` and the title-cache key use `toConversationRequestPath`. Extend `conversations/persistence/tests/conversation-persistence.service.spec.ts`.
  - Verification: `npm run test:file -- apps/chat-api/src/conversations/persistence/tests/conversation-persistence.service.spec.ts`
- [x] 3.3 Lifecycle: in `apps/chat-api/src/conversations/lifecycle/conversation-lifecycle.service.ts`:
  - `deleteConversation` uses the helper for both the Core call and the pin url;
  - `renameConversation` / `isOldChatToKeepRead` use the helper;
  - `duplicateConversation` takes the plain path (drop the manual per-segment decode);
  - `conversationPathExists` uses the helper.
  - Extend the delete, rename and duplicate specs in `conversations/lifecycle/tests/`.
  - Verification: `npm run test:file -- apps/chat-api/src/conversations/lifecycle/tests/conversation-lifecycle.delete.spec.ts`, `npm run test:file -- apps/chat-api/src/conversations/lifecycle/tests/conversation-lifecycle.rename.spec.ts`, `npm run test:file -- apps/chat-api/src/conversations/lifecycle/tests/conversation-lifecycle.duplicate.spec.ts`
- [x] 3.4 Listing metadata and streaming:
  - `getConversationMetadata` in `apps/chat-api/src/conversations/listing/conversation-listing.service.ts`;
  - `watchConversation` in `apps/chat-api/src/conversations/streaming/conversation-streaming.service.ts`.
  - Extend `conversations/listing/tests/conversation-listing.service.spec.ts` and the watch and routing streaming specs.
  - Verification: `npm run test:file -- apps/chat-api/src/conversations/listing/tests/conversation-listing.service.spec.ts`, `npm run test:file -- apps/chat-api/src/conversations/tests/conversation-watch.controller.spec.ts`
- [x] 3.5 Publish: `apps/chat-api/src/conversations/conversation-publish.service.ts` (publish, unpublish, publish history and its cache key), `apps/chat-api/src/conversations/conversation-publish-dependencies.service.ts` and `apps/chat-api/src/conversations/published-folder-attachments.service.ts`. Extend their specs in `conversations/tests/`.
  - Verification: `npm run test:file -- apps/chat-api/src/conversations/tests/conversation-publish.service.spec.ts`, `npm run test:file -- apps/chat-api/src/conversations/tests/conversation-publish-dependencies.service.spec.ts`, `npm run test:file -- apps/chat-api/src/conversations/tests/published-folder-attachments.service.spec.ts`
- [x] 3.6 Confirm that chat-api code taking a DIAL Core url keeps `encodeDialResourcePath` or `parseConversationResourceId`: bulk `deleteConversations`, titles, listing and share. Confirm that no conversations-domain call still applies it to a front-end `path`: `grep -n "encodeDialResourcePath" apps/chat-api/src/conversations` lists only the Core-url call sites.
- [x] 3.7 Integration test in `apps/chat-api/src/conversations/tests/conversation.controller.integration.spec.ts` (supertest):
  - `GET /api/v1/conversations?path=…` with the `%` fixture requests DIAL Core path `bkt/gpt-4o__50%2525%20done%252FQ1__r1`;
  - `PUT` and `PATCH` with the spaces name request `bkt/gpt-4o__My%20chat__r2`.
  - Verification: `npm run test:file -- apps/chat-api/src/conversations/tests/conversation.controller.integration.spec.ts`
- [x] 3.8 Update the `ApiProperty` description of `path` to "Plain conversation path (not percent-encoded)…" in:
  - `apps/chat-api/src/conversations/dto/conversation-path.dto.ts`;
  - the body DTOs (`SendCompletionDto`, `StopCompletionDto`, `AttachGenerationDto`, `WatchConversationBodyDto`).
  - Then run `npm run openapi`, `npm run openapi:check`, `npm exec nx build chat-api-client` and `npm exec nx lint chat-api-client`. Expect description-only diffs.
- [x] 3.9 Slice check: `npm run verify:changed`. typecheck and lint pass. Two test failures are unrelated to this change: `libs/chat-hooks/src/catalog/tests/deployment-endpoint-url.spec.ts` spawns `/bin/sh`, which does not exist on native Windows; `apps/chat-api/src/telemetry/tests/request-timing.integration.spec.ts` is timing-sensitive under load and passes alone.

## 4. Read state and scheduler runs

- [x] 4.1 Viewed ids:
  - `markConversationViewed` (`apps/chat-api/src/conversations/conversation.service.ts`), `markConversationUnviewed` (streaming) and `keepChatRead` (lifecycle) store `buildConversationUrl(bucket, toConversationRequestPath(path))`;
  - `markViewed` in `apps/chat-api/src/scheduled-task-unread/scheduled-task-unread.service.ts` compares stored and new ids after one decode each, and does not add a duplicate.
  - Tests in `apps/chat-api/src/scheduled-task-unread/tests/scheduled-task-unread.service.spec.ts`, `apps/chat-api/src/scheduled-task-unread/tests/conversation-read-state.service.spec.ts` and `apps/chat-api/src/conversations/listing/tests/conversation-listing.service.spec.ts`: a viewed `%` conversation is not unread after the list reloads; viewing twice stores one entry; a plain entry stored before the change still matches the spaces name.
  - Verification: `npm run test:file -- apps/chat-api/src/scheduled-task-unread/tests/scheduled-task-unread.service.spec.ts`, `npm run test:file -- apps/chat-api/src/scheduled-task-unread/tests/conversation-read-state.service.spec.ts`
- [x] 4.2 `fromUpstreamRun` (`apps/chat-api/src/scheduled-tasks/scheduled-tasks.mapper.ts`): encode each segment after `conversations/` with `encodePlainDialResourcePath`, and keep a missing or empty id absent.
  - Update the run DTO's `conversationId` `ApiProperty` description (encoded resource url), then run `npm run openapi` and `npm run openapi:check`.
  - Tests in `apps/chat-api/src/scheduled-tasks/tests/scheduled-tasks.mapper.spec.ts`: the `%` fixture, the spaces name and a missing id.
  - Verification: `npm run test:file -- apps/chat-api/src/scheduled-tasks/tests/scheduled-tasks.mapper.spec.ts`
- [x] 4.3 Front-end check, no code change expected: `apps/chat/src/utils/tests/map-scheduled-task-run-dto.spec.ts` and `apps/chat/src/components/TaskHistorySection/tests/TaskHistorySection.spec.tsx` gain cases where an encoded run id with a literal escape matches its listed conversation and navigates to `/conversations/bkt/.scheduler/s1/gpt-4o__50%2525%20done%252FQ1__r1`. Locate the exact spec paths with Glob before editing.
  - Verification: `npm run test:file -- apps/chat/src/utils/tests/map-scheduled-task-run-dto.spec.ts` and the TaskHistorySection spec.
- [x] 4.5 Pins: `UserConfigService.updatePin` (`apps/chat-api/src/user-config/user-config.service.ts`) matches ids after one decode each; pinning does not add a second encoding of a stored pin, and unpinning removes every match. Tests in `apps/chat-api/src/user-config/tests/user-config.service.spec.ts`. Added during implementation; recorded in design D4.
  - Verification: `npm run test:file -- apps/chat-api/src/user-config/tests/user-config.service.spec.ts`
- [x] 4.4 Slice check: `npm run verify:changed` (run together with 5.3). typecheck and lint pass. The test step hit the same two environment failures as 3.9. Separately, the full chat-api suite passes when run in chunks; one chunk of unrelated `common`/`config` specs ends with a native crash at exit (0xC0000005) after all its tests pass.

## 5. Share: canonical attachment urls

- [x] 5.1 `collectConversationResourceUrls` (`apps/chat-api/src/share/utils/share-resource.util.ts`): after removing the fragment, map each `files/...` url through `toPlainDialPath` and then the encode step of `encodeDialFilePath` (`apps/chat-api/src/files/dial-resource-path.util.ts`), before deduplication. Keep the `files/` filter and first-seen order. Document why in a short comment.
- [x] 5.2 Tests:
  - In the existing `collectConversationResourceUrls` spec under `apps/chat-api/src/share/` (locate it with Glob; there are `share/tests/` and `share/utils/tests/` variants): a raw `files/owner-bucket/my report.pdf` becomes `files/owner-bucket/my%20report.pdf`, and raw plus encoded spellings collapse to one.
  - In `apps/chat-api/src/share/invitation/tests/share-invitation.create-link.spec.ts`: `shareResource.resources` contains the encoded url once, after the conversation, and the bucket filter still drops other buckets.
  - Verification: `npm run test:file -- apps/chat-api/src/share/invitation/tests/share-invitation.create-link.spec.ts` and the util spec.
- [x] 5.3 Slice check: `npm run verify:changed` (see 4.4).

## 6. Docs, specs and closing verification

- [x] 6.1 Docs:
  - Grep `docs/`, `apps/chat-api/README.md` and `apps/chat/README.md` for statements about conversation path encoding (`encodeDialResourcePath`, "percent-encoded", `getConversationPath`), and update each one in the same commit.
  - `libs/chat-hooks/README.md` is covered by 2.1.
  - Run `npm run validate:docs`.
- [x] 6.2 Run `npm run validate:specs` for the delta specs, and `npm run spec:impact` (advisory) to find main specs citing changed files. Add delta specs to this change for any whose requirements now read wrong.
- [x] 6.3 Run the five-axis review with the `code-review-and-quality` skill on the branch diff, and address its findings. Verdict: approve with comments. Addressed: tests for mark viewed/unviewed and the single-delete pin url with both fixture names; pin matching recorded in design D4 and the delta spec (task 4.5); the registry-key sentence reworded; the custom-viewer update match uses `conversationIdsMatch`.
- [x] 6.4 Closing verification: `npm run verify:full`, once.
  Ran on Windows: typecheck:full and lint:check pass. format:check fails only on two unmodified `.github/instructions/*.md` git symlinks checked out as text (symlinks are off on this machine). `test:full` ran separately: 88 of 90 tasks pass. chat-hooks fails only the 3 `deployment-endpoint-url.spec.ts` cases that spawn `/bin/sh`. chat-api has no failing assertion, but the Vitest worker crashes natively at exit; every chat-api spec file passes when run in chunks.
