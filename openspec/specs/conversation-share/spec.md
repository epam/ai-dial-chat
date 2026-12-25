# conversation-share Specification

## Purpose

Lets a user share a conversation (view-only) or a catalog entity (view or edit access) via a link that another user can open to accept an invitation and gain access to the shared resource through DIAL Core's resource-sharing API.

## Requirements

### Requirement: `ShareConversationPopoverContainer` creates a view-only share link for a conversation

`apps/chat/src/components/ShareConversationPopoverContainer/ShareConversationPopoverContainer.tsx` SHALL export a memoized `FC<Props>` where `Props` is:

```ts
interface Props {
  conversationPath: string;
  onClose: () => void;
}
```

The container itself only needs the resource path to create the link; the caller (`ConversationPanelView`) is responsible for tracking which conversation ID the open popover belongs to in its own state.

`ConversationPanelView` SHALL host the container inside the 2.0 kit `Popup` (`size={PopupSize.Sm}`, `hideClose`, `headerClassName="hidden"`), rendered only when `OverlayFeature.ConversationsSharing` is enabled — a centered modal, not an anchored dropdown, since `ConversationPanelView` has no ref to the row's "..." trigger (owned by `libs/conversation-panel`) to anchor to, and `SharePopover` has no close control of its own. `Popup` renders its own header row even with no `header` prop; `hideClose` + `headerClassName="hidden"` collapse it so `SharePopover`'s own title/QR-toggle row is the only header shown. Dismissal relies on the `Popup`'s outside-click close and `SharePopover`'s own Escape handling — there is no dedicated close (X) button.

