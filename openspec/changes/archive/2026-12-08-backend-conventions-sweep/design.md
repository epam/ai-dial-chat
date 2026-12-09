## Context

The baseline is `origin/development` at `e00eac960`, in worktree `C:\tmp\b17`. The four parts are independent, and each ships as its own commit in one PR.

### A. `.dial_folder` copies

| Copy | Users |
| --- | --- |
| `HIDDEN_FILE` in `apps/chat-api/src/constants/dial.constants.ts` | resource identity, listing, deployments, the prompt and toolset mappers |
| `MARKER_NAME` in `apps/chat-api/src/files/files.constants.ts` | `files/batch/files-batch-operations.service.ts`, `files/folder/files-folder.service.ts`, `files/dto/marker-name.validator.ts` |
| `HIDDEN_FILE` in `libs/chat-shared/src/constants/dial.ts` | lib and `chat-hooks` users |
| private `FOLDER_PLACEHOLDER_NAME` in `libs/chat-shared/src/file-manager/FileManagerDestinationPanel/FileManagerDestinationPanel.tsx` | three uses in the same file |

chat-api imports nothing from `@epam/ai-dial-chat-shared`. `apps/chat-api/src/files/tests/html-preview-frame.spec.ts` shows the house pattern for a constant shared with a browser lib: read the lib's source file as text and compare values. Importing the package would resolve to its built `dist`.

### B. Title stream

`ConversationTitleStreamService.streamTitles(admission, token, res: Response)` runs one writer loop. It touches `res` in eight ways:

- `startSseResponse(res)`;
- `writeSseChunk(res, chunk)`;
- `waitForDrain(res, signal, timeoutMs)`, with the budget `min(SSE_DRAIN_TIMEOUT_MS, lifetime remaining)` computed only when a drain is needed;
- `res.on('close')` and `res.off('close')`;
- `res.destroyed` and `res.destroy()` when interrupted;
- `res.writableEnded` and `res.end()` otherwise.

`ConversationTitlesController.streamConversationTitles` admits the stream and passes `res` through the `ConversationService` binding. `apps/chat-api/src/conversations/listing/tests/conversation-title-stream.service.spec.ts` drives the service with a fake response. `apps/chat-api/src/conversations/tests/conversation-title-stream.controller.integration.spec.ts` drives the route.

### C. Org-unit rights

- **chat-api** (`org-unit-rights.util.ts`) implements `normalizeOrgUnitFolder`, `findOwningOrgUnit`, `canWriteAt` and `canWriteIntoOrgUnitAt` over `OrgUnitDto`.
- **The lib** (`libs/chat-shared/src/utils/org-unit.ts`) implements the same four over `OrgUnit`, adds a per-array memo, and has more rules (`canReadAt`, `canSaveToFolderAt`, `canRequestPublicationAt`, `canApprovePublicationsAt`, `isOrgUnitTreeFolder`).
- **The specs.** Both build units with the same `unit(folder, permissions)` shape. The chat-api spec (159 lines) states that its cases mirror the lib spec (405 lines).

### D. `as string` (42 lines in 12 production files)

| File | Casts | Kind |
| --- | --- | --- |
| `celebrations/celebration-manifest.normalizer.ts` | 23 | value already checked by `requireThat(isMatching(…))` / `typeof` |
| `conversations/generation/responses.adapter.ts` | 5 | enum to string (2), filtered attachment fields (2), `shift()` inside a length loop (1) |
| `user-config/user-config.service.ts` | 2 | id after a `typeof` check (1); multipart body (1, SDK gap) |
| `toolsets/mcp-app.service.ts` | 2 | `parseAs: 'text'` data (SDK gap) |
| `files/dto/marker-name.validator.ts` | 2 | `propertyName: string \| symbol` for `registerDecorator` |
| `applications/utils/application-body-mapping.ts` | 2 | localized `description` into a string-typed body (SDK gap) |
| `scheduled-task-unread/client-data-json-file.ts` | 1 | multipart body (SDK gap) |
| `conversations/utils/conversation-history-builder.ts` | 1 | `never` in an exhaustive `default` |
| `conversations/generation/background-message.ts` | 1 | id after `filter(backgroundGeneration != null)` |
| `conversations/generation/background-generation.service.ts` | 1 | id of the message `findPendingBackgroundMessage` found by its pending status |
| `content-sources/content-sources-registry.service.ts` | 1 | credential id when a token was resolved from it |
| `common/utils/resource-ownership.ts` | 1 | url after `filter(url != null)` |

