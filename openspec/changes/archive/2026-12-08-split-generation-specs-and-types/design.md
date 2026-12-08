## Context

- **Baseline:** `origin/development` at `d66882e4d`, in worktree `C:\tmp\gensplit`.
- **Previous waves:**
  - `openspec/changes/archive/2026-12-04-split-backend-mega-specs/`
  - `openspec/changes/archive/2026-12-07-split-backend-mega-specs-2/`

  Both split specs verbatim into per-concern files plus a `*.fixtures.ts` module, and proved sameness with sorted full test names from vitest JSON reports.
- **B15** (`openspec/changes/archive/2026-12-04-split-generation-registry/`) left OQ5: move the registry's public enums and interfaces out of the facade. When B15 merged, the facade was 672 lines. It is 787 now, because #10188 added the shutdown and finalization fixes.

### Registry spec map (`conversation-generation.service.spec.ts`, 2253 lines)

- **Lines 1–74:** module scope.
  - Imports.
  - Constants: `OWNER_KEY`, `OTHER_OWNER_KEY`, `PATH`, `GENERATION_ID`.
  - `TestMetricReader`, `makeMessage`, `makeConfigService`, `destroyNow`.
- **Lines 75–1761:** `describe('ConversationGenerationService')`. Its `beforeEach` and `afterEach` (lines 76–84) build a service and destroy it.
- **Lines 1763–2253:** the separate top-level `describe('registry timing and bookkeeping characterization')`, with its own hooks and a `collectGaugePoints` helper.

| Nested describe (lines) | Target file |
| --- | --- |
| `shutdown flush of foreground entries` (86–287), `storage-authorized Stop` (289–359) | `shutdown-and-stop` |
| `hasLocalForegroundGeneration` (361–386), `register` (388–431), `owner isolation` (433–463), `attach` (465–489), `seedAssembledMessage / applyChunk` (491–521), `getCancellation / getAssembledMessage` (523–550), `complete` (552–565), `error` (567–612), `abort` (614–623), `a present entry is always a conflict` (765–788) | `lifecycle` |
| `log redaction` (625–686), `generation memory diagnostics` (1433–1653) | `diagnostics` |
| `stale expiry cancels, never removes` (688–763), `max-duration timeout` (790–908), `preparation-phase entries` (910–943), `abandoned preparation — …` (945–1128) | `expiry` |
| `a throwing terminal listener …` (1130–1176), `many concurrent attach subscribers` (1178–1194), `race matrix — …` (1655–1760) | `subscribers` |
| `finalization bound — …` (1196–1277), `attach after the finalization bound` (1279–1431) | `finalization` |
| the characterization describe (1763–2253) | `characterization` |

### Background spec map (`background-generation.service.spec.ts`, 1357 lines)

- **Lines 1–252:** module scope. It holds no `vi.mock`, only imports and helpers: `GEN`, `RESPONSE_ID`, `makeStore`, `sse`, `created`, `delta`, `completed`, `makeCore`, `makeService`, `params`, `drain`, `pendingMessage`.
- **Five top-level describes:**
  - `BackgroundGenerationService.startAndRelay` (253–642) goes to `start-and-relay`;
  - `.stop` (644–878) goes to `stop`;
  - `.saveClientConversation` (880–1273) goes to `save-client-conversation`;
  - `background generation memory` (1275–1321) and `background generation telemetry` (1323–1357) go to `diagnostics`.

### Responses adapter spec map (`responses.adapter.spec.ts`, 1220 lines)

- **Module scope:** `makeMockRes` and `textToStream` (13–32).
- **`describe('generation.types — Responses terminal-state types')`** (33–56).
- **`describe('ResponsesAdapter')`** (58–1220). It opens with a `makeAdapter` closure (59–64) and nests:
  - `buildRequest` (66–353), `project id header` (546–579): both go to `request`;
  - `buildInputItem — exercised via buildRequest` (354–545): goes to `input-items`;
  - `stream pass-through` (581–631), `relay` (633–1219), plus the types describe: all go to `relay`.

## Goals / Non-Goals

**Goals:**

- Split the three specs into per-concern files with identical full test names and counts.
- Shared helpers go to one fixtures module per spec.
- Move the registry's public types into `generation-registry.types.ts` without changing any importer.

**Non-Goals:**

- Splitting `conversation-listing` or `publish.service` specs.
- Moving the other sibling specs of `generation/`.
- Dedupe, renaming or retargeting of cases.
- Moving `GenerationEntry`, the default constants or the injection token.
- Any vitest, tsconfig or ESLint change.

## Decisions

### D1 — Verbatim moves with the waves' proof

Bodies move by line range.

- Each new file opens with the imports it uses and imports the helpers from the fixtures module.
- A file that takes nested describes of `ConversationGenerationService` or `ResponsesAdapter` reopens the parent describe with the same title. It also repeats the parent's hooks (lines 76–84) or the `makeAdapter` closure, so the describe chain and full names stay the same.

