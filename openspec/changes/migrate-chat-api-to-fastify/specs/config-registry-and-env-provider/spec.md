## MODIFIED Requirements

### Requirement: Registry declares the attachments.maxFileSizeBytes key

The `CONFIG_DEFINITIONS` registry SHALL include an `attachments.maxFileSizeBytes` entry: `type='config'`, `valueType='number'`, `visibility='client'`, `defaultValue=536870912`, `critical=false`, and `envVar='FILE_UPLOAD_MAX_BYTES'`. This entry SHALL read the same `FILE_UPLOAD_MAX_BYTES` variable that `FileUploadInterceptor` (`apps/chat-api/src/files/file-upload.interceptor.ts`) uses to limit each upload to `POST /api/v1/files`. The client and server SHALL use the same default and configured limit.

#### Scenario: Registry contains the attachments.maxFileSizeBytes key

- **WHEN** the registry is imported
- **THEN** it MUST contain an entry with `key='attachments.maxFileSizeBytes'`, `type='config'`, `valueType='number'`, `visibility='client'`, `envVar='FILE_UPLOAD_MAX_BYTES'`, and `defaultValue=536870912`

#### Scenario: Operator-configured limit is resolved

- **WHEN** `FILE_UPLOAD_MAX_BYTES=104857600` is set
- **THEN** `EnvConfigProvider.resolve('attachments.maxFileSizeBytes', ctx)` resolves to `104857600`

#### Scenario: Unconfigured limit falls back to the default

- **WHEN** `FILE_UPLOAD_MAX_BYTES` is not set
- **THEN** the key resolves to the registry's `defaultValue` of `536870912`, matching the default limit for `POST /api/v1/files`
- **AND** invalid nonblank values produce a diagnostic without logging the payload or parser error text
