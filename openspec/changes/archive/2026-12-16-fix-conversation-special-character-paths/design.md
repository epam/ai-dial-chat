## Context

A conversation id or path travels through several hops before it becomes a DIAL Core request:

```
Core list url ──► panel / route ──► front-end ──► chat-api `path` ──► DIAL Core request
 (encoded)        (encoded id)      decodes once   (plain path)       encodes once
```

Two hops decode one time too many today:

1. **Router.** `ConversationPage` takes `useParams()['*']`. React Router 8 decodes each segment of a splat, and its `matchPath` then replaces every `%2F` in the decoded splat with `/`. The page's id has therefore already been decoded once, and the separators inside a name have been destroyed. Every `getConversationPath(conversationId)` on the page then decodes a second time.
2. **chat-api.** Every regular-conversation endpoint encodes `path` with `encodeDialResourcePath`, which decodes each segment before encoding it. The `path` the front-end sends is already plain, so a name that literally contains `%2F`, `%5C` or `%25` is decoded twice.

Nothing in DIAL Chat ever produces such a name, so the bug stayed invisible: `DIAL_ENTITY_NAME_FORBIDDEN_CHARS_RE` strips `%` from titles. ai-dial-scheduler wrote such names until its spec 044. Other DIAL clients can still write them.

The rest of the codebase already follows the plain-path rule this change extends:

- `encodePlainDialResourcePath` and its comment on #8974 (`apps/chat-api/src/common/utils/encode-dial-path.ts`);
- `encodeDialFilePath` / `toPlainDialPath` (`apps/chat-api/src/files/dial-resource-path.util.ts`);
- `parseConversationResourceId` (`apps/chat-api/src/conversations/utils/conversation-resource-id.ts`), the one conversation helper that decodes a Core url exactly once;
- `useRouteConversationId` (`apps/chat/src/context/ActiveScheduledTaskContext.tsx`), the one front-end reader that keeps the raw pathname.

**Ids the front-end holds:**

| Source | Form | Example |
|---|---|---|
| List `item.url` (`conversation-listing.service.ts`) | Core-encoded | `conversations/bkt/My%20chat__r1` |
| Create response (`buildNewConversation` → `toId`) | mixed: an encoded deployment segment and the plain title | `bkt/applications/b/My%20App/…__My chat__r1` |
| Panel id (`toPanelConversationId`) | decoded once | `bkt/My chat__r1` |
| Route id today (router splat) | decoded once, with `%2F` turned into `/` | `bkt/My chat__r1` |
| Scheduler run `conversation_id` | plain text (ai-dial-scheduler stores the raw resource path) | `conversations/bkt/.scheduler/s1/gpt-4o__My chat__r1` |

Decoding a Core-encoded id or a mixed id once yields the same plain path, because a title DIAL Chat writes never contains `%`. Decoding a panel id or the current route id once more is the lossy step.

## Goals / Non-Goals

**Goals:**
- Every single-conversation operation works for a name that literally contains a percent escape: open, save, continue the answer, rename, delete, duplicate, publish/unpublish/history/dependencies, mark viewed and watch.
- The read state, scheduler run matching and run navigation work for such names.
- Sharing tolerates attachment urls stored raw.
- For every name DIAL Chat creates, the bytes sent to DIAL Core do not change.

**Non-Goals:** see the proposal. In short: no migration, no project-conversation change, no API shape change, no change to how new conversations are named.

## Decisions

### D1. The front-end sends a plain path; chat-api encodes it without decoding

Each conversation `path` field in chat-api means "plain path". Every handler encodes it with `encodePlainDialResourcePath`, through a narrow conversations helper (for example `toConversationRequestPath(subPath)`) so the rule lives in one place. `resolveConversationLocation` and `qualifySessionConversationPath` keep splitting bucket and sub-path. The callers that today pass the sub-path to `encodeDialResourcePath` switch to the helper:

- persistence: `getStoredConversation`, `readConversationWithEtag`, `saveConversationIfMatch`, `saveConversation`;
- lifecycle: delete, rename, duplicate, and `conversationPathExists`;
- listing: `getConversationMetadata`;
- streaming: `watchConversation`;
- publish: publish, unpublish, publish history and publish dependencies;
- `PublishedFolderAttachmentsService.resolve`.

`duplicateConversation` currently splits the path by hand and assumes it is percent-encoded. It changes to take the plain path, like the others.

Code whose input is a DIAL Core url keeps `encodeDialResourcePath` or `parseConversationResourceId`, which decode exactly once:

