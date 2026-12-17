## MODIFIED Requirements

### Requirement: Sharing a conversation includes its related DIAL file resources

Before calling DIAL Core's `shareResource`, `ShareInvitationService.createShareLink` (`apps/chat-api/src/share/invitation/share-invitation.service.ts`) SHALL load a conversation whose resolved resource URL starts with `conversations/`. The read SHALL use the owning bucket and encoded bucket-relative path derived from the conversation resource URL, and SHALL forward the caller's bearer token.

The service SHALL collect unique DIAL file resource URLs from:

- message-level `custom_content.attachments`;
- `custom_content.stages[].attachments`;
- citation attachments at `custom_content.annotations[].body.source.attachment`.

Both `url` and `reference_url` fields SHALL be considered. Only URLs starting with `files/` are shareable DIAL resources; public/external URLs and inline `data` attachments SHALL NOT be added to the sharing request. A URL fragment such as `#page=2` identifies a view within a file rather than a distinct resource and SHALL be removed before deduplication and sharing.

Each related url SHALL then be canonicalised before deduplication, the bucket filter and `shareResource`: its segments are decoded once with `toPlainDialPath` and percent-encoded again with `encodeDialFilePath` (`apps/chat-api/src/files/dial-resource-path.util.ts`), the rule conversation publish already applies. A url stored raw (for example `files/owner-bucket/my report.pdf`, as a scheduler or a model can write it) and its encoded spelling therefore become one resource, and a raw space never reaches DIAL Core, whose URI check would reject the whole request.

The conversation resource SHALL remain the first item in `shareResource.resources`, followed by each unique related file resource in first-seen order. Every related resource SHALL receive the same resolved permissions as the conversation (`READ` for view access, `READ` and `WRITE` for edit access).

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
