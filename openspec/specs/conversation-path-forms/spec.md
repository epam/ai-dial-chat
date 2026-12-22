# conversation-path-forms Specification

## Purpose

Defines the three forms of a conversation id or path (encoded id, plain path, DIAL Core request path) and where DIAL Chat converts between them, so a conversation whose file name literally contains a percent escape opens, saves, shares and stays read like any other.

## Requirements

### Requirement: A conversation path is decoded exactly once between DIAL Core's url and the plain path

A conversation id or path SHALL have one of three forms, and each hop SHALL convert between them exactly once:

- **Encoded id** — DIAL Core's percent-encoded resource url, or a route id. The bucket may be qualified, with or without the `conversations/` prefix. This form comes from the list (`item.url`), from the address bar, and from scheduler runs after the mapping below. Ids that chat-api returns for a newly created conversation (`buildNewConversation` in `apps/chat-api/src/conversations/utils/conversation.utils.ts`) count as encoded ids too: decoding them once yields their plain path, because a title DIAL Chat writes never contains `%`.
- **Plain path** — the bucket-relative path as text, the form DIAL Core's `name`/`parentPath` metadata uses. It SHALL be produced only by decoding an encoded id once, segment by segment.
- **Core request path** — a plain path percent-encoded once, segment by segment, without decoding first.

No code SHALL decode a plain path again, and no code SHALL turn a decoded `%2F` into a path separator. A file name that literally contains `%2F`, `%5C` or `%25` (as written by ai-dial-scheduler before its spec 044) SHALL therefore reach DIAL Core unchanged.

#### Scenario: A literal escape survives the round trip

- **GIVEN** DIAL Core lists a conversation with `url` `conversations/bkt/gpt-4o__50%2525%20done%252FQ1__r1`, whose file name is the text `gpt-4o__50%25 done%2FQ1__r1`
- **WHEN** the user opens, saves, renames, deletes, duplicates, publishes or unpublishes it
- **THEN** every DIAL Core request for it targets `conversations/bkt/gpt-4o__50%2525%20done%252FQ1__r1`
- **AND** no request targets `conversations/bkt/gpt-4o__50%25 done/Q1__r1`, `.../50% done%2FQ1__r1` or any other decoded variant

#### Scenario: Names DIAL Chat creates are unchanged on the wire

- **GIVEN** a conversation named by DIAL Chat with spaces, Cyrillic, emoji, `#`, `?` or `(`, or one created for a quick app whose deployment segment arrives encoded
- **WHEN** any single-conversation operation runs
- **THEN** the DIAL Core request path is byte-identical to the one sent before this change

### Requirement: The conversation page reads its id from the raw address, not from the router's splat parameter

`ConversationPage` (`apps/chat/src/pages/Conversation/Conversation.tsx`) SHALL take the conversation id from the raw `location.pathname` after the `/conversations/` prefix (an encoded id), not from `useParams()['*']`. React Router decodes a splat and turns a decoded `%2F` into `/`, so the splat cannot carry a name that literally contains `%2F`.

The active-conversation id that `apps/chat/src/app/app.tsx` passes to the conversation panel, and `useRouteConversationId` in `apps/chat/src/context/ActiveScheduledTaskContext.tsx`, SHALL use the same raw-path reader. Every route id SHALL therefore have the same form as the list ids it is compared with through `conversationIdsMatch` (`apps/chat/src/utils/conversation-id-match.ts`). The reader SHALL keep the existing traversal guard: a route whose segment decodes to an empty string, `.` or `..` is not treated as a conversation.

The reader is app code. `libs/chat-hooks` keeps receiving the conversation id as a value.

A panel id (`toPanelConversationId` in `apps/chat/src/utils/conversation-id-match.ts`) is already decoded once, so it SHALL NOT be decoded again:
- `useActiveConversationSync` (`libs/chat-hooks/src/conversation/useActiveConversationSync/useActiveConversationSync.ts`) SHALL match list ids against the raw active id with `conversationIdsMatch`, not against its panel-space id;
- the delete and unshare dialogs SHALL compare a raw id with the active panel id through `matchesPanelConversationId`;
- two panel ids SHALL be compared with `===`;
- a row's route and its selection SHALL use the row's listed id (`toContextId` from `useConversationLookupMaps`), not its panel id: `ConversationPanelView` (`apps/chat/src/components/ConversationPanel/ConversationPanelView.tsx`) maps the panel id back before calling `getConversationRoute` or `onSelectConversation`.

