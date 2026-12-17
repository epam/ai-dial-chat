## MODIFIED Requirements

### Requirement: GET /api/v1/conversations fetches a conversation from the correct DIAL Core bucket

The backend SHALL expose `GET /api/v1/conversations` accepting a `path` query parameter (`@IsString @MinLength(1)`). The `path` encodes both the DIAL Core bucket and the resource name as `{bucket}/{conversationName}`. The service MUST extract the bucket as the first `/`-delimited segment and the resource name as the remainder, for ALL paths — including those that begin with a bucket that is neither the session bucket nor the public bucket.

If `path` contains no `/`, the session bucket is used as a fallback (backward-compatible with legacy callers that strip the bucket before sending). This allows users to open their own conversations, as well as public and shared conversations whose bucket differs from the session bucket.

```
path = "userBucket/gpt-4o__title"   →  getConversation("userBucket", "gpt-4o__title")
path = "public/gpt-4o__title"       →  getConversation("public", "gpt-4o__title")
path = "otherBucket/name"           →  getConversation("otherBucket", "name")
path = "name"                       →  getConversation(sessionBucket, "name")  [legacy]
```

DIAL Core's sharing mechanism grants READ access to the resource at its original path using the requesting user's auth token, so no special headers or bucket substitution are needed for shared or public conversations.

`resolveConversationLocation` in `apps/chat-api/src/conversations/utils/conversation.utils.ts` is the single implementation point for this routing logic, called directly by `ConversationPersistenceService`, `ConversationStreamingService`, and `ShareInvitationService`; `ConversationListingService` reaches it through `ConversationPersistenceService.getStoredConversation`. `ConversationLifecycleService` does not use it (`duplicateConversation` splits the bucket off the source path inline, and create/delete use the session bucket), and `ConversationPublishService` deliberately reads from the session bucket only. It MUST NOT fall back to the session bucket when the first path segment is neither the session bucket nor `public` — it SHALL extract and use that segment as the target bucket.

**Frontend behaviour.** `GET /api/v1/conversations?path=...`'s `path` query param MUST include the bucket — unlike `saveConversation`'s/`streamCompletion`'s `path` body field, which is bucket-stripped and operates on the user's own copy only. Callers MUST apply the normalization matching the target endpoint's contract:

- For `saveConversation`, `streamCompletion`, `stopCompletion`, `deleteConversation`, `watchConversation`, `renameConversation`, `generateConversationTitle`, `duplicateConversation` (every endpoint whose contract is bucket-stripped): `getConversationPath(conversationId)` (`libs/chat-hooks/src/conversation/useConversationStream/conversation-path.ts`) strips the bucket prefix, then decodes the remainder with the shared `safeDecodeURI` (`libs/chat-hooks/src/shared/string-utils.ts` — try/catch, fall back to the original string on failure; `safeDecodeURIComponent` is an alias of it).
- For every `getConversation` call site, decode the **full** id (bucket included, no stripping), since `GET /api/v1/conversations` needs the bucket to resolve the correct DIAL Core bucket per the routing table above:
  - `useConversationStream`'s post-stream/resume refresh calls `safeDecodeURI` on the full id;
  - `useConversationExport` calls a host-supplied `normalizeConversationPath` callback, which `useConversationTransfer` (`apps/chat/src/hooks/conversation-panel/useConversationTransfer.ts`) implements as `safeDecodeURIComponent(normalizeConversationId(id))`;
  - `ConversationsContext`'s `watchForDisplayNameUpdate` and the `Conversation` page's initial load call `toConversationRequestId` (`apps/chat/src/constants/routes.ts`), which strips the `conversations/` prefix and decodes each `/`-delimited segment exactly once. The page reads its id with `getRouteConversationId(pathname)`, still encoded, rather than from the router's wildcard param, because the router's decode would turn a name that literally contains `%2F` into a different path.