- bulk `deleteConversations` (ids are `item.url`s);
- titles projection;
- listing;
- share (`resolveConversationLocation` on an `itemId` that is a Core url).

*Alternatives:*
- (B) Send encoded ids and decode once in chat-api. Rejected: create returns mixed ids, and Core's escaper and `encodeURIComponent` disagree on `$&+,;=:@`, so an "encoded" id is not canonical. Every producer would have to change.
- (C) Guess the form from the content. Rejected: it is ambiguous for `%25` and `%5C`.

### D2. The route id is the raw pathname: same form as list ids

`ConversationPage` and `app.tsx` get the id from one app helper, for example `getRouteConversationId(pathname)` next to `getConversationRoute` in `apps/chat/src/constants/routes.ts`. The helper:

- strips `/conversations/`;
- applies the existing `isSafePathSegment` guard to each segment's decoded value;
- returns the encoded remainder unchanged (no decoding).

`useRouteConversationId` reuses the helper. Because the route id now has the list's form:

- every existing `getConversationPath(conversationId)` on the page decodes exactly once and becomes correct without being touched;
- `transport.getConversation(safeDecodeURI(id))` in chat-hooks, and the display-name watch, decode once and become correct;
- `conversationIdsMatch` compares like with like, so the active highlight and the scheduled-task grouping work.

Callers that used the route id as if it were already plain change to decode it once:

- `useConversationLoader`, which sends `GET ?path=` bucket-qualified, uses a small app helper (`toConversationRequestId(id)`: decode each segment once and keep the bucket);
- page duplicate goes through `getConversationPath`;
- the context `duplicateConversation`, which currently sends the encoded list id, also goes through `getConversationPath`.

The router's splat param is no longer read for conversations. The route definition itself does not change.

*Alternative:* keep a decoded route id, but decode it manually without the `%2F` rewrite. Rejected: every `getConversationPath(routeId)` consumer would then double-decode, including about 15 call sites in `libs/chat-hooks` that expect an encoded id.

### D3. `getConversationPath` keeps its behaviour; its contract is documented

`getConversationPath` (`libs/chat-hooks/src/conversation/useConversationStream/conversation-path.ts`) keeps stripping the bucket and decoding once. Its JSDoc and README entry state the input contract: an encoded id (list, route or create id), never an id that is already decoded.

Tests pin that `bkt/a%252Fb` becomes `a%2Fb`. The lib still receives ids as values, and no host knowledge enters it.

### D4. Viewed ids are stored encoded and compared after one decode

`ConversationService.markConversationViewed`, `markConversationUnviewed`, `keepChatRead` and the scheduled-run `markViewed` build their url with `buildConversationUrl(bucket, encodePlainDialResourcePath(path))`.

`ConversationReadStateService` already compares both sides after one decode, and the listing's `viewedSet` already decodes stored ids and `item.url` once, so both are correct for encoded entries. The scheduled-run store's exact `includes` changes to the same one-decode comparison, so it stops adding duplicates.

Entries stored before the change are plain. They keep matching every name without `%`, which covers every name DIAL Chat creates. A `%` name stored before the change was broken already, and it is fixed the next time it is viewed.

The delete-time pin cleanup builds its url the same way. Today it builds a plain url, which never equals a pin stored as the listed (encoded) id, so a pinned conversation whose name has a space keeps a dangling pin.

Encoding once is not enough on its own, because DIAL Core's escaper keeps `:`, `&`, `@` and friends raw while `encodeURIComponent` escapes them. So `UserConfigService.updatePin` also compares ids after one decode each: pinning skips an id already stored in another encoding, and unpinning removes every match. This applies to project pins as well; a project id cannot contain `%`, so nothing changes for them.

### D5. A scheduler run id is encoded once, in the mapper

`fromUpstreamRun` encodes the segments after `conversations/` with `encodePlainDialResourcePath`. Plain text is what ai-dial-scheduler stores: the raw resource path, which before spec 044 included its own `%2F`/`%5C`/`%25` escapes.

Front-end matching (`conversationIdsMatch`) and navigation (`getConversationRoute`, which decodes then encodes and is therefore idempotent on an encoded id) stay as they are.

*Alternative:* treat the run id as plain on the front-end. Rejected: the run id flows through generic id helpers (`useConversationDiscovery`, `toPanelConversationId`) that assume encoded ids.

### D6. Share canonicalises related file urls