The conversation-draft store (`apps/chat/src/hooks/conversation/useConversationDraftStore.ts`) SHALL key drafts by the panel id, so a draft written under the encoded route id is found under a list id and under a key stored before this change. The panel's draft marks SHALL read stored keys as panel ids, without decoding them again. `ConversationPage` SHALL pass its route id to `ConversationView` as `draftConversationId`, so the composer keys a draft by an encoded id; the conversation's body id is a fallback only, because a scheduler writes it as plain text and decoding it would alter a name that literally contains `%25` or `%2F`.

#### Scenario: Opening from the list keeps the literal escape

- **GIVEN** the address is `/conversations/bkt/gpt-4o__50%2525%20done%252FQ1__r1`
- **WHEN** `ConversationPage` renders
- **THEN** its conversation id is `bkt/gpt-4o__50%2525%20done%252FQ1__r1`, and the conversation is loaded from DIAL Core path `conversations/bkt/gpt-4o__50%2525%20done%252FQ1__r1`

#### Scenario: The open conversation is highlighted in the panel

- **GIVEN** that conversation is open
- **WHEN** the conversation panel renders
- **THEN** its row is the active row, and its scheduled-task group (if any) is resolved from the same id

#### Scenario: Clicking a row with a literal escape opens it

- **GIVEN** the listed conversation `conversations/bkt/.scheduler/s1/pg-agent__1.1.0__test%25251__r1`, titled `test%251`
- **WHEN** the user clicks its row in the conversation list
- **THEN** the route opened is `/conversations/bkt/.scheduler/s1/pg-agent__1.1.0__test%25251__r1`, and the conversation is loaded with the plain path `bkt/.scheduler/s1/pg-agent__1.1.0__test%251__r1`

#### Scenario: Opening a scheduled conversation with a literal escape marks it viewed

- **GIVEN** the unread scheduled conversation listed as `conversations/bkt/.scheduler/s1/gpt-4o__50%2525%20done%252FQ1__r1`
- **WHEN** the user opens it
- **THEN** it is marked viewed once, and the list is not refreshed for it

#### Scenario: Deleting the open conversation with a literal escape leaves its page

- **GIVEN** that conversation is open
- **WHEN** the user deletes it from the panel
- **THEN** the app navigates to `/`

#### Scenario: A draft keeps one key across id forms

- **GIVEN** a draft written while the address is `/conversations/bkt/gpt-4o__My%20chat__r2`
- **WHEN** the draft is read under the list id `conversations/bkt/gpt-4o__My%20chat__r2` or the stored key `bkt/gpt-4o__My chat__r2`
- **THEN** the same draft is returned

#### Scenario: A traversal segment is not opened

- **WHEN** the address is `/conversations/bkt/%2E%2E/x`
- **THEN** no conversation request is sent for it

### Requirement: The front-end sends chat-api a plain conversation path

Every front-end call that sends chat-api a conversation `path` (query or body) SHALL send the plain path. The call SHALL produce it with `getConversationPath` (`libs/chat-hooks/src/conversation/useConversationStream/conversation-path.ts`), which strips the bucket and decodes once, applied to an encoded id. `getConversationPath` SHALL NOT be applied to an id that has already been decoded, such as a panel id from `toPanelConversationId`. No call SHALL send a still-encoded id.

This covers:
- `ConversationsContext` (`apps/chat/src/context/ConversationsContext.tsx`): view, delete, rename, title generation, duplicate, and the display-name watch;
- the conversation page and its bridges: save, the system-prompt and temperature updates, and the loader;
- the chat-hooks stream, stop, attach, watch, rate and delete handlers fed with the page's id;
- the publish, unpublish, publish-history and publish-dependency callers.

A call whose endpoint reads the bucket from the path's first segment (`GET /api/v1/conversations?path=` and `POST /api/v1/conversations/duplicate`, so a shared conversation is read from its owner's bucket) SHALL send a bucket-qualified plain path instead: it SHALL decode the encoded id once, segment by segment, and keep its bucket (`toConversationRequestId` in `apps/chat/src/constants/routes.ts`).

#### Scenario: Duplicate from the panel and from the page send the same plain path

- **GIVEN** the conversation with encoded id `bkt/gpt-4o__50%2525%20done%252FQ1__r1`
- **WHEN** it is duplicated from its panel row and, separately, from the open conversation page
- **THEN** both `POST /api/v1/conversations/duplicate` requests carry the bucket-qualified plain path `bkt/gpt-4o__50%25 done%2FQ1__r1`, sent URL-encoded once by the generated client

#### Scenario: Saving the open conversation targets its own resource

- **GIVEN** that conversation is open and the user sends a message
- **WHEN** the page saves it
- **THEN** `PUT /api/v1/conversations?path=` carries `gpt-4o__50%25 done%2FQ1__r1`, and no other conversation is created in DIAL Core

### Requirement: chat-api encodes a front-end conversation path without decoding it

