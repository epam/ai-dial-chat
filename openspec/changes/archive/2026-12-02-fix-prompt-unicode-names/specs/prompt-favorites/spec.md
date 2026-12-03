# Spec Delta

## MODIFIED Requirements

### Requirement: `PATCH /api/v1/user-config/prompts` toggles a prompt favourite

The endpoint SHALL accept `UpdateInstalledPromptDto` (`{ id: string; isInstalled: boolean }`) and respond `204`. It SHALL add `id` to `prompts.installed` when `isInstalled` is `true`, remove it when `false`, and leave every other config section untouched.

`id` SHALL be the prompt's full resource path (`prompts/{bucket}/{path}`) and SHALL be validated exactly as on the prompt CRUD and move endpoints (see the `prompts-api` capability): a `prompts/{bucket}/` prefix (`PROMPT_ID_PREFIX_PATTERN` in `apps/chat-api/src/prompts/constants/prompt-path.constants.ts`) plus the DIAL resource-id rule of the `dial-resource-id-validation` capability — rather than the shared `UpdateInstalledDto` rule (`@Matches(/^\S+$/)`, which rejects the spaces a prompt path may legitimately contain). A prompt whose name is not Latin can therefore be favourited and unfavourited by its own id. `id` must be 1–2048 characters (`@MinLength(1)`, `@MaxLength(2048)`).

Adding an already-present path SHALL NOT duplicate it; removing an absent path SHALL be a no-op.

#### Scenario: Favouriting a nested prompt whose name contains spaces

- **WHEN** `PATCH /api/v1/user-config/prompts` is called with `{ id: 'prompts/my-bucket/Work/AI/tone of voice', isInstalled: true }`
- **THEN** the response is `204` and the id is appended to `prompts.installed`

#### Scenario: Favouriting a prompt with a non-Latin name

- **WHEN** `PATCH /api/v1/user-config/prompts` is called with `{ id: 'prompts/my-bucket/мой промт', isInstalled: true }`
- **THEN** the response is `204` and the id is appended to `prompts.installed`

#### Scenario: A traversal path is rejected before the service runs

- **WHEN** `PATCH /api/v1/user-config/prompts` is called with an `id` containing a `..` segment, in literal or percent-encoded form
- **THEN** the response is `400` and the config is not modified

#### Scenario: Unfavouriting removes only the given id

- **WHEN** the endpoint is called with `isInstalled: false` for an id currently in `prompts.installed`
- **THEN** that id is removed and `deployments`, `toolsets`, and `conversations` are byte-identical
