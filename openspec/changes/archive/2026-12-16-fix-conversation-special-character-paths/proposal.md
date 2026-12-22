## Why

A conversation whose DIAL Core file name literally contains a percent escape — `%2F`, `%5C`, `%25`, as the scheduler wrote them before ai-dial-scheduler spec 044 — is listed in DIAL Chat but cannot be opened, saved, renamed, deleted, published or marked viewed. The conversation id is decoded twice on its way to DIAL Core:

- React Router decodes the `/conversations/*` splat and then turns the decoded `%2F` into a real `/` (`apps/chat/src/pages/Conversation/Conversation.tsx:90`). Opening the conversation asks Core for a different path, which returns 404.
- The front-end already sends a decoded path (`getConversationPath`, `libs/chat-hooks/src/conversation/useConversationStream/conversation-path.ts:8`). Then chat-api's `encodeDialResourcePath` (`apps/chat-api/src/common/utils/encode-dial-path.ts:4`) decodes every segment again before encoding it, so Core sees a name with `/` in it and returns 400.

The same double decode also has these effects:

- the scheduled-task unread dot comes back on every reload;
- a stored scheduler run's `conversation_id` no longer matches its listed conversation;
- a save after a failed load can write a stray conversation at the wrong path.

Separately, sharing a conversation fails as a whole when one of its attachments is stored with a raw `files/...` url (for example `files/bkt/my report.pdf`, as a scheduler or model can write it). `collectConversationResourceUrls` (`apps/chat-api/src/share/utils/share-resource.util.ts:177`) forwards that url to Core's `shareResource` unencoded, and Core's URI check rejects the whole request.

ai-dial-scheduler no longer writes `%` into conversation names. Existing conversations, conversations written by other DIAL clients, and attachments stored raw still hit these bugs. DIAL Chat itself never creates a title with `%` (`DIAL_ENTITY_NAME_FORBIDDEN_CHARS_RE`).

## What Changes

**One rule per hop for the conversation path: decode exactly once, then encode without decoding.**
- **Route.** The conversation page reads its id from the raw `location.pathname`, not from the router's splat param, so a `%2F` inside a segment survives. The panel's active-id logic and the scheduled-task route matching use the same raw-path reader.
- **Front-end to chat-api.** Every call that sends a conversation `path` sends the plain path, decoded exactly once from the Core-encoded list id or the route id, through `getConversationPath`. Callers that send an already-decoded panel id, or a still-encoded list id (for example duplicate from the context menu), are fixed.
- **chat-api.** Every conversation `path` received from the front-end is treated as plain text and encoded with `encodePlainDialResourcePath`, never decoded again. This covers get, save, rename, delete, duplicate, watch, title generation, completion/attach/stop, publish, unpublish, publish history, publish dependencies and published-folder attachments. chat-api code that holds a Core-encoded url (listing, share, titles) keeps decoding it exactly once.
- **Read state.** Viewed-conversation storage and lookups compare one canonical form, with no extra decode, so a viewed conversation stays viewed after a reload.
- **Scheduler runs.** chat-api turns a scheduler run's `conversation_id`, which is plain path text, into the Core-encoded conversation url once, in the scheduled-tasks mapper. Matching runs to listed conversations and navigating from run history then use the same form as the list.

**Attachments in share requests are canonicalised.** Each related `files/...` url is decoded once and re-encoded (`toPlainDialPath` + `buildDialFileResourceUrl`, `apps/chat-api/src/files/dial-resource-path.util.ts:21`/`:36`) before deduplication, the bucket filter and `shareResource`. This is the rule conversation publish already applies. Raw and encoded spellings of one file collapse to one resource, and a raw space no longer fails the share.

**Not breaking for chat's own ids.** For names without `%`, which is every name DIAL Chat creates, the bytes sent to DIAL Core are unchanged.

## Non-goals

- Renaming or migrating existing conversations, or rewriting stored scheduler run ids.
- Project conversations (`projects/...`): their names are created by DIAL Chat and cannot contain `%`. They keep their current helpers.
- Changing how chat-api builds ids for newly created conversations (`buildNewConversation`), or the API's response shapes.
- Folder segments inside a deployment id that contain `%`: no DIAL deployment id has one today.
- Encoding of `files/...` urls outside share, for example upload, download or the file manager. Those already use the plain-path helpers.

## Acceptance criteria