`collectConversationResourceUrls` (`apps/chat-api/src/share/utils/share-resource.util.ts`) maps each `files/...` url, after removing the fragment, through `toPlainDialPath` and then `encodeDialFilePath` before deduplication. The bucket filter in `ShareInvitationService.getRelatedResourceUrls` then reads the canonical url. This is the canonicalisation conversation publish already applies (`conversation-publish-attachments.service.ts`).

A raw url whose name literally contains a valid `%XX` sequence stays ambiguous, the same trade-off publish accepts. DIAL Chat's own uploads are stored encoded.

### D7. API documentation only

The `ApiProperty` descriptions of `ConversationPathDto.path` and the body `path` fields say "plain path, not percent-encoded". The example is unchanged. `npm run openapi` regenerates `openapi.json` and the generated client with description-only changes. No operation, DTO, response shape or authorization changes: same session-authenticated endpoints, same owner checks.

## Risks / Trade-offs

- **[A missed front-end caller still sends an encoded id]** chat-api would then encode it once more (`%20` → `%2520`) and get a 404, even for ordinary names with spaces.
  → Mitigation:
  - the inventory below names every caller;
  - tests at the chat-api boundary send a path with a space and assert the Core path;
  - front-end tests assert the `path` sent by each wrapper caller, using a name with a space and one with a literal escape;
  - before merging, grep for `normalizeConversationId(` passed straight to a server-api wrapper.
- **[An overlay host or import supplies a mixed id that holds a lone `%`]** `getConversationPath` returns it undecoded when decoding throws.
  → Accepted: a title DIAL Chat writes cannot contain `%`, and the overlay contract already gives ids in list form.
- **[Viewed entries stored plain before the change]** They keep matching names without `%`; `%` names re-heal on the next view. No migration.
- **[The run id form is an assumption about ai-dial-scheduler]** If a future scheduler stored Core-encoded ids, the mapper would encode them twice.
  → The scheduler stores plain text today (spec 044, `conversation_id_for`). A mapper test pins the expectation, and the field's API description records it.
- **[The React Router `%2F` behaviour changes upstream]** The raw-path reader does not depend on it.

## Migration Plan

No data migration. Ship the front-end and chat-api together (one build, as today). To roll back, revert the change. Viewed entries written encoded keep matching after a revert for every name without `%`, because the old code decodes them once on read.

## Open Questions

- None blocking. ai-dial-scheduler confirms that `conversation_id` is the plain resource path, so the mapper decision D5 holds.

## Call-site inventory (implementation checklist)

**chat-api — switch to the plain encoder (D1):**
- `conversations/persistence/conversation-persistence.service.ts`: `getStoredConversation`, `readConversationWithEtag`, `saveConversationIfMatch`, `saveConversation`, title-cache key.
- `conversations/lifecycle/conversation-lifecycle.service.ts`: `deleteConversation` (including the pin url), `renameConversation` / `isOldChatToKeepRead` / `keepChatRead`, `duplicateConversation`, `conversationPathExists`.
- `conversations/listing/conversation-listing.service.ts`: `getConversationMetadata`.
- `conversations/streaming/conversation-streaming.service.ts`: `watchConversation`, `markConversationUnviewed`.
- `conversations/conversation-publish.service.ts`: publish, unpublish, publish history (including the cache key).
- `conversations/conversation-publish-dependencies.service.ts` and `conversations/published-folder-attachments.service.ts`.
- `conversations/conversation.service.ts`: `markConversationViewed`.

**chat-api — other changes:**
- `scheduled-task-unread/scheduled-task-unread.service.ts`: `markViewed` comparison.
- `user-config/user-config.service.ts`: `updatePin` comparison.
- `scheduled-tasks/scheduled-tasks.mapper.ts`: `fromUpstreamRun`.
- `share/utils/share-resource.util.ts`: `collectConversationResourceUrls`.
- DTO descriptions.

**apps/chat:**
- `constants/routes.ts`: the raw-path reader.
- `pages/Conversation/Conversation.tsx`: the id source, `handleDuplicateConversation`, and the custom-viewer update match (`conversationIdsMatch`).
- `app/app.tsx`: `activeConversationId`.
- `context/ActiveScheduledTaskContext.tsx`: `useRouteConversationId` reuses the reader.
- `hooks/conversation/useConversationLoader.ts`: decode once before `GET`.
- `context/ConversationsContext.tsx`: `duplicateConversation` and `watchForDisplayNameUpdate`.

**libs/chat-hooks:** `getConversationPath` JSDoc, README and tests only.
