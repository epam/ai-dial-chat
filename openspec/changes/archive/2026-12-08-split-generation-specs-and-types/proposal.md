## Why

`apps/chat-api/src/conversations/generation/` holds the three largest generation specs, and since PRs #10185 and #10188 merged, no open PR edits them. These were left out of the previous split wave because those PRs were open. They are:

| Spec | Lines | `it` occurrences |
| --- | --- | --- |
| `conversation-generation.service.spec.ts` | 2253 | 98 (7 `it.each`) |
| `background-generation.service.spec.ts` | 1357 | 54 (2 `it.each`) |
| `responses.adapter.spec.ts` | 1220 | 58 (4 `it.each`) |

The registry spec is the largest spec in `apps/chat-api`. It mixes 24 concerns, from shutdown and Stop to timers, subscribers and memory diagnostics, plus a 490-line characterization block. To change one concern you scroll past every other concern, and a failing run cannot be narrowed by file name.

Separately, B15 (`openspec/changes/archive/2026-12-04-split-generation-registry/`, design OQ5) left one follow-up: move the registry's public enums and interfaces out of the facade. `conversation-generation.service.ts` is 787 lines, and 78 of them are the public type block that every importer reads before the class.

Both items touch the same domain and the same guard, so they ship as one PR with one commit per part. Splitting the registry spec first gives the type move a per-concern safety net.

## What Changes

**Part 1: spec splits (test-only).** Each spec is split verbatim into per-concern files plus one fixtures module, by the method of the two previous waves (`openspec/changes/archive/2026-12-07-split-backend-mega-specs-2/`):

- `describe` and `it` bodies move byte for byte.
- A file that takes part of a describe keeps the same describe chain, so full test names do not change.
- Sameness is proven per spec in three ways:
  - the sorted full names from vitest JSON reports before and after are equal;
  - the summed `it` count is equal;
  - each new file passes alone.

| Original spec | New files under `generation/tests/` | Fixtures |
| --- | --- | --- |
| `conversation-generation.service.spec.ts` | `conversation-generation.{lifecycle,shutdown-and-stop,expiry,finalization,subscribers,diagnostics,characterization}.spec.ts` | `conversation-generation.fixtures.ts` |
| `background-generation.service.spec.ts` | `background-generation.{start-and-relay,stop,save-client-conversation,diagnostics}.spec.ts` | `background-generation.fixtures.ts` |
| `responses.adapter.spec.ts` | `responses.adapter.{request,input-items,relay}.spec.ts` | `responses-adapter.fixtures.ts` |

The folder has no `tests/` subfolder today. Most chat-api domains keep their specs in one (473 files against 62 siblings), and 14 more sibling files would crowd a source folder of 31 files. The other ten sibling specs stay where they are (design D2).

**Part 2: registry types.**

- The public enums and interfaces move from `conversation-generation.service.ts` into a new `generation-registry.types.ts`:
  - `GenerationStatus`, `GenerationLifecycleState`, `GenerationCancelReason`;
  - `GenerationLease`, `GenerationCancellation`, `GenerationTerminalEvent`, `GenerationAttachment`.
- The service re-exports them. The 30 files that import them keep their imports. The `generation-registry-decomposition` requirement, that code outside the registry imports only the service's exports, keeps holding.
- The injection token, the default constants and the internal `GenerationEntry` stay in the service.

**Not in scope:**

- `conversations/listing/tests/conversation-listing.service.spec.ts`. Its cases are interleaved in one describe, so it cannot be split verbatim (wave 2, Open Question 5).
- `publish/tests/publish.service.spec.ts`, because open PR #10201 edits it.
- Moving the ten other sibling specs of `generation/`.
- Any test dedupe or refactor of moved code.
- Rewriting importers to a new path.

**Alternatives considered:**

- **Splitting the specs but keeping them as siblings.** This matches the folder's current habit but adds 14 files next to the sources. Rejected (design D2).
- **Moving the types into the existing `generation.types.ts`.** That file holds the Responses and Chat Completions wire types and the preparation steps, a different concern. A 330-line mixed file is worse than two focused ones. Rejected (D4).
- **Moving the types and rewriting all 30 importers.** This would add churn across the conversations domain, and it would change the "import only the service's exports" requirement without a reader benefit. Rejected (D4).

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `generation-registry-decomposition`:
  - The facade requirement names `generation-registry.types.ts` as the home of the public types, which the service re-exports.
  - A new requirement lists the per-concern registry specs.
- `background-responses-generation`:
  - The "Helper behavior is unchanged" scenario cites the split spec files instead of `background-generation.service.spec.ts`.
  - A new requirement lists the per-concern background specs.
- `responses-api-generation`: a new requirement lists the per-concern Responses adapter specs.

## Impact

- **Code:**
  - `apps/chat-api/src/conversations/generation/conversation-generation.service.ts`: the type block moves out, and re-exports are added.
  - New: `apps/chat-api/src/conversations/generation/generation-registry.types.ts`.
  - Importers do not change.
- **Tests:**
  - The three specs are replaced by 14 spec files and 3 fixtures modules in `apps/chat-api/src/conversations/generation/tests/`.
  - No case is added, removed, weakened or retargeted.
- **Docs:** `docs/responses-api-integration.md` cites `responses.adapter.spec.ts` in its file table and will point to the new files.
- **API / OpenAPI / generated client:** none. No controller, DTO or decorator changes.
- **Libs, frontend, i18n, RTL, feature flags, env:** none.
- **Rollback:** revert the branch. There is no data or contract change.

## Acceptance criteria

- For each of the three specs, the sorted full test names and the executed count from vitest JSON reports are identical before and after, and every new file passes alone.
- No spec file under `generation/tests/` is over 700 lines, except `conversation-generation.characterization.spec.ts`, which is one describe moved whole (about 490 lines today).
- `conversation-generation.service.ts` loses its public type block. The expected size is about 715 lines, and the measured number is recorded instead of bending code to a target. No file outside `generation/` changes its imports.
- Typecheck of the chat-api app and spec programs shows no new error, with declaration errors reported (`noEmitOnError: false`). ESLint is clean on every touched file.
- `openspec validate split-generation-specs-and-types --strict`, `npm run validate:specs` and `npm run validate:docs` pass.