The container SHALL:
1. Call `useShareLink(shareApi, conversationPath)` from `@epam/ai-dial-chat-hooks` (`libs/chat-hooks/src/useShareLink/useShareLink.ts`), passing the app's configured `shareApi` from `apps/chat/src/server-api/api-client.ts`, to resolve `{ data, isLoading, error }`.
2. Render `<SharePopover>` from `@epam/ai-dial-share` with `url={data?.url}`, `isLoading`, `error`, `access={[ShareLinkAccess.View]}`, `canEditAccess={false}`, `onClose`, and a fully translated `labels` object (mirroring `SharePopoverContainer`'s `labels` shape).
3. NOT pass `onAccessChange` (or pass a no-op) since `canEditAccess={false}` means the access dropdown is never rendered.
4. NOT import `@epam/ai-dial-catalog` or any catalog-specific type.

#### Scenario: Opening the popover creates a view-only link

- **WHEN** `ShareConversationPopoverContainer` mounts with a valid `conversationPath`
- **THEN** `useShareLink` is called with the app's `shareApi` and `conversationPath` as `itemId`
- **AND** the rendered `SharePopover` receives `canEditAccess={false}`

#### Scenario: Loading state is shown while the link is being created

- **WHEN** `useShareLink` reports `isLoading: true`
- **THEN** `SharePopover` renders its loading state (no URL, no error), as described in "`SharePopover` draws only the link as a skeleton while it is created" below

#### Scenario: Error state is shown when link creation fails

- **WHEN** `useShareLink` reports a non-null `error`
- **THEN** `SharePopover` renders its error state using that error

#### Scenario: Closing the popover invokes onClose

- **WHEN** the popover's close control is activated
- **THEN** the `onClose` prop is called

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
- **THEN** its content renders below the expiry note, is capped in height and is the slot's only vertical scroller (its headings and lists scroll together), and the popover's own status region does not repeat the slot's loading text

### Requirement: Conversation share reuses the existing generic share-link endpoint

No new backend endpoint is introduced. `ShareConversationPopoverContainer` SHALL reach `POST /api/v1/share` through `useShareLink(shareApi, itemId)`, which calls the injected generated client's `shareApi.createShareLink({ createShareLinkDto: { itemId, access } })` directly, passing the conversation's DIAL Core resource path as `itemId` and `access: [ShareLinkAccess.View]`.

The backend `POST /api/v1/share` (`apps/chat-api/src/share/share.controller.ts`) `@ApiOperation.description` SHALL be updated to state it creates a share link "for a DIAL Core resource (catalog entity or conversation)", replacing the catalog-only wording. `CreateShareLinkDto` is unchanged; the response gains the optional `dependencies` field and, for an application only, an `item` query on its `url`, and the endpoint gains the `422` answer, all defined by `share-dependencies`; the response is otherwise unchanged. Conversation-specific related-resource resolution is defined below; resources that are neither a conversation nor an application continue to be proxied directly without an additional lookup.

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

The service SHALL collect unique DIAL prompt resource URLs from `application_properties.skills[]` entries whose `type` is exactly `'dial-prompt'`. Only entries whose `url` is a DIAL Core prompt resource url (`prompts/{bucket}/{path}`, per `isPromptResourceUrl`) are shareable. The `orchestrator.system_prompt` (`type: 'custom'`, inline content), `contexts[]` (file resources) and every other skill kind carry no separate DIAL resource through these fields and SHALL NOT be added by them. An entry of `tool_sets[]`, `contexts[]` or any other field is granted only when DIAL Core's dependency listing names it as a first-level dependency of the application, under `share-dependencies`; an inline entry adds nothing. Deduplication is by exact url string, in first-seen order.

The service SHALL also collect the application's uploaded icon via `collectApplicationIconResourceUrl` (`apps/chat-api/src/share/utils/share-resource.util.ts`): the top-level `iconUrl` (falling back to `icon_url`) when it is a DIAL file resource (`files/{bucket}/{path}`), with any query string or `#`-fragment stripped and any `..` traversal segment rejected. Absolute URLs and theme icon names carry no DIAL resource and SHALL NOT be added. Without this grant the recipient cannot download an icon stored in the author's private bucket and sees no icon ([#9317](https://github.com/epam/ai-dial-chat/issues/9317)).

The application resource SHALL remain the first item in `shareResource.resources`, followed by each unique related prompt resource, the other dependencies defined by `share-dependencies`, and then the icon file. Every related prompt, the icon and every other dependency SHALL receive `READ` only, whatever access the request names, as defined by `share-dependencies`; the application itself keeps the permissions of the request (`READ` for view access, `READ` and `WRITE` for edit access).

A referenced prompt whose bucket (`getResourceBucket`, segment `[1]` of a `prompts/{bucket}/...` url) is not the application's own bucket SHALL NOT be sent to DIAL Core and SHALL NOT fail the share. This covers two distinct cases: a prompt in another user's private bucket — DIAL Core rejects a single share request mixing more than one owning bucket, and the caller cannot grant access to a resource it doesn't own — which is reported in `notShared` with reason `notOwned`; and a prompt in the public/organization bucket (`PUBLIC_BUCKET`, `apps/chat-api/src/conversations/constants/conversation.constants.ts`), which is excluded for a different reason: `public` is DIAL Core's globally-readable bucket, already accessible to every authenticated user without a grant, and is not an owned resource `shareResource` can create an ACL entry for. Including a public-bucket resource in the request makes DIAL Core reject the whole batch with `"Incorrect resource link provided prompts/public/..."`; it is therefore in neither list.

The application pre-read is best-effort: it MUST NOT block sharing the application itself. If the read throws, returns an upstream error, or returns no data (an empty body, or a plain custom application with no `application_properties`), the failure SHALL be logged as a warning and the share SHALL proceed with the application resource alone — no related prompts, no failure — and the answer SHALL report `isComplete: false` when the read failed (a plain custom application with no properties has nothing to read, requests no dependency listing and reports `isComplete: true`). When only DIAL Core's dependency listing for the application fails, the prompts and the icon, which come from the application body, SHALL still be granted, and the answer SHALL report `isComplete: false`. Before this related-resource lookup existed, an `applications/...` itemId could be shared as long as `shareResource` succeeded; the pre-read never gates that baseline path. The attached prompts are an enhancement on top of it, not a precondition.

#### Scenario: Attached dial-prompt is shared alongside the application

- **GIVEN** an owned quick app references `prompts/owner-bucket/My prompt` via a `dial-prompt` skill
- **WHEN** a view share link is created for `applications/owner-bucket/My%20App__1.0`
- **THEN** `shareResource.resources` contains the application first and `prompts/owner-bucket/My prompt` second, both with `permissions: ['READ']`

#### Scenario: Dependencies stay READ under the edit access of the application

- **GIVEN** an owned quick app references an own prompt via a `dial-prompt` skill and an own toolset that the dependency listing names
- **WHEN** a share link with edit access is created for it
- **THEN** the application has `READ` and `WRITE`, and the prompt, the toolset and the icon have `READ` only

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

#### Scenario: The dependency listing fails after the application was read

- **GIVEN** an owned quick app with an attached `dial-prompt` prompt and an uploaded icon, and DIAL Core fails its dependency listing
- **WHEN** a share link is created
- **THEN** `shareResource.resources` holds the application, the prompt and the icon, and the answer has `isComplete: false`

### Requirement: Sharing a conversation includes its related DIAL file resources

Before calling DIAL Core's `shareResource`, `ShareInvitationService.createShareLink` (`apps/chat-api/src/share/invitation/share-invitation.service.ts`), through the share dependency collector, SHALL load a conversation whose resolved resource URL starts with `conversations/`. The read SHALL use the owning bucket and encoded bucket-relative path derived from the conversation resource URL, and SHALL forward the caller's bearer token.

The service SHALL collect unique DIAL file resource URLs from:

- message-level `custom_content.attachments`;
- `custom_content.stages[].attachments`;
- citation attachments at `custom_content.annotations[].body.source.attachment`.

Both `url` and `reference_url` fields SHALL be considered. Only URLs starting with `files/` are shareable DIAL resources, after the legacy `metadata/` prefix, any query and any fragment are dropped (so an own legacy `metadata/files/{bucket}/docs/` attachment is shared as `files/{bucket}/docs/` and collapses with the same file written without the prefix; one in another bucket is reported in `notShared`); public/external URLs and inline `data` attachments SHALL NOT be added to the sharing request. A URL fragment such as `#page=2` identifies a view within a file rather than a distinct resource and SHALL be removed before deduplication and sharing.

Each related url SHALL then be canonicalised before deduplication, the bucket filter and `shareResource`: its segments are decoded once with `toPlainDialPath` and percent-encoded again with `encodeDialFilePath` (`apps/chat-api/src/files/dial-resource-path.util.ts`), the rule conversation publish already applies. A url stored raw (for example `files/owner-bucket/my report.pdf`, as a scheduler or a model can write it) and its encoded spelling therefore become one resource, and a raw space never reaches DIAL Core, whose URI check would reject the whole request.

The conversation resource SHALL remain the first item in `shareResource.resources`, followed by each unique related file resource in first-seen order, and then by the applications, toolsets and skills defined by `share-dependencies`. Every related file SHALL receive the same resolved permissions as the conversation (`READ`: a conversation link is view-only), and the applications, toolsets and skills `READ` only, as defined by `share-dependencies`.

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

#### Scenario: A raw attachment url is shared encoded

- **GIVEN** an owned conversation references `files/owner-bucket/my report.pdf` in one message and `files/owner-bucket/my%20report.pdf` in another
- **WHEN** a share link is created for that conversation
- **THEN** `shareResource.resources` contains `files/owner-bucket/my%20report.pdf` exactly once after the conversation
- **AND** the request to DIAL Core succeeds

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

### Requirement: Accepting a conversation share invitation redirects into the conversation, not the catalog

`ShareInvitationService.buildInvitationUrl` (`apps/chat-api/src/share/invitation/share-invitation.service.ts`) SHALL route the generated invitation URL based on the shared resource's `itemId`: when `itemId` starts with `conversations/` (the DIAL Core conversation resource-path prefix), the URL SHALL use the `/conversations/shared/:invitationId` path; otherwise it SHALL use the existing `/catalog/shared/:invitationId` path.

The frontend SHALL register `ROUTES.ConversationSharedInvitation = '/conversations/shared/:invitationId'` (`apps/chat/src/types/routes.ts`) alongside the existing `ROUTES.SharedInvitation`, both as top-level routes in `app.tsx` (not nested under `ChatLayout`).

`SharedInvitationPage` (`apps/chat/src/pages/SharedInvitation/SharedInvitation.tsx`) SHALL accept optional `getTargetRoute?: (itemId: string) => string` and `errorFallbackRoute?: string` props, defaulting to the existing catalog behavior (`${ROUTES.Catalog}?itemId=...` / `ROUTES.Catalog`) so no existing catalog-invitation behavior changes. A new `ConversationSharedInvitationPage` (`apps/chat/src/pages/ConversationSharedInvitation/`) SHALL render `SharedInvitationPage` with `getTargetRoute={getConversationRoute}` and `errorFallbackRoute={ROUTES.Root}`.

The accept-once flow and its error classification SHALL live in `libs/chat-hooks` as `useAcceptShareInvitation` and `resolveAcceptShareInvitationError` (`libs/chat-hooks/src/share-invitation/`, exported from the root and `@epam/ai-dial-chat-hooks/sharing`). `SharedInvitationPage` SHALL stay a thin adapter that passes the server-api `acceptInvitation`, the catalog-list refresh, the context merge callbacks, translated labels, and the navigate/notification side effects into that hook.

#### Scenario: Conversation share link routes to the conversation accept page

- **WHEN** `ShareInvitationService.createShareLink` is called with a conversation `itemId` (starting with `conversations/`)
- **THEN** the returned `url` uses the `/conversations/shared/:invitationId` path

#### Scenario: Catalog share link still routes to the catalog accept page

- **WHEN** `ShareInvitationService.createShareLink` is called with a catalog `itemId` (not starting with `conversations/`)
- **THEN** the returned `url` uses the existing `/catalog/shared/:invitationId` path

#### Scenario: Accepting a conversation invitation navigates into the conversation

- **WHEN** a user opens a `/conversations/shared/:invitationId` link and the invitation is accepted successfully
- **THEN** the app navigates to `getConversationRoute(itemId)`, not the catalog

#### Scenario: Accepting a conversation invitation that fails falls back to root, not the catalog

- **WHEN** accepting a conversation invitation fails
- **THEN** the app navigates to `ROUTES.Root` and shows an error notification

### Requirement: Only owned, non-readonly conversations can be shared

Sharing is offered only for conversations where `isReadonlyItem` is `false` (i.e. not `isReadonly`, `sharedWithMe`, or `publishedWithMe`), and only when the `OverlayFeature.ConversationsSharing` UI feature is enabled — the same flag also gates the share popup and the Revoke access action. A conversation already shared with the current user (readonly) SHALL NOT expose a Share action, since only the owner's bucket path is guaranteed valid as an `itemId` for `POST /api/v1/share`.

#### Scenario: Owned conversation is shareable

- **GIVEN** `OverlayFeature.ConversationsSharing` is enabled and a conversation has `isReadonly: false`, `sharedWithMe: false`, `publishedWithMe: false`
- **WHEN** the panel row's action menu is opened
- **THEN** a "Share" action is present

#### Scenario: Sharing feature disabled hides Share

- **GIVEN** `OverlayFeature.ConversationsSharing` is disabled
- **WHEN** the action menu of an owned conversation is opened
- **THEN** no "Share" action is present

#### Scenario: Shared-with-me conversation is not shareable

- **GIVEN** a conversation with `sharedWithMe: true`
- **WHEN** the panel row's action menu is opened
- **THEN** no "Share" action is present

### Requirement: i18n — all new user-visible strings use translation keys

User-visible strings for conversation sharing SHALL resolve through `ShareI18nKeys` in `apps/chat/src/constants/translation-keys.ts`, with English defaults in `apps/chat/src/i18n/locales/en.json`. No hardcoded English string literals SHALL appear in the container or in `ConversationPanelView.tsx`. The Share menu item reuses the existing share-popover title, `t(ShareI18nKeys.Title)`; there is no `conversationPanel.shareLabel` key.

The one conversation-specific key:

| Key | English value |
|---|---|
| `share.visibilityNoteConversation` | `"This conversation and its updates will be visible to users with the link."` |

`ShareConversationPopoverContainer` SHALL pass `labels.visibilityNote` as `t(ShareI18nKeys.VisibilityNoteConversation)`, not the generic deployment-worded `ShareI18nKeys.VisibilityNote` ("This deployment and its updates will be visible..."). It SHALL NOT pass `visibilityNoteEdit`, since `canEditAccess` is always `false` for conversations and that string is only ever shown when edit access is both allowed and selected.

#### Scenario: Share menu label resolves via i18n

- **WHEN** the conversation row's action menu renders the Share item
- **THEN** its label is `t(ShareI18nKeys.Title)`

### Requirement: `getConversationRoute` rejects path-traversal segments

`getConversationRoute` (`apps/chat/src/constants/routes.ts`) is used both for known-good ids (row clicks, duplication results) and for a backend-returned id in the accept-invitation flow (`getTargetRoute={getConversationRoute}` in `ConversationSharedInvitationPage`), which is not guaranteed well-formed. After `normalizeConversationId`, it SHALL reject any path with an empty, `.`, or `..` segment by returning `ROUTES.Root` instead of building a `/conversations/...` route from the unsafe input — a silent, render-safe fallback rather than throwing, since `getConversationRoute` is also called synchronously during list rendering (`ConversationPanelView`'s `href` computation) where an exception would break the whole panel.

#### Scenario: Parent-directory traversal falls back to root

- **WHEN** `getConversationRoute('tenant/../../evil')` is called
- **THEN** it returns `'/'`, not a route containing `..`

#### Scenario: Current-directory segment falls back to root

- **WHEN** `getConversationRoute('tenant/./path')` is called
- **THEN** it returns `'/'`

#### Scenario: Empty segment (double slash) falls back to root

- **WHEN** `getConversationRoute('tenant//path')` is called
- **THEN** it returns `'/'`

#### Scenario: Well-formed ids are unaffected

- **WHEN** `getConversationRoute('tenant/path')` is called
- **THEN** it returns `'/conversations/tenant/path'` exactly as before

### Requirement: RTL — share popover trigger and dropdown item follow logical positioning

The "Share" `DropdownItem` icon and menu entry SHALL use the same layout primitives as existing menu items (`pin`, `rename`, `duplicate`, `delete`) rendered by the 2.0 kit `Dropdown` in `ConversationRow`, which are already logical-property-based. No new physical-direction classes are introduced. The reused `SharePopover` component already follows RTL rules per its own spec/implementation in `libs/share`.

#### Scenario: Share menu item is positioned consistently with other actions in RTL

- **WHEN** `dir="rtl"` is set on the document
- **AND** the conversation row's action menu is opened
- **THEN** the "Share" item renders in the same logical position and direction as the other menu items

### Requirement: Accessibility — Share action and popover are keyboard and screen-reader accessible

The "Share" `DropdownItem` SHALL be reachable via the same keyboard navigation (arrow keys, Enter/Space, Escape) as existing row actions, since it is rendered through the same 2.0 kit `Dropdown`. The rendered `SharePopover` SHALL use its existing accessible labels (`accessAriaLabel`, `linkAriaLabel`, `qrCodeAriaLabel`, etc.), all supplied via i18n from `ShareConversationPopoverContainer`, matching `SharePopoverContainer`'s pattern.

#### Scenario: Share item is keyboard-activatable

- **GIVEN** focus is within the open row action dropdown
- **WHEN** the user navigates to the "Share" item with arrow keys and presses Enter
- **THEN** the share popover opens

### Requirement: Tests — `ShareConversationPopoverContainer`

Tests in `apps/chat/src/components/ShareConversationPopoverContainer/tests/ShareConversationPopoverContainer.spec.tsx` SHALL cover:
- Renders `SharePopover` with `canEditAccess={false}` for any conversation.
- Passes `conversationPath` as the `itemId` to `useShareLink`.
- Renders loading, error, and success states based on the hook's return value.
- Calls `onClose` when the popover requests close.

#### Scenario: Container renders with view-only access regardless of conversation

- **WHEN** `ShareConversationPopoverContainer` is rendered with any `conversationId`/`conversationPath`
- **THEN** `SharePopover` always receives `canEditAccess={false}`

### Requirement: Accepting an invitation peeks the shared resource before accepting it

`ShareInvitationService.acceptInvitation` (`apps/chat-api/src/share/invitation/share-invitation.service.ts`) SHALL resolve the shared resource's `itemId` from a **peek** call to DIAL Core's `getInvitation(invitationId)` **without** the `accept` query parameter, before issuing a **separate** call with `accept=true` to perform the actual grant. The accepting call's response body SHALL NOT be relied upon for `itemId` resolution — DIAL Core returns an empty body (`Content-Length: 0`, no `error`) for the accepting call once the grant succeeds, even though its documented schema for `GET /v1/invitations/{id}` claims a full `Invitation` payload on any `200`.

Both calls SHALL forward the caller's DIAL Core access token via `Authorization: Bearer <token>`. An `error` response or thrown network/timeout error from either call SHALL map through the existing `mapDialHttpStatus`/`handleDialFetchError` machinery with a call-specific context string (`'peek invitation'` / `'accept invitation'`) for diagnosability — **except** when the accepting call returns `400` with a body indicating the caller already owns the resource (DIAL Core's own wording: a string containing `"already belong"`, e.g. `"Resource <id> already belong to you"`). DIAL Core returns this when the invited user opens their own share link, or re-opens a link they already accepted; the resource is already accessible to them, so `acceptInvitation` SHALL treat this specific case as a successful accept rather than throwing — proceeding to cache invalidation and summary resolution exactly as it does for a genuine `200`, using the `itemId` already resolved from the peek call. If the peek call succeeds but returns a `resources` array with no resolvable primary resource URL, `acceptInvitation` SHALL throw `BadGatewayException('DIAL Core returned an invitation with no shared resource')` without attempting the accepting call.

The `itemId` SHALL be the URL of the **primary resource** in the peek response. When the accept request carries the optional `itemId` query parameter (the `item` value of the share link, see `share-dependencies`) and it names a resource of the peeked invitation (compared after percent-decoding), that resource is the primary resource; a value that is malformed, names none of them or is longer than the login callback-url limit (2048) is ignored and never fails the accept. Otherwise — a link created before the hint existed, or a hint that names nothing in the invitation — it is the first resource of the highest-priority kind present, in the order conversation, project, application, skill, toolset, prompt, file, and within one kind the first in the response. Priority makes the choice stable for every invitation shape created before the hint existed (a conversation with files, an application with prompts and an icon). DIAL Core does not guarantee resource array order; `itemId` MUST NOT be assumed to be at index 0.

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

### Requirement: Accepting an invitation invalidates the user's deployments and toolsets list caches

After `acceptInvitation` resolves the shared `itemId` and successfully performs the accepting call, `ShareService` SHALL invalidate the accepting user's cached deployments list (`DeploymentsService.invalidateListCache(userSub)`) and cached toolsets list (`ToolsetsService.invalidateListCache(userSub)`) before returning. Both calls SHALL run concurrently (`Promise.all`). `ShareController.acceptInvitation` SHALL pass the session's `sub` (in addition to the existing access token and invitation id) so `ShareService` can key the invalidation per user.

Cache keys invalidated: `deployments:list:<userSub>` and `deployments:list:<userSub>:interface:<type>` for every non-`all` `DeploymentInterfaceType` (deployments, 30s TTL, normally invalidated only by this event or natural expiry); `toolsets:list:<userSub>` (toolsets, 30s TTL, same).

#### Scenario: Successful accept invalidates both list caches

- **WHEN** `acceptInvitation` completes successfully
- **THEN** `DeploymentsService.invalidateListCache` and `ToolsetsService.invalidateListCache` are both called with the accepting user's `sub`

#### Scenario: Cache invalidation runs before the response is returned

- **WHEN** the frontend calls `refetchDeployments()`/`refetchToolsets()` immediately after `acceptInvitation` resolves
- **THEN** the next `GET /api/v1/deployments` / `GET /api/v1/toolsets` request is a cache miss and reflects the newly shared resource

### Requirement: Frontend refetches deployment/toolset/skill lists before navigating past an accepted invitation

`SharedInvitationPage` (`apps/chat/src/pages/SharedInvitation/SharedInvitation.tsx`) SHALL call `useDeployments()`'s `refetchDeployments()` and `refetchToolsets()`, `useSkills()`'s `refetchSkills()`, and `usePrompts()`'s `refetchPrompts()` (via a single `Promise.all`, awaited) after a successful `acceptInvitation` and before calling `navigate(getTargetRoute(itemId), { replace: true })`. These calls remain a consistency backstop; they are no longer the mechanism the details panel depends on to find the newly-shared item (see "Accepting an invitation resolves and returns the shared item's summary" below).

`SharedInvitationPage` SHALL call `useDeployments()`'s `mergeSharedItem(item)` with the `sharedDeployment`/`sharedToolset` value from `acceptInvitation`'s response, and `useSkills()`'s `mergeSharedSkill(item)` with the response's `sharedSkill` value, **after** the `Promise.all` refetch above has resolved and **before** calling `navigate(...)`, whenever the corresponding field is present. This order is required, not incidental: `refetchDeployments`/`refetchToolsets`/`refetchSkills` fully replace the respective context's item arrays with whatever DIAL Core's bulk list returns, so merging before (or in parallel with) the refetch lets a stale bulk-list response — one that has not yet propagated the just-granted share — silently overwrite the merged item and remove it again. Running the merge after the refetch guarantees the backend-resolved item always wins. When none of `sharedDeployment`/`sharedToolset`/`sharedSkill` is present (the backend could not resolve the item, e.g. an upstream propagation gap — see the new requirement below), `SharedInvitationPage` SHALL still proceed with the existing refetch-then-navigate behavior unchanged.

`SkillsContext` (`apps/chat/src/context/SkillsContext.tsx`) SHALL expose a `mergeSharedSkill(item: SkillMetadataItemDto): void` method on its context value, mirroring `DeploymentsContext`'s `mergeSharedItem`. It is implemented in `useSkillsState` (`libs/chat-hooks/src/skill/useSkillsState/useSkillsState.ts`) and re-exposed by the context. Calling it SHALL upsert `item` into `sharedWithMe` (removing any existing entry with the same `url`, then appending the item). `mergeSharedSkill` SHALL NOT issue any network request itself.

`CatalogView` (`apps/chat/src/components/CatalogView/CatalogView.tsx`) SHALL treat the `itemId` search param (`CatalogQuery.ItemId`) it reads into `initialDetailsItemId` as a one-shot signal: after reading a non-empty value for a render, it SHALL clear that param from the URL via `setSearchParams` with `{ replace: true }`, so the param does not linger in the address bar once consumed.

`Catalog`'s (`libs/catalog/src/components/Catalog/Catalog.tsx`) `initialDetailsItemId`-applied guard (`appliedInitialDetailsItemIdRef`) SHALL reset to `null` whenever the incoming `initialDetailsItemId` prop is falsy, so that a later non-empty value — including a repeat of an id that was already applied earlier in the same component's lifetime — is treated as a fresh open request rather than being silently suppressed.

#### Scenario: Catalog details panel opens for the newly shared item on a fresh full-page navigation

- **WHEN** a user accepts a share invitation for an application or toolset via a full-page navigation to `/catalog/shared/:invitationId`, and `acceptInvitation`'s response includes a resolved `sharedDeployment`/`sharedToolset`
- **THEN** `SharedInvitationPage` merges that item into `DeploymentsContext` via `mergeSharedItem` before navigating to `${ROUTES.Catalog}?itemId=<id>`, so `DeploymentsContext`'s `items`/`toolsets` already include the shared resource by the time `CatalogView` mounts — independent of whether `GET /api/v1/deployments`/`GET /api/v1/toolsets` themselves reflect the grant yet — and `Catalog`'s `initialDetailsItemId` effect finds a match and opens the details panel

#### Scenario: Merge survives a refetch response that still lacks the newly-shared item

- **WHEN** `refetchDeployments()`/`refetchToolsets()` resolves with a bulk list that does not yet include the just-accepted item (DIAL Core has not propagated the grant yet), and `acceptInvitation`'s response included a resolved `sharedDeployment`/`sharedToolset`
- **THEN** `mergeSharedItem` still runs, after the refetch, and the shared item is present in `DeploymentsContext`'s `items`/`toolsets` — the stale refetch result does not silently remove it

#### Scenario: Falls back to refetch-only behavior when the backend can't resolve the item

- **WHEN** `acceptInvitation`'s response has neither `sharedDeployment` nor `sharedToolset` nor `sharedSkill` set
- **THEN** `SharedInvitationPage` does not call `mergeSharedItem`/`mergeSharedSkill` and proceeds exactly as before: `refetchDeployments()`/`refetchToolsets()`/`refetchSkills()` then `navigate(...)`

#### Scenario: Catalog details panel opens for a newly shared skill on a fresh full-page navigation

- **WHEN** a user accepts a share invitation for a skill via a full-page navigation to `/catalog/shared/:invitationId`, and `acceptInvitation`'s response includes a resolved `sharedSkill`
- **THEN** `SharedInvitationPage` merges that item into `SkillsContext` via `mergeSharedSkill` before navigating to `${ROUTES.Catalog}?itemId=<id>`, so `SkillsContext`'s `sharedWithMe` already includes the shared skill by the time `CatalogView` mounts — independent of whether the skills listing endpoint itself reflects the grant yet — and `Catalog`'s `initialDetailsItemId` effect finds a match and opens the details panel on the first attempt, without requiring a page reload

#### Scenario: itemId query param is cleared after being consumed

- **WHEN** `CatalogView` reads a non-empty `itemId` param and passes it to `Catalog` as `initialDetailsItemId`
- **THEN** `CatalogView` removes `itemId` from the URL's search params via a replace navigation, so the address bar no longer shows `?itemId=<id>` once the details panel has picked it up

#### Scenario: Details panel reopens for a deployment already viewed earlier in the same tab

- **WHEN** a user accepts a second share invitation, within the same open tab, for a deployment whose details were already opened earlier in that tab's session (e.g. the same shared link opened twice, or a repeat share of the same item)
- **THEN** the details panel opens again for that deployment — the earlier open does not permanently suppress a later one

#### Scenario: Background refetch of the same open item does not reopen the panel

- **WHEN** `initialDetailsItemId` stays set to the same id across a re-render caused only by an unrelated `items`/`toolsets` background refetch (no new navigation occurred)
- **THEN** `Catalog`'s guard still prevents a duplicate `handleOpenDetails` call for that id, matching existing behavior

### Requirement: Accepting an invitation resolves and returns the shared item's summary

`ShareInvitationService.acceptInvitation` (`apps/chat-api/src/share/invitation/share-invitation.service.ts`, behind the `ShareService` facade) SHALL, after successfully accepting the invitation and invalidating the list caches, resolve the shared `itemId`'s summary in its private `resolveSharedItemSummary`, dispatching on the id:

- `skills/` prefix → `skillsLookupService.resolveSkillItem(itemId, accessToken, bucket, grantedPermissions)`, returned as `sharedSkill`.
- A prompt resource url (`isPromptResourceUrl`) → `{}`; the frontend picks prompts up from its own prompts refetch.
- `toolsets/` prefix → `ToolsetsService.resolveToolsetItem(userSub, accessToken, itemId)`, returned as `sharedToolset`.
- Anything else → `DeploymentsService.resolveDeploymentItem(itemId, accessToken, bucket)`, returned as `sharedDeployment`. When that finds nothing and the id is not `applications/`-prefixed, it falls back to a toolset lookup and returns `sharedToolset` on a match.

`AcceptInvitationResponseDto` (`apps/chat-api/src/share/dto/accept-invitation-response.dto.ts`) SHALL carry three optional fields: `sharedDeployment?: DeploymentItemDto`, `sharedToolset?: DialToolsetDto`, and `sharedSkill?: SkillMetadataItemDto`. The required `itemId` field is unchanged.

This resolution SHALL be best-effort: if a lookup fails, throws, or returns no match, `resolveSharedItemSummary` logs a warning and returns `{}`, and `acceptInvitation` SHALL still respond 200 with `itemId` set and the summary fields omitted — a resolution failure here MUST NOT fail the whole accept-invitation call, since the invitation was already successfully accepted upstream.

This change requires regenerating the OpenAPI spec (`npm run openapi`, `npm run openapi:check`) and rebuilding `chat-api-client` so the new optional response fields are available to the frontend.

#### Scenario: Accepted toolset invitation returns the toolset summary

- **WHEN** `acceptInvitation` succeeds for an invitation whose `itemId` starts with `toolsets/`
- **THEN** the response includes `sharedToolset` populated from `ToolsetsService.resolveToolsetItem`, and `sharedDeployment` is omitted

#### Scenario: Accepted application/model invitation returns the deployment summary

- **WHEN** `acceptInvitation` succeeds for an invitation whose `itemId` starts with `applications/`, or is an unprefixed model/application id that `resolveDeploymentItem` finds
- **THEN** the response includes `sharedDeployment` populated from `DeploymentsService.resolveDeploymentItem`, and `sharedToolset` is omitted

#### Scenario: Accepted skill invitation returns the skill summary

- **WHEN** `acceptInvitation` succeeds for an invitation whose `itemId` starts with `skills/`
- **THEN** the response includes `sharedSkill` populated from `skillsLookupService.resolveSkillItem`

#### Scenario: Accepted prompt invitation returns no summary

- **WHEN** `acceptInvitation` succeeds for an invitation whose `itemId` is a prompt resource url
- **THEN** the response carries `itemId` only, with no `sharedDeployment`, `sharedToolset`, or `sharedSkill`

#### Scenario: Resolution failure does not fail the accept call

- **WHEN** the underlying DIAL Core call(s) used to resolve the item's summary fail or return no match
- **THEN** `acceptInvitation` still responds 200 with `itemId` set, and `sharedDeployment`, `sharedToolset`, and `sharedSkill` are omitted from the response

### Requirement: DeploymentsContext exposes a synchronous merge for a freshly-shared item

`DeploymentsContext` (`apps/chat/src/context/DeploymentsContext.tsx`) SHALL expose a new `mergeSharedItem(item: DeploymentItemDto | DialToolsetDto): void` method on its context value. Calling it with a `DeploymentItemDto` SHALL upsert that item into `rawDeployments` via the existing `setRawDeployments` setter — removing any existing entry with the same `id`, adding the item, and re-sorting the list with `sortDeployments` — so its position follows the normal sort order rather than the front of the list. Calling it with a `DialToolsetDto` SHALL upsert into `toolsets` the same way via `setToolsets` and `sortToolsets`. `mergeSharedItem` SHALL NOT issue any network request itself and SHALL NOT interact with `deploymentsRequestIdRef`/`toolsetsRequestIdRef` — it is a synchronous local-state write, independent of `refetchDeployments`/`refetchToolsets`.

#### Scenario: Merging a new deployment item makes it immediately visible

- **WHEN** `mergeSharedItem` is called with a `DeploymentItemDto` whose `id` is not already in `rawDeployments`
- **THEN** the item appears in `DeploymentsContext`'s `items` on the very next render, with no network request issued

#### Scenario: Merging replaces an existing entry with the same id

- **WHEN** `mergeSharedItem` is called with a `DeploymentItemDto`/`DialToolsetDto` whose `id` already exists in `rawDeployments`/`toolsets`
- **THEN** the existing entry is replaced by the merged one rather than duplicated

#### Scenario: Merge does not disturb in-flight refetch sequencing

- **WHEN** `mergeSharedItem` is called while a `refetchDeployments()`/`refetchToolsets()` call is in flight
- **THEN** the in-flight refetch's eventual result is still applied or discarded solely based on `deploymentsRequestIdRef`/`toolsetsRequestIdRef`, unaffected by the merge
