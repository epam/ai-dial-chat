## Why

Refactoring plan item B16 (`split-backend-mega-specs`). The backend services were split along clear seams, but several of their spec files were not. Four `apps/chat-api` specs are still over 2,000 lines. A change to one concern means scrolling past thousands of lines of unrelated cases, and a failing run cannot be narrowed to a concern by file name. Measured on `e81e465a9` from `apps/chat-api` with the vitest JSON reporter:

| Spec | Lines | `it` occurrences | Executed | Time |
| --- | --- | --- | --- | --- |
| `apps/chat-api/src/conversations/streaming/tests/conversation-streaming.service.spec.ts` | 4510 | 100 | 107 | 1.6 s |
| `apps/chat-api/src/files/tests/files.controller.spec.ts` | 2498 | 122 | 135 | 3.8 s |
| `apps/chat-api/src/app-config/tests/app-config.service.spec.ts` | 2344 | 125 | 192 | 0.8 s |
| `apps/chat-api/src/deployments/details/tests/deployments-details.service.spec.ts` | 2219 | 98 | 120 | 0.2 s |

Occurrences are counted with `grep -cE "^\s*it(\.each)?[(\x60]"`.

## What Changes

**Test-only change.** No production module, route, DTO, OpenAPI contract or behavior changes.

Each of the four specs is split verbatim into per-concern spec files in the same `tests/` folder, following the frontend change `split-view-specs-after-extraction` (#10154):

- Every `describe` keeps its name and nesting, and every `it` keeps its name and body.
- When a describe is cut across files, each slice keeps the same describe chain, so full test names (ancestors plus title) stay identical.
- Shared constants, factories and setup move to one `*.fixtures.ts` module per subject, next to the specs. This follows the existing `tests/**/*.fixtures.ts` modules in `apps/chat-api`.

| Original spec | New files (same `tests/` folder) | Shared module |
| --- | --- | --- |
| `conversation-streaming.service.spec.ts` | `conversation-streaming.{recovery,routing,payload,responder,annotations,registry-races,foreground-lock}.spec.ts` | `conversation-streaming.fixtures.ts` |
| `files.controller.spec.ts` | `files.controller.{upload,download,listing,mutations,sharing}.spec.ts` | `files-controller.fixtures.ts` |
| `app-config.service.spec.ts` | `app-config.service.{client-config,client-config-caching,served-applications,catalog-permissions,flags,managed}.spec.ts` | `app-config-service.fixtures.ts` |
| `deployments-details.service.spec.ts` | `deployments-details.{limits-usage,details,invalidation}.spec.ts` | `deployments-details.fixtures.ts` |

The streaming spec is cut along the seams of the B12 split (`stream-completion-request.ts`, `generation-preparation.ts`, `conversation-completions.responder.ts`, `foreground-generation-lock.ts`).

Each original file is deleted in the commit that creates its replacements. The executed count and the sorted list of full test names are equal before and after. No case is deleted, weakened or retargeted.

**Not in scope:**

- `apps/chat-api/src/publish/tests/publish.service.spec.ts` (2274 lines). Open PR #10173 (B22, extract the publication reader) rewrites it. Splitting it now would conflict with that PR. Re-measure it after #10173 merges.
- The 1,580–1,710-line specs (`auth.controller.spec.ts`, `usage-history.service.spec.ts`, `conversation-listing.service.spec.ts`, `share-invitation.service.spec.ts`, `conversation-lifecycle.service.spec.ts`). Each is under 2,000 lines and covers one service. They are recorded as follow-ups.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `conversation-service-decomposition`: records where the streaming service cases live.
- `files-service-decomposition`: records where the files controller cases live.
- `client-config-endpoint`: records where the `AppConfigService` cases live.
- `deployments-toolsets-service-decomposition`: records where the `DeploymentsDetailsService` cases live.

`file-manager-delete-api` names `files.controller.spec.ts` in its `## Tests` section. That section is not a requirement, so a delta cannot change it. The files slice edits that line in the main spec directly (see design Open Questions).

## Impact

- `apps/chat-api/src/**/tests/`: four specs replaced by 20 spec files and four fixture modules.
- No change to `apps/chat-api/tsconfig.app.json`, `tsconfig.spec.json` or `eslint.config.mjs` (design D4).
- `openspec/specs/file-manager-delete-api/spec.md`: one path in its `## Tests` section.
- CI time: each new file pays module setup again. Expected growth is a few seconds for the project.
