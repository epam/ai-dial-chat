# Spec Delta

## MODIFIED Requirements

### Requirement: `SharePopover` draws only the link as a skeleton while it is created

`SharePopover` (`libs/share/src/components/SharePopover/SharePopover.tsx`), for a conversation and for a catalog entity alike, SHALL follow the `loading-skeletons` capability while `isLoading` is `true`. The loaded data is the link: the URL field in the link view (`LinkView`), the QR code in the QR view and the expiry note. Each view's link slot SHALL hold one kit `SkeletonShimmer` timed by `useSkeletonTiming(isLoading, { crossfade: true })` — a full-width `SkeletonTone.Sunken` bar the height of the URL field, or a block the size of the `QrCode` frame — with the link crossfading in once loading ends; the expiry note SHALL appear only with the link. The header, the access control, the visibility note, the link pill and the Copy and QR action buttons SHALL stay rendered, the buttons disabled until the link is there. The optional `dependenciesSlot` is rendered by the host and owns its own loading state, as defined by `share-dependencies`; the popover only places it. While a link for a newly selected access level is created, the access trigger and the visibility note SHALL show the level the user selected, not the link being replaced. The loading text (`labels.loadingLabel`, filled by the app with `t(ShareI18nKeys.LoadingLabel)`) SHALL be set in the popover's always-mounted status region only while the skeleton is drawn (`showSkeleton`). The error SHALL replace the link only once a drawn skeleton has met its minimum time. The popover SHALL expose no skeleton colour (`SharePopoverColors` has no `skeletonColor`).

#### Scenario: The access control stays usable while the link loads

- **WHEN** `SharePopover` renders with `isLoading: true`
- **THEN** the access control and the notes are rendered, Copy is disabled, the URL field is absent and only the link slot is busy

#### Scenario: Changing the access level keeps the control and shows the choice

- **GIVEN** a loaded link with view access
- **WHEN** the user selects "Can edit" and the host starts creating the new link
- **THEN** the access control stays mounted and reads "Can edit", and the previous URL is not shown

#### Scenario: A fast link is not announced

- **WHEN** the link arrives within `SKELETON_DELAY_MS`
- **THEN** no skeleton is drawn and the loading text is never set

#### Scenario: The dependencies slot is placed after the expiry note

- **WHEN** a host passes `dependenciesSlot`
- **THEN** its content renders below the expiry note, is capped in height so its lists scroll their own rows, and the popover's own status region does not repeat the slot's loading text

### Requirement: Conversation share reuses the existing generic share-link endpoint

No new backend endpoint is introduced. `ShareConversationPopoverContainer` SHALL reach `POST /api/v1/share` through `useShareLink(shareApi, itemId)`, which calls the injected generated client's `shareApi.createShareLink({ createShareLinkDto: { itemId, access } })` directly, passing the conversation's DIAL Core resource path as `itemId` and `access: [ShareLinkAccess.View]`.

The backend `POST /api/v1/share` (`apps/chat-api/src/share/share.controller.ts`) `@ApiOperation.description` SHALL be updated to state it creates a share link "for a DIAL Core resource (catalog entity or conversation)", replacing the catalog-only wording. `CreateShareLinkDto` is unchanged; the response gains the optional `dependencies` field and an `item` query on its `url`, and the endpoint gains the `422` answer, all defined by `share-dependencies`; the response is otherwise unchanged. Conversation-specific related-resource resolution is defined below; resources that are neither a conversation nor an application continue to be proxied directly without an additional lookup.

#### Scenario: Conversation itemId is accepted by the existing endpoint

- **WHEN** `POST /api/v1/share` is called with `{ itemId: '<owned-conversation-path>', access: ['view'] }`
- **THEN** the request is validated, the conversation and its related resources are resolved server-side, and all resolved resources are included in the request proxied to DIAL Core

#### Scenario: Non-conversation, non-application itemId requires no related-resource lookup

