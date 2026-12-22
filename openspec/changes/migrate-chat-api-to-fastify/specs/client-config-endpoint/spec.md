## MODIFIED Requirements

### Requirement: client-config exposes maxAttachmentFileSizeBytes

`GET /api/v1/client-config` SHALL keep `config.maxAttachmentFileSizeBytes` as a number from the client-visible `attachments.maxFileSizeBytes` registry entry (`FILE_UPLOAD_MAX_BYTES`, default `536870912`). The path, query parameters, public access, cache key and TTL SHALL remain unchanged.

`ClientConfigResponseDto.config` (`apps/chat-api/src/app-config/dto/client-config-response.dto.ts`) SHALL retain the `@ApiProperty` declaration for `maxAttachmentFileSizeBytes`.

**Generated client impact** — `getClientConfig`, its request and response types and the generated client remain unchanged.

**RTL impact:** None. **i18n impact:** None — a raw byte count, not localized copy.

#### Scenario: Default limit returned when unconfigured

- **WHEN** `GET /api/v1/client-config?appId=ai-dial-chat` is called and `FILE_UPLOAD_MAX_BYTES` is unset
- **THEN** the response includes `config.maxAttachmentFileSizeBytes: 536870912`

#### Scenario: Operator-configured limit is returned

- **WHEN** `FILE_UPLOAD_MAX_BYTES=104857600` is set
- **THEN** the response includes `config.maxAttachmentFileSizeBytes: 104857600`
- **AND** `POST /api/v1/files` enforces the same byte limit

#### Scenario: Generated client type retains the field

- **WHEN** `npm run openapi` is run
- **THEN** the generated `ClientConfigDto` type (the `config` property of `ClientConfigResponseDto`) includes `maxAttachmentFileSizeBytes: number`
