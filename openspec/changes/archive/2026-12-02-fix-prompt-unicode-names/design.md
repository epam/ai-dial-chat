# Design

## Context

See proposal.md for motivation. Today every prompt DTO validates with an ASCII allowlist from `apps/chat-api/src/prompts/constants/prompt-path.constants.ts` (`PROMPT_NAME_PATTERN`, `PROMPT_PATH_PATTERN`, `OPTIONAL_PROMPT_PATH_PATTERN`, `PROMPT_ID_PATTERN`), copied into `libs/chat-hooks/src/prompt/prompt.ts` for the editor.

Observed, not assumed:
- **DIAL Core's own rule:** a path segment is rejected only for `/ { } "` and characters ≤ 0x1F (`ResourceDescriptorFactory.INVALID_FILE_NAME_CHARS`, `ai-dial-core` `origin/development`), plus a path-length limit. Core percent-encodes segments as UTF-8, so non-ASCII names are legal.
- **The application's name rule is stricter on purpose:** `: ; , = % & \` and tab are the client-side `NOT_ALLOWED_SYMBOLS` (ui-kit) / `PROHIBITED_CONVERSATION_NAME_CHARS_RE` (`chat-shared`) list for new names, mirrored by `dial-entity-name.validator.ts`. That file's comment calls the list "DIAL Core's own reject list"; that is inaccurate and is fixed here.
- **Reserved names are a complex-resource rule:** `v`, `files`, `.dial-resource`, `.dial-folder` are `ComplexResourceService.RESERVED_NAMES` in Core, which backs projects and skills (`ProjectHandler`, `SkillHandler`). Prompts are simple resources and Core does not reserve those names for them.
- `isDialResourceId` already follows Core's rule (plus `\`, `?`, `#`, empty/`.`/`..` segments, malformed `%`), has no prefix requirement and no reserved names; the share DTOs stack it with a catalog-path check.
- The prompts service sends paths through `encodeDialResourcePath`, which decodes each segment once and re-encodes it, so ids may arrive plain (as the BFF returns them) or percent-encoded.
- `libs/chat-hooks/src/prompt/prompt.ts` ships in the `./utils` entry, which must load without `@epam/ai-dial-chat-shared` (cold-load probes), so it cannot import the shared forbidden-character regex.
- No generic "check a path with options" helper beyond the above exists in `apps/chat-api` (searched `common/validators/`, `files/dto/file-path.validator.ts`, `isSafe*`/`IsValid*`).

## Goals / Non-Goals

**Goals:**
- Any prompt or folder DIAL Core can store is addressable (get, update, delete, move, favourite, share) by its own id.
- New names get one rule, applied identically by the form and the BFF, and prompts do not inherit complex-resource reservations.
- No new validator file and no copy of an existing validator.

**Non-Goals:**
- Core changes, skills, Custom App name, `IsValidFilePath` folder DTOs, prompt download file names, consolidating the frontend copies, migrating stored data (see proposal.md).
- Changing the behaviour of any existing validator: projects and every other caller of `isValidDialEntityName`, `isSafeDialPathSegment`, `isSafeDialRelativePath` stay byte-for-byte equivalent.

## Decisions

### D1. Two rules: addressing vs writing

| Field | Rule | Mechanism |
| --- | --- | --- |
| `id` on get/update/delete/move, favourites PATCH | Core-style resource id | `@IsDialResourceId()` + `@Matches(PROMPT_ID_PREFIX_PATTERN)` (as share DTOs stack `@IsDialResourceId()` with a catalog-path check) |
| `folderId`, `parentId`, `targetFolderId` (empty = root) | Core-style resource id | `@ValidateIf(v => v !== '')` + `@IsDialResourceId()`; `@IsOptional()` stays where the field is optional (the two conditions combine, so validation runs only for a non-null, non-empty value) |
| `path` on folder and public-item endpoints (non-empty) | Core-style resource id | `@IsDialResourceId()` with the existing `@MinLength(1)`/`@MaxLength(2048)` |
| `name` on create/rename prompt and folder | application resource-name rule | `@IsString()` + `@IsDialResourceName()`; `@MinLength`/`@MaxLength(256)` removed because 255 bytes ≥ 255 characters makes `MaxLength(256)` unreachable and the rule already rejects empty |

`PROMPT_ID_PREFIX_PATTERN` is `/^prompts\/[\w.-]+\/./` in `prompt-path.constants.ts` (bucket class equal to `BUCKET_NAME_PATTERN`; a `.`/`..` bucket is rejected by `isDialResourceId`). No `isPromptResourceId`, no prompts-local validator file.

Reads and deletes address something that already exists, so ids and paths use the lenient rule. Only names being written use the stricter one, as toolsets split create from update.

### D2. Extract the name rule in the shared file

In `apps/chat-api/src/common/validators/dial-entity-name.validator.ts`:

```ts
const DOT_SEGMENTS = new Set(['.', '..']);
const COMPLEX_RESOURCE_RESERVED_NAMES = new Set(['v', 'files', '.dial-resource', '.dial-folder']);
const RESERVED_NAMES = new Set([...DOT_SEGMENTS, ...COMPLEX_RESOURCE_RESERVED_NAMES]); // unchanged for isSafeDialPathSegment

/** Application rule for a new resource name; stricter than Core. No complex-resource reservations. */
export const isValidDialResourceName = (value: unknown): value is string => {
  // existing checks of isValidDialEntityName, with `!DOT_SEGMENTS.has(value)` instead of RESERVED_NAMES
};

/** Name of a complex resource (project, skill): the resource-name rule plus Core's reserved names. */
export const isValidDialEntityName = (value: unknown): value is string =>
  isValidDialResourceName(value) && !COMPLEX_RESOURCE_RESERVED_NAMES.has(value);
```

