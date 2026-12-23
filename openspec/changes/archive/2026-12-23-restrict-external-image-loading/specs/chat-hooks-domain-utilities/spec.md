## MODIFIED Requirements

### Requirement: Attachment-display mapping takes its resolvers as an explicit parameter

`@epam/ai-dial-chat-hooks` SHALL export `attachmentDtoToDisplayAttachment(dto, resolvers: AttachmentDisplayResolvers)`, `attachmentDtosToDisplayAttachments(dtos, resolvers)`, and `annotationToDisplayAttachment(annotation)` (fully pure, no resolvers needed) from `libs/chat-hooks/src/files/attachment-dto-to-display.ts`. `attachmentDtoToDisplayAttachment` is a thin wrapper that delegates to `messageAttachmentToDisplayAttachment(dto, resolvers)` from `@epam/ai-dial-chat-shared`, which owns the mapping and the `AttachmentDisplayResolvers` type. `apps/chat` SHALL inject a memoized `AttachmentDisplayResolvers` object built with `apps/chat/src/utils/attachment-display-resolvers.ts`. Its preview callback SHALL resolve permitted sources and return `null` on refusal. Its audio callback SHALL continue to resolve DIAL files and project files. The hooks package SHALL pass through the decision without app policy knowledge.

#### Scenario: Resolvers are invoked with the same arguments as before
- **WHEN** `attachmentDtoToDisplayAttachment` is called with a resolvers object
- **THEN** it returns `messageAttachmentToDisplayAttachment(dto, resolvers)`'s result, with `resolvePreviewUrl`/`resolvePlayUrl` invoked with the attachment DTO