## Goals / Non-Goals

**Goals:**

- One `.dial_folder` definition per side, kept equal by a test.
- No Express type in a domain service.
- One table of org-unit rights cases that both implementations must pass.
- No `as string` in chat-api production code outside three named SDK-gap helpers, enforced by lint.
- No runtime change anywhere.

**Non-Goals:**

- Merging the org-unit implementations.
- Moving the other Express-typed adapters.
- `as string[]` and casts in tests.
- Changing the SDK.

## Decisions

### D1 — Marker constant: `HIDDEN_FILE` on each side, with a source-text parity spec

- `MARKER_NAME` goes, and its three users import `HIDDEN_FILE` from `apps/chat-api/src/constants/dial.constants.ts`.
- The `.dial_folder` note that `files.constants.ts` keeps moves next to `HIDDEN_FILE`.
- `FileManagerDestinationPanel.tsx` replaces its private constant with the lib's `HIDDEN_FILE` (`../../constants/dial`).
- `apps/chat-api/src/constants/tests/dial-constants-parity.spec.ts` reads `libs/chat-shared/src/constants/dial.ts`, matches `export const HIDDEN_FILE = '…'`, and expects chat-api's value. When the export is missing, it fails with a message that names `HIDDEN_FILE`.

*Alternative: import from the lib.* The lib is a browser package, and the import would resolve to its build. Rejected.

### D2 — Title stream: an `SseSink` port built by the controller

`apps/chat-api/src/common/utils/sse.ts` gains:

```ts
export interface SseSink {
  start(): void;                                  // startSseResponse
  write(chunk: string): SseWriteResult;           // writeSseChunk
  waitForDrain(signal: AbortSignal, timeoutMs: number): Promise<'drained' | 'timeout' | 'aborted'>;
  onClose(listener: () => void): () => void;      // res.on('close'); returns the res.off
  finish(isInterrupted: boolean): void;           // destroy if interrupted and not destroyed, else end if not ended
}
export const createSseSink = (res: Response): SseSink => …;
```

- `streamTitles(admission, token, sink: SseSink)` replaces each `res` use with the matching sink call. The drain-budget arithmetic, the loop, the timers and the cleanup order stay as they are.
- `ConversationTitlesController` calls `createSseSink(res)`.
- The `ConversationService` binding keeps its name and only its parameter type changes.
- `conversation-title-stream.service.spec.ts` wraps its fake response with `createSseSink(fakeRes)` at each call site. That is the only edit to that spec.
- A new `common/utils/tests/sse-sink.spec.ts` covers the five operations against a fake response.

*Alternative: an async generator the controller drains.* It would move backpressure, close detection and the drain budget across a new boundary that the existing spec pins. Rejected for B17.

### D3 — Org-unit rights: a JSON case table in the lib, run by both specs

`libs/chat-shared/src/utils/tests/org-unit-rights.cases.json` holds four arrays. Units are written as `{ "folder", "permissions" }` and expanded by each spec's own `unit()`.

- **`normalizeOrgUnitFolder`:** `{ folder, expected }`.
- **`findOwningOrgUnit`:** `{ name, units, path, owner }`, where `owner` is the owning unit's folder or `null`.
- **`canWriteAt`:** `{ name, units, isAdmin, path, namespace, expected }`.
- **`canWriteIntoOrgUnitAt`:** `{ name, units, isAdmin, path, namespace, expected }`.

The rows are exactly the cases the two specs mirror today. The lib-only cases, such as encoded-folder matching, not guessing parents, read rules and the memo, stay in the lib spec.

- **The lib spec** imports the JSON.
- **The chat-api spec** reads it with `readFileSync` from the lib source path, as D1 does, so it does not depend on the lib build.
- **Both specs** replace their mirrored `it`s for the four functions with one `describe('shared org-unit rights cases')` that runs `it.each` over every array, titled by `name`.