**Why the decode step exists at all.** `POST /api/v1/conversations`'s `deploymentId` MUST be percent-encoded by the caller when it contains reserved characters (see `IsDialResourceId` in the `POST /api/v1/conversations` requirement); the response `id` field is built by concatenating that (possibly percent-encoded) `deploymentId` directly with an otherwise-raw message-derived name and uuid, without decoding it first — so `conversation.id` can contain a percent-encoded fragment mixed with raw text. Every caller passes the normalized result into an API client that percent-encodes the whole value exactly once. Without the decode step, an already-encoded fragment gets double-encoded on the wire (e.g. `%20` → `%2520`) and DIAL Core rejects the request with 400. The backend takes the decoded value as a plain path and encodes it exactly once with `toConversationRequestPath` when it reads or persists the conversation; it never decodes it again, so a name that literally contains `%25` survives. Passing the bucket-**stripped** `getConversationPath` result to `getConversation` is an equally invalid variant of this bug: it 400s specifically for Quick App conversations, whose deployment-id segment (`applications/{bucket}/{appName}`) itself contains a slash, so DIAL Core resolves the wrong resource once the leading session-bucket segment is missing.

#### Scenario: getConversationPath decodes an already-percent-encoded deployment-id fragment

- **WHEN** `conversation.id` is `"bucket/applications/catalog/My%20App__0.0.1__Hello there__uuid"` (the deploymentId segment was percent-encoded at create time; the message-derived segment is raw)
- **THEN** `getConversationPath` returns `"applications/catalog/My App__0.0.1__Hello there__uuid"` (fully decoded, bucket stripped), for use with `saveConversation`/`streamCompletion`/etc.

#### Scenario: getConversationPath leaves genuinely raw text with a literal "%" unchanged

- **WHEN** `conversation.id` is `"bucket/gpt-4o__50% off__uuid"` (the `%` is not part of a valid percent-encoding triple)
- **THEN** `decodeURIComponent` throws internally and `getConversationPath` falls back to returning the path unchanged: `"gpt-4o__50% off__uuid"`

#### Scenario: safeDecodeURIComponent decodes the full id for getConversation, keeping the bucket

- **WHEN** `conversation.id` is `"bucket/applications/bucket/My%20App__0.0.1__Hello there__uuid"`
- **THEN** `safeDecodeURIComponent(conversation.id)` returns `"bucket/applications/bucket/My App__0.0.1__Hello there__uuid"` (fully decoded, bucket retained), so `GET /api/v1/conversations?path=...` both resolves the correct bucket and encodes the value exactly once

**Building the `/conversations/:id` browser route.** `apps/chat/src/constants/routes.ts`'s `getConversationRoute(id)` builds the client-side navigable URL from a `conversation.id` that may contain the same mixed-encoding pattern described above. It SHALL decode each `/`-delimited segment with the same safe `decodeURIComponent` before re-encoding it once with `encodeURIComponent`, rather than encoding the raw segment directly — a raw segment can already be percent-encoded (the deployment-id fragment), and encoding it a second time produces a double-encoded URL that the router's single automatic decode-on-navigation cannot undo, so the subsequent `GET /api/v1/conversations?path=...` request 400s.

#### Scenario: getConversationRoute decodes a segment before re-encoding it once

- **WHEN** `getConversationRoute` is called with `"tenant/applications/catalog/Team%2FApp%20One__0.0.1__title"`
- **THEN** it returns `"/conversations/tenant/applications/catalog/Team%2FApp%20One__0.0.1__title"` — the segment is decoded then re-encoded exactly once, not compounded into `Team%252FApp%2520One`

#### Scenario: Own conversation is fetched from the session bucket

- **WHEN** the URL param is `"userBucket/gpt-4o__title__uuid"` and the session bucket equals `"userBucket"`
- **THEN** the service calls `client.getConversation("userBucket", "gpt-4o__title__uuid")` and returns 200

#### Scenario: Public conversation is fetched from the public bucket

- **WHEN** the path is `"public/gpt-4o__title__uuid"`
- **THEN** the service calls `client.getConversation("public", "gpt-4o__title__uuid")` and returns 200

#### Scenario: Shared conversation is fetched from the originating bucket

- **WHEN** the path is `"otherUserBucket/gpt-4o__title__uuid"` and the user has been granted access via the sharing mechanism
- **THEN** the service calls `client.getConversation("otherUserBucket", "gpt-4o__title__uuid")` and returns 200

#### Scenario: Path with no slash falls back to session bucket

- **WHEN** the path is `"some-conversation-name"` with no `/`
- **THEN** the service calls `client.getConversation(sessionBucket, "some-conversation-name")` and returns 200