1. **Opening and editing work.** A conversation whose Core url segment is `gpt-4o__50%2525%20done%252FQ1__<uuid>` (name text `gpt-4o__50%25 done%2FQ1__<uuid>`) appears in the list, opens, and can be renamed, deleted, duplicated, published and unpublished. Its answer can be continued, and saving it updates the same Core resource. No stray conversation is created.
2. **Read state persists.** After such a conversation is opened, it stays read after a reload, for both scheduled and regular conversations.
3. **Run history matches.** A scheduler run whose `conversation_id` is the plain path of that conversation matches it in the task history, and clicking the run opens it.
4. **Sharing with a raw attachment works.** Sharing a conversation whose attachment url is `files/<bucket>/my report.pdf` succeeds. `shareResource.resources` contains `files/<bucket>/my%20report.pdf` exactly once, even when the same file is also referenced in encoded form.
5. **No regression for chat-created names.** For names created by DIAL Chat (spaces, Cyrillic, emoji, `#`, `?`, `(`, quick-app deployment folders), the DIAL Core requests are unchanged byte for byte. The existing tests stay green.
6. **Tests and specs.** Unit tests pin each hop, so that a decoded `%2F` never becomes `/` and a plain `%25` is never decoded again. `npm run validate:specs` and `npm run validate:docs` pass.

## Alternatives considered

| Option | Correctness | Risk / size | Verdict |
|---|---|---|---|
| **A. Decode once on the front-end, encode-only in chat-api (chosen)** | Exact for every name | Medium: one route reader, a handful of front-end callers, chat-api swaps one helper per call site | Chosen. It extends the plain-path contract the files domain and publish already follow (#8974) and leaves chat's own names byte-identical. |
| B. Send the Core-encoded url end to end, decode once in chat-api | Exact | Larger: ids created by DIAL Chat are plain or mixed (an encoded deployment segment with plain title text), so every producer would have to re-encode. Core's escaper and `encodeURIComponent` also disagree on `$&+,;=:@`, so the encoded forms are not canonical. | Rejected |
| C. Guess the form in chat-api (decode only when the result is a valid name) | Heuristic: `%25` and `%5C` decode to valid characters | Small, but ambiguous | Rejected: still double-decodes `%25` and `%5C` |
| D. Conservative baseline: share fix only, leave `%` names broken | Partial | Smallest | Rejected by the owner: existing conversations must open |

## Rollback / backward compatibility

- **No data migration and no API shape change.** For every name DIAL Chat creates, the requests are unchanged.
- **Revert.** Reverting the change restores the old double decode. Nothing is persisted in a new format, apart from viewed-id entries for `%`-named conversations, which were broken before anyway.
- **Mixed versions.** A front-end and chat-api from different versions are not supported for `%` names. They are deployed together.

## Capabilities

### New Capabilities

- `conversation-path-forms`: the contract for the form a conversation id or path has at each hop (Core list url, route, front-end to chat-api `path`, chat-api to Core, scheduler run id, viewed-id storage), and the rule that it is decoded exactly once.

### Modified Capabilities

- `dial-resource-path-encoding`: conversation services encode a front-end-supplied `path` with `encodePlainDialResourcePath`; `encodeDialResourcePath` stays only where the input is a Core-encoded url.
- `conversation-share`: related `files/...` resources are canonicalised (decoded once, then encoded) before deduplication, the bucket filter and `shareResource`.

## Impact

- **chat-api:**
  - `common/utils/encode-dial-path.ts` (the helper stays; call sites move);
  - conversations services: persistence, lifecycle, streaming, publish, publish dependencies, published-folder attachments, background generation, conversation service viewed marking;
  - `scheduled-task-unread/` and the regular read state;
  - `scheduled-tasks/` mapper;
  - `share/utils/share-resource.util.ts` and the share invitation service.
- **apps/chat:**
  - `pages/Conversation/Conversation.tsx`;
  - `app/app.tsx` (active id);
  - `context/ActiveScheduledTaskContext.tsx`;
  - `context/ConversationsContext.tsx` callers;
  - conversation row actions.
- **libs/chat-hooks:** `getConversationPath` documentation and tests. Its behaviour (strip the bucket, decode once) stays, and no host knowledge enters the lib: the raw route path is read in `apps/chat` and passed in as a value.
- **APIs:** no endpoint, DTO or OpenAPI change. The documented meaning of the conversation `path` query/body field becomes "plain path, not percent-encoded".
- **i18n / UI:** no new user-visible strings, no new UI and no loading surface.
- **Scope note:** this touches a shared lib (`libs/chat-hooks`, documentation and tests only) and the global `ConversationsContext` callers; no new context.