- **WHEN** `POST /api/v1/share` is called with a toolset, skill, model, or prompt `itemId`
- **THEN** the backend does not call DIAL Core's conversation-read or application-read API and proxies the resolved `itemId` directly to the sharing API

#### Scenario: Swagger description reflects conversation support

- **WHEN** the OpenAPI spec is generated (`npm run openapi`)
- **THEN** the `createShareLink` operation description mentions conversations as a valid shareable resource

### Requirement: Sharing an application includes its attached prompt resources

Before calling DIAL Core's `shareResource`, `ShareInvitationService.createShareLink` (`apps/chat-api/src/share/invitation/share-invitation.service.ts`, to which the `ShareService` facade delegates), through the share dependency collector, SHALL load a quick app whose resolved resource URL starts with `applications/`. The read SHALL parse `applications/{bucket}/{path}` via `parseDialApplicationResource` (`apps/chat-api/src/common/utils/dial-application-resource.ts`) into the `bucket`/`path` pair, call `getCustomApplication(bucket, path)`, and forward the caller's bearer token — the same resolution `buildApplicationDetails` already uses.

The service SHALL collect unique DIAL prompt resource URLs from `application_properties.skills[]` entries whose `type` is exactly `'dial-prompt'`. Only entries whose `url` is a DIAL Core prompt resource url (`prompts/{bucket}/{path}`, per `isPromptResourceUrl`) are shareable. The `orchestrator.system_prompt` (`type: 'custom'`, inline content), `contexts[]` (file resources) and every other skill kind carry no separate DIAL resource through these fields and SHALL NOT be added by them. An entry of `tool_sets[]` or any other field is granted only when the application's schema marks it `dial:resource` and its value is a DIAL Core resource url, under `share-dependencies`; an inline entry adds nothing. Deduplication is by exact url string, in first-seen order.