plus `IsDialResourceName` and `DIAL_RESOURCE_NAME_VALIDATION_MESSAGE` (the existing message without "must not be a reserved name", saying `.`/`..` instead). `isValidDialEntityName`, `IsDialEntityName`, `isSafeDialPathSegment` and `isSafeDialRelativePath` keep their results; the existing `dial-entity-name.validator.spec.ts` must pass unchanged. The comment above `DIAL_ENTITY_NAME_FORBIDDEN_CHARS_RE` is rewritten to say the list is the application's rule, kept equal to the client lists, and that Core itself rejects only `/ { } "` and control characters.

Alternatives: (A) Unicode allowlist — rejected, still strands existing prompts with punctuation or emoji. (C) no validation, let Core decide — rejected, Core's 400 would reach users unmapped and traversal protection would rest on Core alone. (D) a prompts-local validator file — rejected, it would copy the shared checks. (E) `isSafeDialRelativePath`/`IsDialEntityName` unchanged — rejected, they reject `v`/`files`. (F) `IsValidFilePath`/`isConversationPath` — rejected, see proposal.md.

### D3. Frontend: same shape as `validateProjectName`

`validatePromptName` in `libs/chat-hooks/src/prompt/prompt.ts` keeps `Required`, adds `TooLong` by UTF-8 byte length (`PROMPT_NAME_MAX_BYTES = 255`, `TextEncoder`), then `InvalidName` for the forbidden characters (`: ; , = / \ { } % & "`, tab), for `\p{Cc}` and the bidi codepoints (U+200E, U+200F, U+202A–U+202E, U+2066–U+2069), and for `.`/`..`. The order matches `validateProjectName` so a long non-Latin name reports `TooLong`. The characters are spelled out locally (the `./utils` cold-load contract). `PROMPT_NAME_MAX_LENGTH` (256) stays exported because the README uses it with `getRemainingCharacters`; the 255-byte check subsumes the 256-character one for validation. The name field has no character counter, so nothing promises a limit a non-Latin name cannot reach.

`tests/prompt.spec.ts` pins the forbidden characters to `PROHIBITED_CONVERSATION_NAME_CHARS_RE` and runs the same case table as `validateProjectName`'s spec (imported if lint allows a test-only dependency on `@epam/ai-dial-projects`, otherwise the table is copied). Copy count is three (BFF, `libs/projects`, `libs/chat-hooks`); consolidation is a follow-up.

Editing: `isUnchangedPromptName(name, storedName)` (same module, pure) compares trimmed values. `PromptEditor` skips `validatePromptName` for an unchanged name, in both the submit check and the live `handleFieldChange` check, and passes `name: undefined` to `updatePrompt` and to `createPromptSaveAdapter`'s body. `UpdatePromptDto.name` is optional and the BFF treats an omitted name as no rename (`dto.name ?? currentName`), so nothing changes server-side. The helper lives in `libs/chat-hooks` because it is host-agnostic logic over the stored value; the app only passes `loadedValues.name`.

Messages: `promptEditor.error.nameInvalid` takes the text of `projects.create.errors.nameInvalid` verbatim; `promptEditor.error.nameTooLong` becomes `The name is too long`, as `projects.create.errors.nameTooLong` reads. No new keys. The app keeps mapping `PromptFieldError` to these keys.

### D4. Specs

`dial-resource-id-validation` is the canonical spec of the id rule; the delta adds the prompt endpoints there, and `prompts-api`/`prompts-folders`/`prompt-favorites` reference it instead of restating the rule.

### D5. OpenAPI and authorization

DTO descriptions stop saying "letters, digits, spaces…" and state the byte limit for names. `npm run openapi`, then `npm run openapi:check`; the generated client is not hand-edited. No operation, parameter or schema-shape change, so no `server-api` change. Authorization is unchanged: DIAL Core authorizes by the resource the id names.

## Risks / Trade-offs

- [A prompt whose literal name contains `%XX` (not creatable via the BFF, possible from older clients) is decoded by `encodeDialResourcePath` into a different resource — the existing #8974 behaviour] → unchanged; `isDialResourceId` accepts valid `%XX` in ids and `%` stays forbidden in new names.
- [`isDialResourceId` accepts `%2F` inside a segment] → `encodeDialResourcePath` re-encodes it as one segment and Core rejects a decoded `/`; a test asserts such an id never resolves to another bucket or path.
- [New names are limited to 255 bytes and may not have surrounding whitespace; the old rule allowed 256 ASCII characters and padded names] → matches projects and conversation renames; existing stored names stay addressable because ids are not byte-limited; the form trims.
- [Extracting `isValidDialResourceName` touches a file projects depends on] → `isValidDialEntityName` is defined as the new function plus the reserved set, and its existing spec must stay green untouched.
- [`@ValidateIf` with `@IsOptional` on one field] → covered by DTO tests (undefined, `''`, valid, `a//b`).
- [Frontend and backend rules are copies] → pinning tests; consolidation is a follow-up.

## Migration Plan

No data migration. Deploy backend and frontend together; either order is safe because the backend rule is a superset of the old one for ids and paths, and the frontend name check mirrors the BFF. Rollback: revert the commit.