The proof per spec:

- the sorted full names from the vitest JSON reports before and after are equal (`compare-names.cjs`);
- the executed count and the summed `it` occurrence count are equal;
- each new file passes alone.

No assertion, title, mock value or request changes.

- *Alternative: extract only the fixtures.* The registry spec would stay at about 2180 lines. Rejected.

### D2 — New files go to `generation/tests/`

The folder has 31 files and no `tests/` subfolder. The rest of chat-api puts specs in `tests/` 473 times and next to the source 62 times. The previous wave moved sibling specs into an existing `tests/` folder (auth).

The 14 new specs and 3 fixtures modules go to a new `generation/tests/`. The ten other sibling specs stay; moving them is out of scope and is recorded as a follow-up.

- *Alternative: keep the new files as siblings.* This would put 45 files in one source folder. Rejected.

### D3 — File names

- Spec files keep their subject prefix and add a concern suffix: `conversation-generation.<concern>.spec.ts`, `background-generation.<concern>.spec.ts`, `responses.adapter.<concern>.spec.ts`.
- Fixtures modules are `conversation-generation.fixtures.ts`, `background-generation.fixtures.ts` and `responses-adapter.fixtures.ts`, following `conversation-lifecycle.fixtures.ts` from wave 2.
- Every function a fixtures module exports declares its return type. Spec programs emit declarations, and a test helper without one fails with TS2883/TS4023.

### D4 — Registry types: a new file, re-exported by the service

`apps/chat-api/src/conversations/generation/generation-registry.types.ts` receives, verbatim with their JSDoc, the block at `conversation-generation.service.ts` lines 44–121:

- `GenerationStatus`, `GenerationLifecycleState`, `GenerationCancelReason`;
- `GenerationLease`, `GenerationCancellation`, `GenerationTerminalEvent`, `GenerationAttachment`.

The service imports what it uses and re-exports all seven names (`export { … } from './generation-registry.types'`, types with `export type`).

- **The requirement still holds.** `generation-registry-decomposition` says code outside the registry imports only the service's exports. That stays true, and none of the 30 importing files changes.
- **Collaborators.** `GenerationLeaseStore` and `GenerationExpiryScheduler` may import from the types file directly. They are inside the registry.
- **What stays in the service:**
  - `GENERATION_SHUTDOWN_FLUSH_MS` (an injection token);
  - `DEFAULT_MAX_GENERATION_DURATION_MS` and `DEFAULT_GENERATION_FINALIZE_TIMEOUT_MS` (the service's config defaults);
  - the internal `GenerationEntry`.

Alternatives:

- *Alternative: put them into `generation.types.ts`.* That file holds the Responses and Chat Completions wire types and `GenerationPreparationStep`. Rejected for mixing concerns.
- *Alternative: rewrite the 30 importers to the new path.* This adds churn and a requirement change without a reader benefit. Rejected.
- *Size:* the service drops by about 72 lines to about 715. The OQ5 estimate of about 520 predates #10188. The measured number is recorded.

### D5 — Order of the parts

1. Baseline.
2. Split the registry spec.
3. Move the types, guarded by the split registry specs plus every spec that imports the moved names.
4. Split the background spec.
5. Split the Responses adapter spec.
6. Docs and specs.

Each part is one commit, green on its own.

### D6 — Docs and specs

- `docs/responses-api-integration.md`: the "Responses-adapter unit tests" row cites the three new files.
- `generation-registry-decomposition`:
  - MODIFIED facade requirement: names the types file and the re-export;
  - ADDED requirement: per-concern registry specs.
- `background-responses-generation`:
  - MODIFIED "Background path helpers live outside the service file": its scenario cites the split files;
  - ADDED requirement: per-concern background specs.
- `responses-api-generation`: ADDED requirement, per-concern adapter specs.

## Risks / Trade-offs

- **[A hook or closure is missed when a describe is reopened in another file, so a case passes for the wrong reason or fails alone]** → Mitigation: each file runs alone, and names and counts are compared per spec.
- **[Module-level state leaks between files, for example the global meter provider in memory diagnostics]** → Mitigation: each file runs in its own vitest module context, and the alone-run catches a dependency on order.
- **[The re-export changes the runtime shape of the enums]** → Mitigation: `export { … } from` keeps the same enum objects. The typecheck of both programs runs with declaration emit, and the guard covers every spec importing the names.
- **[Declaration errors on exported fixtures]** → Mitigation: explicit return types, plus a typecheck with `noEmitOnError: false` and a TS4094 probe.

## Migration Plan

None. A normal release. Rollback is a revert of the branch.

## Open Questions

None blocking. Resolved by default:

- **OQ1:** put the new files in `generation/tests/` (D2).
- **OQ2:** use a new types file with re-exports (D4).
