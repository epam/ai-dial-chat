# Spec Delta

## MODIFIED Requirements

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
