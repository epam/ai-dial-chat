## Why

This is the second wave of refactoring plan item B16. The first wave (`openspec/changes/archive/2026-12-04-split-backend-mega-specs/`) split the four `apps/chat-api` specs over 2,000 lines. It left the 1,580–1,710-line specs as follow-ups. Since then one of them has grown past 2,000 lines: `auth.controller.spec.ts` went from 1,582 to 2,048 lines after #10170, #10180 and #10181. All four specs chosen here are over 1,600 lines. To change one concern you scroll past cases for every other concern, and a failing run cannot be narrowed to a concern by file name.

Measured on `989dab882` (`origin/development`) from `C:\tmp\b16b\apps\chat-api` with the vitest JSON reporter:

| Spec | Lines | `it` occurrences | Executed | Time (JSON) |
| --- | --- | --- | --- | --- |
| `apps/chat-api/src/auth/auth.controller.spec.ts` | 2048 | 94 | 118 | 1.90 s |
| `apps/chat-api/src/conversations/lifecycle/tests/conversation-lifecycle.service.spec.ts` | 1707 | 71 | 71 | 0.16 s |
| `apps/chat-api/src/share/invitation/tests/share-invitation.service.spec.ts` | 1685 | 58 | 58 | 0.05 s |
| `apps/chat-api/src/usage-history/tests/usage-history.service.spec.ts` | 1639 | 51 | 78 | 3.06 s |

Occurrences are counted with `grep -cE "^\s*it(\.each(<.*>)?)?[(\x60]"`. The first wave's pattern missed `it.each<…>(`, and `usage-history.service.spec.ts` has two of those.

## What Changes

**Test-only change.** No production module, route, DTO, OpenAPI contract or behavior changes.

Each spec is split verbatim into per-concern spec files and one `*.fixtures.ts` module, using the first wave's method:

- `describe` and `it` bodies move byte-for-byte, cut by line ranges.
- When a describe is cut across files, each slice keeps the same describe chain. Full test names (ancestors plus title) do not change.
- Sameness is proven per spec:
  - the sorted full test names from vitest JSON reports before and after are equal;
  - the summed `it` occurrence count is equal;
  - each new file passes when run alone.

| Original spec | New files | Shared module |
| --- | --- | --- |
| `auth/auth.controller.spec.ts` | `auth/tests/auth.controller.{login,callback,userinfo,session,logout}.spec.ts` | `auth/tests/auth-controller.fixtures.ts` |
| `conversation-lifecycle.service.spec.ts` | `conversation-lifecycle.{create,duplicate,delete,rename}.spec.ts` | `conversation-lifecycle.fixtures.ts` |
| `share-invitation.service.spec.ts` | `share-invitation.{create-link,attached-prompts,accept}.spec.ts` | `share-invitation.fixtures.ts` |
| `usage-history.service.spec.ts` | `usage-history.service.{availability,budget,totals}.spec.ts` | `usage-history-service.fixtures.ts` |

Except for auth, each spec's new files stay in its own `tests/` folder. The auth spec is the only one that sits next to its source (`auth/`); its replacements move into the existing `auth/tests/` folder (design D6).

The fixtures modules follow the first wave's models:

- `apps/chat-api/src/conversations/streaming/tests/conversation-streaming.fixtures.ts:240` (`setupStreamingService`) for the lifecycle harness;
- `apps/chat-api/src/files/tests/files-controller.fixtures.ts:38` (`buildApp`) for the auth Nest app builder;
- `apps/chat-api/src/deployments/details/tests/deployments-details.fixtures.ts:42` (`makeService`) for the share-invitation factory.

Each original file is deleted in the commit that creates its replacements. No case is deleted, weakened or retargeted.

**Not in scope** (design "Other candidates"):

- `publish/tests/publish.service.spec.ts` (1679 lines): open PR #10201 edits it.
- `conversations/generation/conversation-generation.service.spec.ts` (1567 lines): open PRs #10185 and #10188 edit it.
- `conversations/listing/tests/conversation-listing.service.spec.ts` (1646 lines) is left as is: 54 of its 56 cases sit in one `listConversations` describe, ordered so that each concern's cases are spread across the file (design Open Question 5).

**Non-goals:** no new or deduplicated cases, no refactor of moved code (for example the `QueryKind` union in the usage-history fixtures stays as it is), and no vitest, tsconfig or ESLint configuration change.

**Alternatives considered:**

- Extracting only the fixtures and keeping one file per subject would leave three of the four over 1,200 lines, so it was rejected.
- A full rewrite into shared harnesses would break the verbatim rule that makes the move reviewable, so it was rejected.
- The first wave's per-concern split with verbatim moves is kept.

## Acceptance criteria

- Per subject, the executed count and the sorted list of full test names are equal before and after: 118, 71, 58 and 78. Every status is `passed`.
- The summed `it` occurrences per subject equal 94, 71, 58 and 51.
- Every new file passes alone.
- The spec and app typechecks with declaration emit show only the known environmental errors.
- `npm run validate:specs` and `npm run validate:docs` pass.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `auth-callback-service`:
  - adds where the `AuthController` integration cases live;
  - updates "Each service has a unit spec", which names `apps/chat-api/src/auth/auth.controller.spec.ts`.
- `conversation-service-decomposition`: adds where the `ConversationLifecycleService` cases live.
- `bulk-conversation-deletion-api`: updates "ConversationLifecycleService unit tests cover deletion logic" to the delete file.
- `conversation-deployment-selection`: updates "Backend and frontend tests for deploymentId" to the create file.
- `share-service-decomposition`: adds where the `ShareInvitationService` cases live.
- `user-usage-history`: adds where the `UsageHistoryService` cases live.

`docs/auth/testing-current-auth-implementation.md` names `auth.controller.spec.ts`. The auth slice edits that line directly.

## Impact

- `apps/chat-api/src/{auth,conversations/lifecycle,share/invitation,usage-history}/**/tests/`: four specs are replaced by 15 spec files and four fixture modules.
- `openspec/specs/{auth-callback-service,bulk-conversation-deletion-api,conversation-deployment-selection}/spec.md`: path references, updated through MODIFIED deltas (design D7).
- `docs/auth/testing-current-auth-implementation.md`: one path.
- No configuration change. No shared lib, global provider or user-visible string is touched, so there is no i18n, RTL or accessibility impact.
- CI time: each new file pays module setup again. The design records wall-clock baselines per folder and a merge rule.
- **Rollback:** revert the slice commit. Each slice is independent, and nothing outside the tests, the three spec references and one docs line depends on it.
