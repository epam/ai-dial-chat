## MODIFIED Requirements

### Requirement: Publish and unpublish share one submit helper

Both `publish` and `unpublish` SHALL call `createPublication` through one private helper of `PublishService`. The helper sends the body with `getBearerAuthHeaders(accessToken)`. When the call throws, it logs at `error` with the caller's message and stack and then throws `BadGatewayException`, using the caller's message (`Failed to publish to DIAL Core` or `Failed to submit unpublish request to DIAL Core`). Each flow SHALL keep its own log text, exception text and rejection handling: publish keeps the target-taken classification and unpublish keeps plain `mapDialHttpStatus`.

`unpublish` SHALL run as named stages in this order: access check (`canUnpublish`, which throws `ForbiddenException` before any Core write), target resolution (`PublicationReaderService.findPublishedTargetUrl` in `apps/chat-api/src/publish/publication-reader.service.ts`, with the derived fallback when it answers `undefined`), published-file `DELETE` resources (`buildPublishedFileDeleteResources`), submit, and invalidation. `unpublish` SHALL be at most 40 lines.

#### Scenario: Unexpected Core failure keeps each flow's message

- **WHEN** `createPublication` throws a network error during an unpublish
- **THEN** the caller receives `BadGatewayException` with the message `Failed to submit unpublish request to DIAL Core`, and the error log names the entity type and id as before

#### Scenario: Unpublish target lookup goes through the reader

- **WHEN** an unpublish is requested for a folder whose publication can be read
- **THEN** `PublishService` resolves the `DELETE` target with `PublicationReaderService.findPublishedTargetUrl`, passing the session token and bucket, the entity id, the folder and the version

#### Scenario: Refused unpublish makes no Core write

- **WHEN** `canUnpublish` answers `false`
- **THEN** `unpublish` throws `ForbiddenException` with `You can only unpublish resources you published`, and `createPublication` is not called