Test names change only in that block. tasks lists the replaced titles, and the row count proves no case was dropped.

*Alternative: chat-api imports the lib's implementation.* This has the same boundary issue as D1. Rejected.

### D4 — `as string` narrowings with no runtime change

- **Normalizer:**
  - `requireThat` becomes `(condition: boolean, message: string): asserts condition`;
  - `isMatching` becomes `(value: unknown, pattern: RegExp): value is string`, and the `typeof … === 'string'` checks feed `requireThat` directly;
  - every cast after such a check goes.

  Where a value is read after a check on a different variable, the code takes a typed local from the checked expression and does not re-check it.
- **Filters:**
  - `resource-ownership` and `background-message` use type-predicate `filter` callbacks;
  - the Responses adapter's attachment filter becomes a predicate that types `data`/`url` and `type`;
  - its `role` casts go, because a string enum is already a string;
  - the `shift()` loop reads into a local and checks `!== undefined`.
- **`user-config` id:** the checked `id` is read into a typed local once.
- **Background generation service:** `findPendingBackgroundMessage` matches on `backgroundGeneration?.status`. Its return type is narrowed to a message whose `backgroundGeneration` is set, so `generationId` is typed by the return value.
- **Content source:** the credential id is carried in the same branch that resolved the token, so it is typed there.
- **`String(…)`:** the exhaustive `default` uses `String(mode)`, and the validator passes `String(propertyName)`. DTO properties are never symbol keys.

The specs of each touched file are the guard, and none of them changes.

### D5 — Three SDK-gap helpers

| Gap | Helper | Users |
| --- | --- | --- |
| `parseAs: 'text'` returns a string that the SDK types as the JSON body | `readTextResponseData(data: unknown): string` in `toolsets/` | `mcp-app.service.ts` (2) |
| a multipart upload takes `FormData`, but the SDK types `body` as `string` | `toUploadBody(formData: FormData): string` in `dial/` | `client-data-json-file.ts`, `user-config.service.ts` |
| DIAL accepts a localized `description` object, but the SDK types it as `string` | `toDialDescription(value): string` in `applications/utils/` | `application-body-mapping.ts` (2) |

- **The cast.** Each helper holds the one cast with an `eslint-disable-next-line no-restricted-syntax -- <the SDK gap>` comment.
- **Behaviour.** Each helper returns its input unchanged, including `undefined` and `null` for `readTextResponseData`. The callers keep their `?? ''`.

### D6 — The guard joins #10193's `no-restricted-syntax` entry

#10193 (`fix/chat-api-safe-error-logs`) adds a `no-restricted-syntax` entry for `src/**/*.ts`, ignoring specs and `tests/`. ESLint flat config replaces a rule's options instead of merging them, so a second entry for the same files would silently drop one guard.

- The `as string` selector, `TSAsExpression[typeAnnotation.type='TSStringKeyword']`, is added to that same entry, with a message naming this requirement.
- Slice 5 runs only after #10193 has merged and this branch is rebased onto it.
- If #10193 is still open when slices 1–4 are done, the PR ships without slice 5, and slice 5 follows as its own small PR.

## Risks / Trade-offs

- **[A narrowing changes runtime, for example a guard that throws]** → No narrowing adds a check. Each one only moves a check the code already makes into the type system. The specs of every touched file run unchanged.
- **[The sink changes write ordering or the drain budget]** → The service keeps its own arithmetic and calls the sink one-for-one where it used `res`. The title-stream spec runs unchanged except for the wrap, and so does the route spec.
- **[The JSON table loses a case]** → Before slice 3, the mirrored cases of both specs are listed in tasks. The row count must cover each one, and the titles are recorded.
- **[The guard conflicts with #10193]** → D6.
- **[The lib change reaches a published package]** → One private constant becomes an import in the same lib. The public API, README and bundle are unchanged, and `validate:docs` runs.

## Migration Plan

None. A normal release. Rollback is a revert.

## Open Questions

None blocking. Resolved by default:

- **OQ1:** the port, not a generator (D2).
- **OQ2:** a source-text parity spec, not a lib import (D1, D3).
- **OQ3:** the guard waits for #10193 (D6).
