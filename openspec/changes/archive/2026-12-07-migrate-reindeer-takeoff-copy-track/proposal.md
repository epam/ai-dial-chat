# Proposal: migrate ReindeerTakeoff to the copy-track pack adapter (S7 batch 2)

> **Outcome (2026-12-07): no-go.** The spike's start-page reachability row failed (`design.md` "Gate result", `evidence/spike.md`). This change now records the reassessment only:
>
> - the `reindeer-takeoff` row stays `retain`, `adapter-pending`, with the measured reason and a new reopen condition;
> - nothing is published, and no library code changes.
>
> The sections below describe the plan as proposed.

## Why

The `reindeer-takeoff` row of `celebration-migration-portfolio` is `retain, adapter-pending`, and its reopen condition has held since 2026-11-22: `interaction-copy-track-v1` defines the `composer-word` role and the `rim-word` section, and `copy-track-adapter.spec.ts` already exercises them. The Themes and release owner decided on 2026-12-07 that ReindeerTakeoff ships as a pack scene this December. The season runs on `release-1.4`: stable `1.4.0` is due by 2026-12-11, and `1.4.x` patches are allowed until the end of the season. `release-1.4` and `development` carry the same `libs/celebrations` code, adapter included. If the scene fits the released adapter unchanged, a new `new-year-default` version reaches 1.4 clients with no Chat release. This change reassesses the row with its own evidence (#9226, S7.2, batch 2).

## Problem

- The compiled scene (`libs/celebrations/src/new-year/utils/reindeer-*.ts`, 2,559 physical / 2,524 non-empty scene-specific lines at `2c6a8a83f`) generates its whole 23 s composition at activation from measured geometry: leg contacts, the word lift, the flight altitude and the snow wake.
- Several of its behaviours have no direct counterpart in the released adapter:
  - a host `clip-path` that confines the walk to the composer rim and opens at takeoff (`reindeer-animation.ts`, `onPlaybackStarted`);
  - a cast that stands near the rim's far end and stretches the ribbon to the word, where `rim-word` places the stance just before the word (`utils/copy-track-stages.ts`, the `ComposerWord` candidate);
  - an eased walk with distance-driven feet, where the adapter repeats authored step cycles;
  - an altitude that follows the viewport height.
- The secret phrase is consumed only by the start-page composer (`apps/chat/src/components/NewConversationComposer/NewConversationComposer.tsx:437`). There the greeting sits above the composer, and the `rim` stage rejects a band that crosses the heading. Batch 1 never reached `rim` on the local stand for this reason. So it is open whether `rim-word` is reachable at all where the scene can be triggered.

## Solution

Follow batch 1 (`openspec/changes/archive/2026-11-23-migrate-snowman-delivery-copy-track/`) and its closing change (`…/2026-11-26-close-snowman-delivery-batch-1/`):

1. **Inventory.** Record the compiled story, beats, timing, anchors, fallbacks, audio (none) and suites.
2. **Spike and go/no-go gate.** Prepare the ReindeerTakeoff trunk through the released adapter against synthetic and real `ConversationInput` hosts. The thresholds are fixed in the design before the spike runs. The gate has a separate **"no Chat change needed"** criterion:
   - **No Chat change.** The pack alone ships to `release-1.4` clients.
   - **A Chat change is needed.** It must be a small, generic adapter change with tests and a `celebration-copy-track` delta, with no dependency that exists only on `development`, so it can be cherry-picked into `release-1.4` before `1.4.0` or in a `1.4.x` patch.
   - **A rule change.** A change to a stage or role rule needs a new capability ID. That is no-go for this season.
3. **On go, the authored asset.** Two sections in authored order:
   - `rim-word`: the ribbon catches the copied word;
   - `rim`: no copy, with a `ct-if:no-copy` drawn ice catch as its own authored section.

   Desktop and mobile variants and a poster. Bootstrap once from the compiled scene with a throwaway script kept out of the repository. The fixtures carry sha256 tests, a data-level gate, and the scene-specific budgets of `new-year-reindeer-takeoff` checked against the pack caps.
4. **Full browser evidence** (no evidence exception). The browser spec moves to the shared `storybook-harness.mjs` with a new Nx target `celebrations:test-reindeer-takeoff-browser`, which compares compiled and external playback.
5. **Publication diff in Themes, shown before any push.** Following the owner's decision of 2026-12-07, it:
   - retires `new-year-default` 1.2.0 and 1.3.0;
   - publishes `1.6.0` next to 1.4.0 and 1.5.1, within `MAX_VERSIONS_PER_PACK = 3`;
   - removes the four-version exception from `scripts/check-celebration-packs.mjs` and the README "Retention" section.

   Themes PR #198 is still open, so the checker stays at the `scripts/` path.
6. **Enabling.** After publication, the config owner adds `new-year/reindeer-takeoff` to managed `ui.celebrationDelivery.externalScenes` with `mode = prefer-external`. Rollback removes the key. This batch records its rollback on a local stand through environment variables. Rollback through Config Studio is left to S8.2/S8.4.
7. **Accounting.** Count at this change's own revision with a merged counting map: the S7.1 map plus the S7.0 diff, `borrow-generic` kept, `text-run-copy` reconciled, and a bucket for every adapter.
8. **Portfolio delta.** Move the row to `migrate`, batch 2, only with the gate result and the evidence. The compiled scene stays the default and the fallback.

## Alternatives considered

| Option | Correctness | Delivery risk | Rollback | Verdict |
| --- | --- | --- | --- | --- |
| **A. Keep `retain`** (conservative baseline) | Unchanged | None | — | Rejected as the starting point: it contradicts the 2026-12-07 owner decision. It remains the no-go outcome |
| **B. Spike on the released adapter, gate including "no Chat change"** | Parity measured per row | Low: the pack ships on its own if go | Remove the allowlist key | **Chosen** |
| **C. Widen the adapter first** (host clip channel, free stance, vertical anchor) | Closest parity | High: rule changes need a new capability ID and a Chat release, so they miss `release-1.4` | Needs a Chat revert | Rejected for this season. Recorded as a visual delta or a reopen condition instead |
| **D. Data-only evidence, as batch 1** | Weaker | Lower effort | Same | Rejected by the user. It would also need the issue owner's explicit approval recorded as a delta |

## Non-goals

- Removing the compiled ReindeerTakeoff (S7.5, gated by S8).
- Halloween scenes (S7.3).
- Changing any pool. ReindeerTakeoff keeps its bundled ID in the `happy new year` secret pool, next to GiftWrapping and the external Santa and Snow Circus scenes.
- Pushing to the Themes repository, editing it, or changing Config Studio without an explicit request.
- Recording a rollback through Config Studio (S8.2/S8.4).
- A new capability ID or any change to a stage or role rule.

## Acceptance criteria

- The design records the gate result. On **go**, every row passes or is amended by the reviewer with a reason. On **no-go**, the spike is removed and the row is amended to `retain` with the measured reason.
- `rim-word` and `rim` (ice catch) are each reached on the real start page. A section that cannot be reached there is named with the reason, and its recording is listed for S8.4.
- The textarea's value, placeholder, selection, focus and attributes are unchanged before, during and after the scene, in LTR and RTL, with a draft and with a placeholder.
- Every section cancels on input, pointer, focus, scroll, resize and a hidden document. The original word returns in the same task.
- Rolling back `new-year/reindeer-takeoff` stops playback, restores the word, and the secret pool plays the compiled ReindeerTakeoff when it is drawn. GiftWrapping, Santa and Snow Circus behave as before.
- The scene-specific budgets of `new-year-reindeer-takeoff` and the pack caps hold per variant.
- `openspec validate migrate-reindeer-takeoff-copy-track --strict`, `npm run validate:specs` and `npm run validate:docs` pass. Focused `nx test`/`lint` for `celebrations` and the new browser target pass. A baseline `npm run verify:full` is recorded on the base revision.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `celebration-migration-portfolio`: the `reindeer-takeoff` row stays `retain`, `adapter-pending`. Its scenario records the batch 2 no-go, the measured reason and the new reopen condition.

As proposed, a go would also have changed `new-year-reindeer-takeoff` (the external replacement) and possibly `celebration-copy-track`. After the no-go neither changes.

## Impact

- **Code (on go):**
  - `libs/celebrations`: fixtures under `src/stories/fixtures/` and `src/test-utils/`, a gate spec next to `copy-track-gate.spec.ts`, stories, and the harness browser spec plus its Nx target in `libs/celebrations/package.json`.
  - Adapter code is touched only if the gate requires it.
  - `apps/chat` needs no change. Host policy stays in `apps/chat/src/context/CelebrationHost.tsx`, `apps/chat/src/hooks/celebration/useCelebrationPacks.ts` and `apps/chat/src/utils/celebration-pack.ts`.
- **Library isolation:** the adapter reads only host-supplied `CelebrationAnchors` and the supplied direction. Asset URLs, the allowlist, the delivery mode and the revision stay in the app adapters and the BFF.
- **Themes (prepared, not pushed):**
  - adds `static/celebrations/new-year-default/1.6.0/` and an `index.json` entry, and bumps the revision and `defaults.new-year`;
  - deletes `1.2.0/` and `1.3.0/`;
  - updates the checker, its tests and the README "Retention" section.
- **Configuration:** a managed `ui.celebrationDelivery.externalScenes` entry added by the config owner after publication. No schema change: `apps/chat-api/managed-config-schema/ai-dial-chat-1.3.0.json` already accepts `eventId/sceneId` entries.
- **i18n:** none. The scene keeps `reindeerTakeoffToastMessage`.
- **Bundle:** none. Everything stays in the `packs` chunk, and `lottie_light` stays a dynamic chunk.
- **Docs:** `libs/celebrations/README.md` (the external ReindeerTakeoff and the new browser target) and `docs/architecture.md` (the New Year pack summary).
- **Rollback / compatibility:** additive and non-breaking.
  - Remove `new-year/reindeer-takeoff` from the allowlist; locally, from `UI_EVENT_EXTERNAL_SCENES`, with a bump of `UI_EVENT_DELIVERY_REVISION`.
  - Or point `defaults.new-year` back to 1.5.1.
  - Clients without the allowlist entry, and older clients, keep the compiled scene.