Every chat-api code path that turns a `path` received from the front-end into a DIAL Core request SHALL percent-encode it with `encodePlainDialResourcePath` (`apps/chat-api/src/common/utils/encode-dial-path.ts`) and SHALL NOT call `encodeDialResourcePath` or `safeDecodeURIComponent` on it. This covers:
- get, metadata, save, rename, delete, duplicate and mark viewed;
- generation: completion, stop, attach and watch;
- title generation;
- publish, unpublish, publish history and publish dependencies;
- `PublishedFolderAttachmentsService.resolve`.

The background-generation registry key SHALL be derived from the plain path, and the title-cache key from that same path encoded once, so every request for one conversation maps to one key of each.

chat-api code whose input is a DIAL Core url SHALL keep decoding it exactly once: listing, bulk deletion by ids, title projection (`parseConversationResourceId`) and share. Project conversations (`projects/...`) are out of scope and keep their current helpers.

`ConversationPathDto.path` (`apps/chat-api/src/conversations/dto/conversation-path.dto.ts`) and the body `path` fields SHALL document the value as a plain path, not percent-encoded. No response shape changes.

`isConversationPath` (`apps/chat-api/src/common/validators/conversation-path.validator.ts`, behind `@IsConversationPath()`) SHALL reject a `/`-delimited segment that is `.` or `..` as written or after one decode, and SHALL NOT split a decoded segment on `/` again. On a plain path `%2F` is part of a name: chat-api encodes it as `%252F`, so DIAL Core reads `src%2F..%2Flib` as one name segment, never as a traversal.

#### Scenario: A literal escape is encoded, not decoded

- **WHEN** `GET /api/v1/conversations?path=bkt/gpt-4o__50%2525%20done%252FQ1__r1` is received (the query decodes to the bucket-qualified plain path `bkt/gpt-4o__50%25 done%2FQ1__r1`)
- **THEN** chat-api requests DIAL Core conversation `bkt/gpt-4o__50%2525%20done%252FQ1__r1`

#### Scenario: A plain path with spaces is encoded once

- **WHEN** `PUT /api/v1/conversations?path=gpt-4o__My chat__r2` is received
- **THEN** DIAL Core is asked for `bkt/gpt-4o__My%20chat__r2`, as before this change

#### Scenario: A name with an encoded slash and dots is accepted

- **WHEN** a completion is sent with `path=gpt-4o__src%2F..%2Flib__r1`
- **THEN** validation accepts it, and DIAL Core is asked for `gpt-4o__src%252F..%252Flib__r1`

#### Scenario: A dot segment is rejected as written or after one decode

- **WHEN** a completion is sent with `path=bucket/../secret` or `path=bucket/%2e/secret`
- **THEN** the response is `400 Bad Request`

#### Scenario: Duplicate reads the source as a plain path

- **WHEN** `POST /api/v1/conversations/duplicate` is received with the bucket-qualified plain path `bkt/gpt-4o__50%25 done%2FQ1__r1`
- **THEN** the source is read from `bkt/gpt-4o__50%2525%20done%252FQ1__r1`, and the copy is written under a new name in the caller's bucket

### Requirement: Viewed conversation ids are stored encoded and compared after one decode

`ConversationReadStateService` (`apps/chat-api/src/scheduled-task-unread/conversation-read-state.service.ts`) and the scheduled-run viewed store (`apps/chat-api/src/scheduled-task-unread/scheduled-task-unread.service.ts`) SHALL store a viewed conversation as `buildConversationUrl(bucket, encodePlainDialResourcePath(path))`, an encoded id. Every lookup SHALL compare the stored id and the listed `item.url` after decoding each of them exactly once. The scheduled-run store SHALL also skip adding an id that already matches a stored one.

The same encoded url SHALL be used for removing a deleted conversation's pin. `UserConfigService.updatePin` (`apps/chat-api/src/user-config/user-config.service.ts`) SHALL compare the given id and each stored pin after decoding each once: pinning SHALL NOT add an id that already matches a stored pin, and unpinning SHALL remove every matching pin.

#### Scenario: A viewed conversation with a literal escape stays read

- **GIVEN** the user opened the scheduled conversation `conversations/bkt/.scheduler/s1/gpt-4o__50%2525%20done%252FQ1__r1`
- **WHEN** the conversation list is loaded again
- **THEN** the conversation is not unread

#### Scenario: Viewing twice stores one entry

- **WHEN** the same scheduled conversation is marked viewed twice
- **THEN** the viewed store contains it once

#### Scenario: Deleting a pinned conversation removes its pin

- **GIVEN** a pinned conversation whose name contains a space
- **WHEN** it is deleted
- **THEN** its pin is removed from the user config

#### Scenario: A pin stored in another encoding is matched

