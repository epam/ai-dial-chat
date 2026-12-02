# Proposal

## Why

Deleting a personal prompt whose name is not plain ASCII (for example "мой промт") fails with `400 id must be a full prompt resource path …` (Issue #10092). The prompts domain validates ids, names and folder paths against an ASCII-only allowlist (`[a-zA-Z0-9 _.-]`) in `apps/chat-api/src/prompts/constants/prompt-path.constants.ts`, which is stricter than DIAL Core and than every other resource domain, and it blocks open/rename/move/delete for any existing prompt or folder written by an older client, an import or Core directly. The allowlist came with the first prompts API (#8100) with no recorded rationale and is not required by that issue's acceptance criteria.

## What Changes

Two rules, matching how the rest of the app already splits them:

- **Addressing existing resources (ids and folder paths): as DIAL Core stores them.** DIAL Core rejects only `/ { } "` and characters ≤ 0x1F in a path segment (`ResourceDescriptorFactory.INVALID_FILE_NAME_CHARS` in `ai-dial-core`); the BFF's `isDialResourceId` adds `\`, `?`, `#`, empty/`.`/`..` segments and bad `%XX` (`apps/chat-api/src/common/validators/dial-resource-id.validator.ts`, #9448). Prompt `id` (get/update/delete/move, favourites PATCH) becomes `@IsDialResourceId()` plus a narrow `prompts/{bucket}/` prefix match, the same stack the share DTOs use. Folder paths (`folderId`, `parentId`, `targetFolderId`, `path`) become `@IsDialResourceId()` too, with `@ValidateIf` for the fields where an empty string means the root. No bidi or punctuation restriction applies here.
- **New names (create/rename): the application's resource-name rule.** The rule projects, conversation renames and the file manager already apply (`: ; , = / \ { } % & "`, tab, NUL, control and bidi characters, `.`/`..`, 255 UTF-8 bytes, no surrounding whitespace) is deliberately stricter than Core. It is extracted from `isValidDialEntityName` into `isValidDialResourceName` + `@IsDialResourceName()` in the same shared file; `isValidDialEntityName` becomes that rule plus the names Core reserves for complex resources. Projects behave exactly as before; prompts use the new rule.
- The reserved names `v`, `files`, `.dial-resource`, `.dial-folder` are `ComplexResourceService.RESERVED_NAMES` in Core, which serves complex resources (projects and skills via `ProjectHandler`/`SkillHandler`). Prompts are simple resources, so these names stay valid for prompts.
- Frontend `validatePromptName` (`libs/chat-hooks/src/prompt/prompt.ts`) gets the structure of `validateProjectName` (`libs/projects/src/utils/project-name.ts`): `Required`, `TooLong` by UTF-8 bytes, `InvalidName` for forbidden characters and `.`/`..`. `promptEditor.error.nameInvalid` takes its English text from `projects.create.errors.nameInvalid`; `promptEditor.error.nameTooLong` becomes `The name is too long`.
- **Editing an existing prompt** (`apps/chat/src/pages/PromptEditor/PromptEditor.tsx`): a name still equal to the stored one is neither validated nor sent in the update (`isUnchangedPromptName` in `libs/chat-hooks/src/prompt/prompt.ts`), so a prompt stored under a name the rule for new names rejects can still have its content changed. A changed name is validated and sent as before. This keeps the "existing: lenient, new: strict" split. Because an update without `name` is now the normal save path, `PromptsPersonalService.updatePrompt` keeps the stored display name (`dto.name ?? existing.name ?? lastPathSegment`) and renames only when `name` is given and differs from the path segment; before, an omitted `name` silently replaced the display name with the path segment.
- A comment in `dial-entity-name.validator.ts` wrongly calls its character list "DIAL Core's own reject list"; it is corrected in the same change.
- The four regexes and their messages in `prompt-path.constants.ts` are removed, keeping one narrow `PROMPT_ID_PREFIX_PATTERN`. No new file under `prompts/`; no new endpoints or response shapes.

Alternatives considered: (A) Unicode allowlist `[\p{L}\p{N} _.-]` — smallest diff, but still strands prompts with `(`, `,`, `&` or emoji, the same bug for fewer users. (B, chosen) reuse the shared Core-aligned validators, extracting the name rule so prompts do not inherit complex-resource reservations. Rejected: `isSafeDialRelativePath`/`IsDialEntityName` as is (they reject `v`/`files`), `IsValidFilePath` (rejects `..` inside a name and `, & :` in existing paths), `isConversationPath` (checks only whole `.`/`..` segments), a prompts-local copy of any of them. Baseline (do nothing) leaves existing prompts undeletable.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `dial-resource-id-validation`: adds the prompt endpoints (ids and folder paths) to the endpoints validated by the DIAL Core resource-id rule.
- `prompts-api`: create/update name rule, `folderId`, `id` validation on get/update/delete, public `path`.
- `prompts-folders`: folder `name`/`parentId`/`path` and move `id`/`targetFolderId`.
- `prompt-favorites`: favourites `id` uses the same rule.
- `prompt-editor`: client-side name validation (`TooLong` by bytes, `InvalidName`) and keeping an unchanged stored name out of validation and the update body.
- `entity-field-limits`: the prompt name's byte limit and the prompt editor's name messages.

## Non-goals

- No DIAL Core changes.
- Same class of bug, each a separate issue: `IsValidFilePath` on `MoveResourceDto`/`ListResourceFoldersQueryDto` (`common/dto/resource-folder.dto.ts`) and on `folderPath` in toolsets and applications DTOs (rejects `: ; , = &` and `..` inside a name, so such folders cannot be opened or moved); skills' ASCII `SKILL_RESOURCE_URL_PATTERN`; the ASCII-only Custom App `name` in `create-application.dto.ts`.
- Prompt download file name sanitisation (`prompt-download`) is untouched: it names a file, not a resource.
- Consolidating the three frontend copies of the name rule (BFF, `libs/projects`, `libs/chat-hooks`) is a follow-up.
- No migration or rewrite of stored prompts.

## Acceptance criteria

- `DELETE /api/v1/prompts?id=prompts/{bucket}/мой промт` returns 204 for an existing prompt (404 for a missing one), and get/update/move/favourite accept the same id.
- Ids and folder paths accept anything Core can store, including Cyrillic, emoji, parentheses, commas, ampersands and bidi-override characters; `..`, `a//b`, `\`, `%2e%2e`, `..%2F` and control characters are rejected with 400 on every prompt endpoint. An empty `folderId`/`parentId`/`targetFolderId` still means the root.
- Creating or renaming to a name the rule rejects (`: ; , = / \ { } % & "`, control or bidi characters, `.`/`..`, surrounding whitespace, over 255 UTF-8 bytes) is rejected with 400 by the BFF and with the same verdict by the form; `v` and `files` are valid names; a 130-letter Cyrillic name shows the too-long error, not the invalid-characters error.
- A prompt stored under a name the new-name rule rejects (e.g. `Q&A, v1`) can have its content edited and saved without touching the name.
- `projects` behaviour is unchanged (its existing validator specs pass untouched).
- `npm exec nx test chat-api`, `npm exec nx test chat-hooks`, lint, `npm run openapi:check`, `npm run validate:specs` and `npm run validate:docs` pass.

## Backward compatibility and rollback

Not breaking for API consumers: every id and path accepted today is still accepted. For new names on create/rename only two previously accepted shapes are now rejected: a name with leading or trailing whitespace, and a name over 255 UTF-8 bytes (the old limit was 256 characters). The shared-validator extraction keeps `isValidDialEntityName` results identical. Rollback is a plain revert; nothing is persisted differently.

## Impact

- Code: `apps/chat-api/src/prompts/{constants,dto}`, `apps/chat-api/src/user-config/dto/update-installed-prompt.dto.ts`, `apps/chat-api/src/common/validators/dial-entity-name.validator.ts` (extraction + comment), `libs/chat-hooks/src/prompt/prompt.ts`. Closest models: share DTOs (#9448) for ids, `validateProjectName` for the frontend check.
- `libs/chat-hooks` stays isolated: the forbidden-character list is spelled out locally and pinned by tests, because the `./utils` entry must load without `chat-shared`.
- i18n: no new keys; English text of `promptEditor.error.nameInvalid` and `promptEditor.error.nameTooLong` changes.
- OpenAPI: DTO descriptions change (name limit now in bytes); regenerate with `npm run openapi`.
