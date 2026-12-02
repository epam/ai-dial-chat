# Spec Delta

## ADDED Requirements

### Requirement: Prompt endpoints validate resource ids and folder paths with the same DIAL Core resource-id rule

The prompt `id` (get, update, delete, move, and the favourites PATCH) and every prompt folder path (`folderId`, `parentId`, `targetFolderId`, and the `path` query of the folder and public-item endpoints) SHALL be validated by the same resource-id validator the share endpoints use, so every id and path DIAL Core itself stores and emits is accepted. A prompt `id` SHALL additionally start with `prompts/{bucket}/`, where the bucket contains only letters, digits, `_`, `.` and `-`. A folder path field that means the root (`folderId`, `parentId`, `targetFolderId`) SHALL accept the empty string; the `path` query SHALL be non-empty. Rejection produces `400 Bad Request` before any DIAL Core call.

This rule is for addressing existing resources, so it SHALL NOT reject characters DIAL Core accepts in a name (non-Latin letters, emoji, spaces, `, & : ; = ( )`, bidi-override characters) and SHALL NOT apply the stricter rule for new names or the names Core reserves for complex resources. New prompt and folder names are checked by the application's resource-name rule described in the `prompts-api` capability.

#### Scenario: A prompt with a non-Latin name is addressable by its id

- **WHEN** a get, update, delete, move or favourite request carries `prompts/my-bucket/мой промт`, plain or percent-encoded
- **THEN** validation passes and DIAL Core decides the outcome

#### Scenario: A prompt id with an injection or traversal payload is rejected

- **WHEN** the `id` contains an empty, `.` or `..` segment (literal, `%2e%2e` or `..%2F`), a backslash, a brace, a double quote, `?`, `#` or a control character
- **THEN** the response is 400 and no DIAL Core call is made

#### Scenario: An id of another resource type is rejected

- **WHEN** the `id` starts with `applications/` or lacks the bucket segment
- **THEN** the response is 400

#### Scenario: The empty string means the root folder

- **WHEN** `folderId`, `parentId` or `targetFolderId` is `""`
- **THEN** validation passes and the prompt or folder is placed at the root

#### Scenario: A folder path with a bidi-override character is addressable

- **WHEN** a folder `path` stored by an older client contains U+202E
- **THEN** validation passes, because only new names reject bidi-override characters