The service SHALL also collect the application's uploaded icon via `collectApplicationIconResourceUrl` (`apps/chat-api/src/share/utils/share-resource.util.ts`): the top-level `iconUrl` (falling back to `icon_url`) when it is a DIAL file resource (`files/{bucket}/{path}`), with any query string or `#`-fragment stripped and any `..` traversal segment rejected. Absolute URLs and theme icon names carry no DIAL resource and SHALL NOT be added. Without this grant the recipient cannot download an icon stored in the author's private bucket and sees no icon ([#9317](https://github.com/epam/ai-dial-chat/issues/9317)).

The application resource SHALL remain the first item in `shareResource.resources`, followed by each unique related prompt resource, the other dependencies defined by `share-dependencies`, and then the icon file. Every related prompt, the icon and every other dependency SHALL receive the same resolved permissions as the application (`READ` for view access, `READ` and `WRITE` for edit access).

A referenced prompt whose bucket (`getResourceBucket`, segment `[1]` of a `prompts/{bucket}/...` url) is not the application's own bucket SHALL NOT be sent to DIAL Core and SHALL NOT fail the share. This covers two distinct cases: a prompt in another user's private bucket — DIAL Core rejects a single share request mixing more than one owning bucket, and the caller cannot grant access to a resource it doesn't own — which is reported in `notShared` with reason `notOwned`; and a prompt in the public/organization bucket (`PUBLIC_BUCKET`, `apps/chat-api/src/conversations/constants/conversation.constants.ts`), which is excluded for a different reason: `public` is DIAL Core's globally-readable bucket, already accessible to every authenticated user without a grant, and is not an owned resource `shareResource` can create an ACL entry for. Including a public-bucket resource in the request makes DIAL Core reject the whole batch with `"Incorrect resource link provided prompts/public/..."`; it is therefore in neither list.

The application pre-read is best-effort: it MUST NOT block sharing the application itself. If the read throws, returns an upstream error, or returns no data (an empty body, or a plain custom application with no `application_properties`), the failure SHALL be logged as a warning and the share SHALL proceed with the application resource alone — no related prompts, no failure — and the answer SHALL report `isComplete: false` when the read failed (a plain custom application with no properties has nothing to read and reports `isComplete: true`). When only the application's type schema cannot be fetched, the prompts and the icon, which come from the application body, SHALL still be granted. Before this related-resource lookup existed, an `applications/...` itemId could be shared as long as `shareResource` succeeded; the pre-read never gates that baseline path. The attached prompts are an enhancement on top of it, not a precondition.

#### Scenario: Attached dial-prompt is shared alongside the application

- **GIVEN** an owned quick app references `prompts/owner-bucket/My prompt` via a `dial-prompt` skill
- **WHEN** a view share link is created for `applications/owner-bucket/My%20App__1.0`
- **THEN** `shareResource.resources` contains the application first and `prompts/owner-bucket/My prompt` second, both with `permissions: ['READ']`

#### Scenario: Dependencies follow the edit access of the application

- **GIVEN** an owned quick app references an own prompt via a `dial-prompt` skill and an own toolset marked `dial:resource`
- **WHEN** a share link with edit access is created for it
- **THEN** the application, the prompt, the toolset and the icon all have `READ` and `WRITE`

#### Scenario: Duplicate prompt references are shared once

- **GIVEN** the same prompt url appears in multiple `dial-prompt` skill entries alongside a `type: 'custom'` skill
- **WHEN** a share link is created
- **THEN** the prompt url appears exactly once in `shareResource.resources` and the custom skill contributes nothing

#### Scenario: Cross-bucket private prompt is dropped

- **GIVEN** a quick app references `prompts/other-user-bucket/theirs` via a `dial-prompt` skill
- **WHEN** a share link is created for `applications/owner-bucket/my-app__1.0`
- **THEN** `prompts/other-user-bucket/theirs` is omitted from `shareResource.resources`, is listed in `notShared` with reason `notOwned`, and the share still succeeds

#### Scenario: Public-bucket prompt is excluded

- **GIVEN** a quick app references `prompts/public/shared` via a `dial-prompt` skill
- **WHEN** a share link is created for `applications/owner-bucket/my-app__1.0`
- **THEN** `prompts/public/shared` is omitted from `shareResource.resources`, is in neither list, and the share still succeeds

#### Scenario: Uploaded icon is shared alongside the application

- **GIVEN** an owned quick app has `iconUrl: 'files/owner-bucket/icons/app%20icon.png'`
- **WHEN** a view share link is created for `applications/owner-bucket/my-app__1.0`
- **THEN** `shareResource.resources` contains the icon file after the application, its prompts and its other dependencies, with `permissions: ['READ']`

#### Scenario: Icon outside the app bucket or not a DIAL file is excluded

- **GIVEN** a quick app's icon is `files/public/...`, `files/other-bucket/...`, an absolute URL, or a theme icon name
- **WHEN** a share link is created for `applications/owner-bucket/my-app__1.0`
- **THEN** no icon resource is added to `shareResource.resources` and the share still succeeds

#### Scenario: Inline tool set entry adds nothing

- **GIVEN** a quick app has a `tool_sets[]` entry that holds configuration and no DIAL toolset url
- **WHEN** a share link is created
- **THEN** nothing is added to `shareResource.resources` for that entry

#### Scenario: Application pre-read failure degrades to app-only sharing without blocking

- **WHEN** DIAL Core rejects or fails the application read performed before sharing
- **THEN** the failure is logged as a warning, the share proceeds with the application resource alone (no related prompts), `shareResource` is still called, and the answer has `isComplete: false`

### Requirement: Sharing a conversation includes its related DIAL file resources

Before calling DIAL Core's `shareResource`, `ShareInvitationService.createShareLink` (`apps/chat-api/src/share/invitation/share-invitation.service.ts`), through the share dependency collector, SHALL load a conversation whose resolved resource URL starts with `conversations/`. The read SHALL use the owning bucket and encoded bucket-relative path derived from the conversation resource URL, and SHALL forward the caller's bearer token.

The service SHALL collect unique DIAL file resource URLs from:

- message-level `custom_content.attachments`;
- `custom_content.stages[].attachments`;
- citation attachments at `custom_content.annotations[].body.source.attachment`.

Both `url` and `reference_url` fields SHALL be considered. Only URLs starting with `files/` are shareable DIAL resources; public/external URLs and inline `data` attachments SHALL NOT be added to the sharing request. A URL fragment such as `#page=2` identifies a view within a file rather than a distinct resource and SHALL be removed before deduplication and sharing.

The conversation resource SHALL remain the first item in `shareResource.resources`, followed by each unique related file resource in first-seen order, and then by the applications, toolsets and skills defined by `share-dependencies`. Every related resource SHALL receive the same resolved permissions as the conversation (`READ`: a conversation link is view-only).

If the conversation read throws, returns an upstream error, or returns no conversation data, link creation SHALL fail through the existing DIAL error-mapping behavior and `shareResource` SHALL NOT be called with an incomplete resource set.

#### Scenario: Message attachments are shared with the conversation

- **GIVEN** an owned conversation references `files/owner-bucket/report.pdf` in a message attachment
- **WHEN** a view-only share link is created for that conversation
- **THEN** `shareResource.resources` contains the conversation first and `files/owner-bucket/report.pdf` second, both with `permissions: ['READ']`

#### Scenario: Duplicate references are shared once

- **GIVEN** the same DIAL file URL appears in multiple messages, stages, or citations
- **WHEN** a share link is created
- **THEN** the file URL appears exactly once in `shareResource.resources`

#### Scenario: Reference fragment is removed

- **GIVEN** an attachment has `reference_url: 'files/owner-bucket/source.pdf#page=2'`
- **WHEN** a share link is created
- **THEN** the related resource is shared as `files/owner-bucket/source.pdf`

#### Scenario: Non-DIAL and inline attachments do not become shared resources

- **GIVEN** a conversation contains an HTTPS attachment URL and an inline `data` attachment
- **WHEN** a share link is created
- **THEN** neither attachment is added to `shareResource.resources`

#### Scenario: Conversation lookup failure prevents a partial invitation

- **WHEN** DIAL Core rejects or fails the conversation read performed before sharing
- **THEN** link creation fails through the existing DIAL error mapper and `shareResource` is not called

### Requirement: Related file resources outside the conversation's own bucket are dropped

The share dependency collector SHALL filter the collected related file resource URLs to only those whose bucket (segment `[1]` of a `files/{bucket}/...` url, compared after percent-decoding) matches the conversation's own resolved bucket; a file whose bucket differs only in encoding is the conversation's own file and is never lost from both lists. A related file in another user's private bucket SHALL NOT be sent to DIAL Core and SHALL NOT cause the whole share request to fail; it is reported in the answer's `notShared` list with reason `notOwned`. A related file in the public bucket is dropped without being reported. The two reasons follow.

A conversation duplicated from someone else's shared conversation keeps referencing the original owner's files in its messages — duplication copies the conversation into the caller's own bucket, but never copies the attachments it references. DIAL Core's `shareResource` rejects any single request whose `resources` mix more than one owning bucket, answering 400 with `"You're not allowed to share resources of different owners in a single request"`. The caller also does not own a file left behind in another user's bucket, so it is not theirs to grant access to regardless; the sharer is told instead of the file vanishing from the link without a trace.

A related file in the public/organization bucket (`PUBLIC_BUCKET`, `apps/chat-api/src/conversations/constants/conversation.constants.ts`) is dropped too, for a different reason: `public` is DIAL Core's globally-readable bucket, already accessible to every authenticated user without a grant, and is not an owned resource `shareResource` can create an ACL entry for. Including a public-bucket resource in the request makes DIAL Core reject the whole batch with `"Incorrect resource link provided files/public/..."`, even though the file itself is reachable and opens fine from within the conversation. It needs no grant, so it is in neither list.

#### Scenario: A file left in the original owner's bucket is excluded

- **GIVEN** a conversation was duplicated from a shared conversation and now lives in the caller's own bucket
- **AND** one of its message attachments still references `files/original-owner-bucket/report.pdf`
- **WHEN** a share link is created for the duplicated conversation
- **THEN** `shareResource.resources` contains only the conversation itself — `files/original-owner-bucket/report.pdf` is not included
- **AND** that file is listed in `notShared` with reason `notOwned`
- **AND** the request to DIAL Core succeeds

#### Scenario: Files in the conversation's own bucket are still shared

- **GIVEN** an owned conversation references `files/{same-bucket}/report.pdf`, where `{same-bucket}` matches the conversation's own bucket
- **WHEN** a share link is created
- **THEN** `shareResource.resources` includes that file alongside the conversation, as before

#### Scenario: Files in the public/organization bucket are excluded

- **GIVEN** an owned conversation references `files/public/template.pdf`
- **WHEN** a share link is created
- **THEN** `shareResource.resources` contains only the conversation itself — `files/public/template.pdf` is not included
- **AND** that file is in neither list
- **AND** the request to DIAL Core succeeds

### Requirement: Accepting an invitation peeks the shared resource before accepting it

`ShareInvitationService.acceptInvitation` (`apps/chat-api/src/share/invitation/share-invitation.service.ts`) SHALL resolve the shared resource's `itemId` from a **peek** call to DIAL Core's `getInvitation(invitationId)` **without** the `accept` query parameter, before issuing a **separate** call with `accept=true` to perform the actual grant. The accepting call's response body SHALL NOT be relied upon for `itemId` resolution — DIAL Core returns an empty body (`Content-Length: 0`, no `error`) for the accepting call once the grant succeeds, even though its documented schema for `GET /v1/invitations/{id}` claims a full `Invitation` payload on any `200`.

Both calls SHALL forward the caller's DIAL Core access token via `Authorization: Bearer <token>`. An `error` response or thrown network/timeout error from either call SHALL map through the existing `mapDialHttpStatus`/`handleDialFetchError` machinery with a call-specific context string (`'peek invitation'` / `'accept invitation'`) for diagnosability — **except** when the accepting call returns `400` with a body indicating the caller already owns the resource (DIAL Core's own wording: a string containing `"already belong"`, e.g. `"Resource <id> already belong to you"`). DIAL Core returns this when the invited user opens their own share link, or re-opens a link they already accepted; the resource is already accessible to them, so `acceptInvitation` SHALL treat this specific case as a successful accept rather than throwing — proceeding to cache invalidation and summary resolution exactly as it does for a genuine `200`, using the `itemId` already resolved from the peek call. If the peek call succeeds but returns a `resources` array with no resolvable primary resource URL, `acceptInvitation` SHALL throw `BadGatewayException('DIAL Core returned an invitation with no shared resource')` without attempting the accepting call.

The `itemId` SHALL be the URL of the **primary resource** in the peek response. When the accept request carries the optional `itemId` query parameter (the `item` value of the share link, see `share-dependencies`) and it names a resource of the peeked invitation (compared after percent-decoding), that resource is the primary resource; a value that is malformed or names none of them is ignored and never fails the accept. Otherwise — a link created before the hint existed, or a hint that names nothing in the invitation — it is the first resource of the highest-priority kind present, in the order conversation, project, application, skill, toolset, prompt, file, and within one kind the first in the response. Priority makes the choice stable for every invitation shape created before the hint existed (a conversation with files, an application with prompts and an icon). DIAL Core does not guarantee resource array order; `itemId` MUST NOT be assumed to be at index 0.

#### Scenario: Peek call resolves itemId from the primary (non-file) resource

- **WHEN** `acceptInvitation(accessToken, invitationId, userSub)` is called for a valid, unexpired invitation whose `resources` contains a conversation URL at a non-zero index and file URLs elsewhere
- **THEN** DIAL Core's `getInvitation` is called first without `accept`, and the conversation, the highest-priority kind present, becomes the returned `itemId`
- **AND** DIAL Core's `getInvitation` is called a second time with `accept=true`
- **AND** the accepting call's response body (or absence of one) does not affect the returned `itemId`

#### Scenario: The hint picks the item among several non-file resources

- **GIVEN** an invitation whose `resources` holds a toolset, an agent application and the shared application in that order
- **WHEN** `acceptInvitation` is called with `itemId` of the shared application
- **THEN** the returned `itemId` is the shared application

#### Scenario: A hint that names nothing falls back

- **WHEN** `acceptInvitation` is called with an `itemId` that is not a resource of the invitation
- **THEN** the item is chosen as without a hint and the call does not fail

#### Scenario: Without a hint the kind decides, not the order

- **GIVEN** an invitation whose `resources` holds a prompt, a file and an application in that order
- **WHEN** `acceptInvitation` is called without `itemId`
- **THEN** the application is the item

#### Scenario: File-first resource order does not corrupt the itemId

- **WHEN** the peek response has `resources[0].url` starting with `files/` and `resources[1].url` starting with `conversations/`
- **THEN** `resources[1].url` is used as `itemId`, not the file path

#### Scenario: Empty-bodied accept response no longer produces a 502

- **WHEN** the accepting call (`accept=true`) returns `200` with an empty body
- **THEN** `acceptInvitation` still resolves successfully with the `itemId` obtained from the earlier peek call

#### Scenario: Invitation with no shared resource fails at the peek step

- **WHEN** the peek call succeeds but its `resources` array is empty
- **THEN** `acceptInvitation` throws `BadGatewayException` and the accepting call is never issued

#### Scenario: Upstream error on either call maps to the correct HTTP status

- **WHEN** either the peek or the accept call returns a DIAL Core error status (e.g. 404) other than the already-owned `400` case
- **THEN** the corresponding Nest exception is thrown (e.g. `NotFoundException` for 404), tagged with which call failed in the log message

#### Scenario: Opening your own share link (or re-accepting an already-accepted one) succeeds instead of erroring

- **WHEN** the accepting call returns `400` with an error body containing `"already belong"` (case-insensitive)
- **THEN** `acceptInvitation` does not throw, logs that the resource is already owned by the user, and returns normally with `itemId` (and, when resolvable, `sharedDeployment`/`sharedToolset`) exactly as it would for a fresh accept — so the frontend still opens the item's details panel instead of showing an error notification

#### Scenario: A different 400 accept error still fails the call

- **WHEN** the accepting call returns `400` with an error body that does not indicate the resource is already owned (e.g. an expired invitation)
- **THEN** `acceptInvitation` throws `BadRequestException`, matching pre-existing behavior for other `400` responses

#### Scenario: An expired or missing invitation carries a machine-readable code

- **WHEN** either the peek or the accepting call returns `404` (DIAL Core purges an expired invitation on read and answers "Invitation <id> is not found", indistinguishable from a revoked or never-existing one)
- **THEN** `acceptInvitation` throws `NotFoundException` whose body carries `code: shareInvitationNotFound` (`ShareInvitationErrorCode.NotFound`), and `SharedInvitationPage` shows the `share.invitationNotFound` translation key's text without a Request ID instead of the backend message

#### Scenario: An invitation over its accepted-users limit carries a code and the conversation title

- **WHEN** the accepting call returns `400` with an error body containing `"number of accepted users"` (DIAL Core's "Limit is exceeded on the number of accepted users for the invitation/resource: …")
- **THEN** `acceptInvitation` throws `BadRequestException` whose body carries `code: shareInvitationAcceptedUsersLimitReached` and, when the shared resource is a conversation, `itemName` set to the title parsed from its url by `getSharedConversationTitle`; `SharedInvitationPage` shows the `share.invitationUsersLimitReached` translation key's text with that name, or the `share.invitationUsersLimitReachedUnnamed` translation key's text when no name is sent