- **GIVEN** the pin `conversations/bkt/gpt-4o__a:b__r1`, stored as DIAL Core lists it
- **WHEN** `conversations/bkt/gpt-4o__a%3Ab__r1` is unpinned
- **THEN** the stored pin is removed

### Requirement: A scheduler run's conversation id reaches the front-end as an encoded id

`fromUpstreamRun` (`apps/chat-api/src/scheduled-tasks/scheduled-tasks.mapper.ts`) SHALL treat the scheduler's `conversation_id` as plain path text (`conversations/{bucket}/{folders...}/{name}`). It SHALL return `conversationId` with every segment after `conversations/` percent-encoded once by `encodePlainDialResourcePath`. A missing or empty `conversation_id` SHALL stay absent.

The front-end SHALL match runs to listed conversations through `conversationIdsMatch` and navigate with `getConversationRoute`, both unchanged.

#### Scenario: A run with a literal escape opens its conversation

- **GIVEN** a run with `conversation_id` `conversations/bkt/.scheduler/s1/gpt-4o__50%25 done%2FQ1__r1`
- **WHEN** the run history is shown and the user activates the run
- **THEN** the run is matched to the listed conversation, and the route opened is `/conversations/bkt/.scheduler/s1/gpt-4o__50%2525%20done%252FQ1__r1`

#### Scenario: A run whose name has spaces still matches

- **GIVEN** a run with `conversation_id` `conversations/bkt/.scheduler/s1/gpt-4o__Report   Q4__r2`
- **WHEN** the run history is shown
- **THEN** the run matches the listed conversation `conversations/bkt/.scheduler/s1/gpt-4o__Report%20%20%20Q4__r2`

### Requirement: Importing a conversation builds its new path from plain segments

`rebaseConversationId` (`libs/chat-hooks/src/conversation/conversation-transfer/import-conversation.ts`), which builds the new id of an imported conversation, SHALL decode each folder segment and each deployment-id segment of the imported conversation's id exactly once before it builds the new conversation name and folder id. The new path is a plain path that chat-api encodes once, so an application whose exported id carries an encoded name (`My%20App`) SHALL NOT reach DIAL Core as `My%2520App`. The conversation title and the generated uuid are already plain and are not decoded.

#### Scenario: An imported custom-app conversation keeps its plain application name

- **WHEN** a conversation with id `old-bucket/applications/app-bucket/My%20App__1.0.0__what can you do?__<uuid>` is imported with the title `Capabilities overview`
- **THEN** its new name is `applications/app-bucket/My App__1.0.0__Capabilities overview__<new uuid>`

#### Scenario: An imported conversation in an encoded folder keeps its plain folder name

- **WHEN** a conversation in the folder `My%20Folder` is imported into the bucket `new-bucket`
- **THEN** its new path starts with `My Folder/` and its folder id is `new-bucket/My Folder`

### Requirement: The overlay sends conversation ids in the listed form

Every conversation id `apps/chat` sends to an overlay host SHALL have the form `getConversations` lists: `conversations/{bucket}/{path}`, each segment encoded once. The `selectConversation` and `createConversation` responses and the selected-conversation fallback in `OverlayContext` SHALL build it with `toListConversationId` (`apps/chat/src/constants/routes.ts`), which decodes each segment of a route or body id once and encodes it once with `encodeURIComponent`. A project id (`projects/...`) SHALL be sent unchanged. DIAL Core leaves some characters (`:`, `@`, `,`) unencoded that `encodeURIComponent` encodes, so the `@epam/ai-dial-chat-overlay` README SHALL tell hosts to treat ids as opaque and pass them back as received rather than compare them with `===`.

#### Scenario: The active conversation is sent in the listed form

- **WHEN** the open conversation's route id is `bkt/gpt-4o__My%20chat__u` and the host asks for the selected conversation before the list holds it
- **THEN** the response id is `conversations/bkt/gpt-4o__My%20chat__u`

#### Scenario: A created conversation is sent in the listed form

- **WHEN** the host creates a conversation and chat-api returns the id `bkt/gpt-4o__New conversation__u`
- **THEN** the `createConversation` response id is `conversations/bkt/gpt-4o__New%20conversation__u`

### Requirement: Conversation path handling adds no UI, strings, state or feature gate

This capability SHALL add no user-visible string, i18n key, component, loading surface, context, cache, feature flag or telemetry event. RTL impact: none. Accessibility impact: none. Memoisation: the raw-path reader SHALL be derived from `useLocation()` inside the existing `useMemo` hooks in `apps/chat/src/app/app.tsx` and `ConversationPage`, so the id stays referentially stable while the path is unchanged.

#### Scenario: No new strings

- **WHEN** the change is applied
- **THEN** `apps/chat/src/i18n/locales/en.json` has no new key
