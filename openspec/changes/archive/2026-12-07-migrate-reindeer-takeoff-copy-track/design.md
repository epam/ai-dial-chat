# Design: ReindeerTakeoff through `interaction-copy-track-v1` (S7 batch 2)

See `proposal.md` for the motivation. The model is batch 1: `openspec/changes/archive/2026-11-23-migrate-snowman-delivery-copy-track/` (D1–D14, the gate, deltas V1–V9) and its closing change `openspec/changes/archive/2026-11-26-close-snowman-delivery-batch-1/` (the `evidence/` records).

## Context

### Revisions

- **Chat.** Base `ab9290279` (2026-12-04). `development` is now at `23b3a89a1`; the only change since is a dompurify bump outside celebrations. `origin/release-1.4` (`bc864a134`) and `development` have identical `libs/celebrations`, `apps/chat-api/src/celebrations` and celebration host adapters, `interaction-copy-track-v1` with `rim-word` / `composer-word` included.
- **Themes.** `57643b3`. `new-year-default` holds 1.2.0, 1.3.0, 1.4.0 and 1.5.1, and `defaults.new-year` is 1.5.1 (index revision `2026-11-25.3`). Themes PR #198, which moves the checker to `tests/`, is open, so the checker is `scripts/check-celebration-packs.mjs`. It has `MAX_VERSIONS_PER_PACK = 3`, with the exception for exactly that four-version set. `CT_SECTIONS` already includes `rim-word`.

### Inventory of the compiled scene

| Aspect | Today (`libs/celebrations/src/new-year/`) |
| --- | --- |
| Story | Two articulated reindeer (adult, calf `0.68×`) and a gift sleigh walk the composer rim. The ribbon catches a word. Two resisted pulls lift an inert copy, the calf releases it with its nose, and the copy returns before takeoff. Then a climb, a glide, and departure past the far edge with a snow wake |
| Beats (s) | `REINDEER_BEATS` in `utils/reindeer-composition.ts`: caught 3.6, pull 4.6–6.1, strong pull 8.6–10.1, discover 10.8, approach 12.3, failed nudge 12.9, grip 14.2, release 14.7, restored 15.8, launch 16.2, flight 17.4, exit 22.4, end 23.0 |
| Timing | `REINDEER_PLAYBACK` (`utils/reindeer-animation.ts`): load 2,000 ms, ready 250 ms, playback 23,000 ms; provider deadline 25,500 ms |
| Anchors | `utils/reindeer-targets.ts`: the composer through `getGiftWrappingTarget`, the welcome region for bounds, and the word from `findTextRun` (`utils/text-run-copy.ts`, shared with `copy-track-adapter.ts` since batch 1). Floor at `composer.top − 2`. The cast stands near the rim's far end (`origin = rim far end − 200·s`). Scale `min(1.05 desktop / 0.7 mobile, (rim width − 24) / 390)` |
| Generated at activation | Walk and leg contacts from travelled distance (`utils/reindeer-physics.ts`); the catch point at the word's centre; the word lift from its measured height; the entry from `rim.left − 90`; the exit past `bounds.right + 330`; the cruise altitude from `0.27·viewport height`; 24 / 16 snow clusters deposited at past sleigh positions |
| Host channels | A `clip-path` on the scene host confines the cast to the rim during the ground phase and opens at launch (`onPlaybackStarted`). One WAAPI word copy plus cover (`reindeer-text.ts`) |
| Fallbacks | No measurable word → drawn ice catch on the same rim story. No composer anchor configured → a self-contained stage. Static still (`ReindeerStill`) when `scale < 0.45`, `floor < 180·s`, the floor is off-screen, or a configured composer is not found; also under reduced motion, unsupported APIs or player failure |
| Interrupts | pointerdown, click, keydown, focusin/out, beforeinput, input, compositionstart, scroll, resize, hidden document, `visualViewport` resize/scroll, observed target and attribute changes |
| Audio | None |
| Trigger | Secret pool `happy new year` (`new-year/event.tsx`: `sceneIds` GiftWrapping and ReindeerTakeoff; `externalSceneIds` Santa and Snow Circus). The phrase is consumed only by `apps/chat/src/components/NewConversationComposer/NewConversationComposer.tsx`, so the scene starts from the start page |
| Suites | `utils/tests/reindeer-takeoff.spec.ts` (composition, budgets, cancellation), `reindeer-physics.spec.ts`, `reindeer-text.spec.ts`, `components/NewYearReindeerTakeoff/tests/NewYearReindeerTakeoff.spec.tsx`; browser `libs/celebrations/browser-tests/reindeer-takeoff.browser.spec.mjs` (dev Storybook `:6010`, `tmp/reindeer-verification`, no Nx target) |
| Budgets | `new-year-reindeer-takeoff` "The scene has bounded rendering cost" |

### What the released adapter does differently

From `utils/copy-track-stages.ts`, `utils/copy-track-adapter.ts` and `constants/copy-track.ts`:

| ID | Compiled | Adapter as released |
| --- | --- | --- |
| G1 | Host `clip-path` rim → bounds at launch | No host clip channel. The cast enters from `entry-edge`, clamped to the welcome bounds |
| G2 | Cast near the rim's far end; the ribbon stretches back to the word | `rim-word` stance `14·s` before the word's near edge (`stanceToCopy`). The ribbon length is constant |
| G3 | Eased walk, feet from distance | Repeated authored step cycles in a cycle window, stride scaled per repetition (≤ 24 per window) |
| G4 | Cruise altitude from the viewport height | Fixed authored y. The stretchable anchors move y only by their own min/max references |
| G5 | Word lift and grip from the measured word height and centre | One authored copy track, bound at the `copy` anchor (the near-bottom corner) |
| G6 | No check against the greeting | The `rim` band (`floor − castHeight·s` up to the composer top, with `castHeight = 150`) must not intersect the heading or the starters |
| G7 | RTL through `dir` on every coordinate; the copy rotation is signed by `dir` | Travel toward −x mirrors the whole stage; copies are never mirrored |
| G8 | Self-contained stage without a composer anchor | The placement's `stage-anchor` fallback |
| G9 | Snow count per layout | Fixed per variant (desktop / mobile) |

## Goals / Non-Goals

**Goals:**

- A gate, decided before any asset work, that settles whether the scene fits the **released** adapter, and whether Chat must change.
- On go, an authored asset whose sections reproduce the compiled stage choice and story on real hosts, within the scene's own budgets.
- Browser evidence at the full level, on the shared harness, comparing compiled and external playback.

**Non-Goals:**

- No change to a stage or role rule, which would need a new capability ID (`celebration-copy-track` "Stages are fixed by the adapter and measured once").
- No generator in Themes or in a generic adapter ("A scene migrates only when it fits the contract at lower cost").
- No change to `apps/chat` or the BFF.

## Decisions

### D1. Two sections in authored order

`rim-word`, then `rim`. The ice catch is its own section (user, 2026-12-07): a `ct-if:no-copy` drawn ice catch, and the ribbon's grip and lift authored against it. Both share the trunk. `rim` replaces only the catch-and-lift window (3.6–15.8 s) through a splice of equal duration with matching poses at both ends ("Variant windows are spliced without moving later beats").

`platform` is not authored. The compiled scene has no below-content stage, and the self-contained stage maps to G8. *Alternative:* the ice catch as a conditional layer inside `rim-word` only. Rejected, because `rim-word` does not qualify without a word, so the fallback could never play.

### D2. Asset structure

The batch 1 D2 structure, with one actor:

- **`ct-actor`.** One precomposition holds the adult, the calf, the sleigh, the harness and the ribbon, so they share one time remap. `ct-travel` carries it, and `ct-facing` turns it. The calf's turn before its return walk stays inside the art, where the compiled scene draws it at full width (`new-year-reindeer-takeoff`).
- **`ct-track:copy`.** The word copy's x, y and rotation, taken from the compiled `wordFrames` at a reference word, bound at the `copy` anchor.
- **Anchors.**
  - `stance` and `copy` are bound;
  - `span-start` / `span-end` cover the stance to the climb;
  - `far` / `exit-edge` cover the departure;
  - each stretchable anchor has `@min` and `@max` references.
- **Walk-in.** One cycle window from `entry-edge` to `stance`.
- **Snow wake.** A `ct-follow:far` group of authored clusters, 24 on desktop and 16 on mobile.

### D3. How each gap is resolved

The preferred resolution is always the one that needs no Chat change. A generic adapter change is allowed only through the gate's Chat-change row (D4). A rule change is no-go for this season.

| Gap | Resolution without a Chat change | Delta | If the gate rejects the delta |
| --- | --- | --- | --- |
| G1 | The cast enters from the clamped `entry-edge` with an authored fade-in, and flies past `far` to an authored exit. No clip | V1 | A generic, opt-in host-clip channel. That is a Chat change (D4 row 1) |
| G2 | The stance is next to the word. The sleigh and the adult stand behind the stance, and the ribbon is authored at its reference length | V2 | — (a rule change, so no-go) |
| G3 | The walk-in is a cycle window with the stride scale. The eased start and stop are authored inside the first and last cycle | V3 | — |
| G4 | Altitude per variant, authored against the reference viewport | V4 | — |
| G5 | The copy track and the nose grip are authored at a reference word, measured on the real hosts (D4 row 6) | V5 | A second reference word as a fill |
| G6 | The placement scale per variant is chosen so that the `castHeight·s` band clears the greeting on the default start page (D4 row 2) | V6 if smaller than compiled | No-go: the scene could not play where it is triggered |
| G7 | Stage mirroring. The copy rotation is authored so that the mirrored stage yields the compiled sign | — | Measured in D4 row 5 |
| G8 | `fallback: stage-anchor` plays `rim` with the ice catch on the stage anchor, as batch 1 does | V7 | Poster |
| G9 | Per variant | — | — |

### D4. The spike, the gate and its thresholds

**Scope of the spike.** Prepare a desktop spike fixture (the trunk, the `rim` splice and one walk cycle window) through the released adapter, in jsdom against synthetic hosts and the real `ConversationInput` host geometry. Then step every prepared section through the real `lottie_light` player frame by frame. `SUPPORTED_CELEBRATION_CAPABILITIES` and every story stay unchanged until go.

**Thresholds**, fixed before the spike runs. "px" means CSS px at the placement scale.

| # | Criterion | Threshold |
| --- | --- | --- |
| 1 | **No Chat change needed** | The spike prepares and plays with `git diff origin/release-1.4 -- libs/celebrations/src ':!**/tests/**' ':!**/stories/**' ':!**/test-utils/**'` empty. **Otherwise** the needed change is: generic, opt-in for existing assets, at most 200 non-empty production lines, covered by tests and a `celebration-copy-track` delta, with no dependency that exists only on `development`, and `git cherry-pick --no-commit` onto `origin/release-1.4` applies cleanly and passes `nx test celebrations`. A rule change needs a new capability ID, so it is **no-go for the season** |
| 2 | Start-page reachability | On the `ConversationInput` start page with the production greeting and starters, `rim-word` qualifies with the placeholder and with a draft at 1280, 1440 and 1920 px desktop and at 390 px mobile, in LTR and RTL. `rim` qualifies when no word resolves |
| 3 | Stage-choice parity | Equal to `getReindeerTargets` on identical synthetic hosts in every cell: 1024/1280/1440/1920 desktop and 360/390/600/900 mobile × LTR/RTL × {word, no word, no anchors, crowded}, with word ↔ `rim-word`, ice ↔ `rim`, still ↔ poster. A mismatch is accepted only as a listed delta |
| 4 | Contacts | At every `ct:contact`: the ribbon loop within 2 px of the copy (or the ice catch) at grip; the calf's nose within 2 px of the loop from grip to release; a planted sole within 2 px of the floor, drifting < 2.5 px between successive 30 fps samples in a stance (`new-year-reindeer-takeoff` "Ground contact in the native renderer") |
| 5 | Word copy | The copy starts on the original rect, returns within 0.5 px and 0.01° by `ct:restore` (≤ 15.8 s, before launch), and its RTL rotation sign matches the compiled scene. The textarea's value, placeholder, selection, focus and attributes are unchanged. Typing cancels in the same task |
| 6 | Word-width band | Measure the real placeholder and draft words on the host (desktop and mobile). The loop lands inside the copy for every word width from the shortest measured to 280 px, or the band is narrowed and the remaining words fall back to `rim` (recorded) |
| 7 | Player stepping | Every prepared section steps through `lottie_light` 5.13.0 frame by frame with no exception or non-finite value. Every keyframe has easing or a hold (the batch 1 failure) |
| 8 | Pre-measure validation | A broken `rim` section fails before the page is measured on a page that would choose `rim-word`, and vice versa |
| 9 | Asset (projected full scene) | Per variant within the pack caps and the D-spec budgets of `new-year-reindeer-takeoff` |
| 10 | Timing | Both sections last 23,000 ms; every beat keeps its composition time |

**Outcome.**

- **Go** means every row passes, or is amended by the reviewer with the reason recorded under "Gate result".
- **No-go:**
  - record the measurements and failing rows here and, after approval, on #9226;
  - delete the spike fixtures;
  - rewrite the portfolio delta to `retain`, `adapter-pending` with the failing row;
  - keep the compiled scene.
- **Go with a Chat change:** the change lands on `development` and is cherry-picked to `release-1.4` (before `1.4.0`, or in a `1.4.x` patch). The pack is published only after that release, and older 1.4 clients keep the compiled scene ("Older client").

### D5. Bootstrapping the asset without keeping a generator

As in batch 1 D11, a throwaway script in the scratchpad, never committed:

1. It calls `getReindeerTargets` and `buildReindeerComposition` on synthetic hosts at reference geometry, per section, at the minimum and maximum span, on desktop and mobile.
2. It rewrites the world-baked layers into the D2 structure and writes the references, the splice and the cycle window.
3. It splits boundary Bézier segments exactly and keys only the properties that differ (batch 1 amendment 3a.2).
4. It decimates (0.2 px, 0.25°, 0.01 opacity) and verifies the poses at every cut and cycle edge.

The output is the authored source: the fixture first, then the Themes files. The poster is `ReindeerStill` exported as SVG, at most 100 KiB.

### D6. Fixtures, tests and stories in the library

- **Fixtures:**
  - `src/stories/fixtures/copy-track-reindeer-takeoff.{desktop,mobile}.lottie.json` and the poster;
  - a sha256 identity module under `src/test-utils/`, as `santa-history-full.ts` does;
  - the spike fixture is deleted at go or at no-go.
- **Data-level gate:** `src/utils/tests/copy-track-reindeer-gate.spec.ts` holds rows 3–10 per cell.
- **Existing suites run unchanged:** the ReindeerTakeoff suites, `copy-track-*.spec.ts`, and the secret-trigger pool and rollback tests.
- **Story:** an external ReindeerTakeoff story next to the SnowmanDelivery one, on the `ConversationInput` host, with a placeholder, a draft, RTL and a non-flat background (forcing `rim`).
- **Word probe:** `copy-track-word-probe.lottie.json` stays as the adapter's own probe.

### D7. Browser comparison on the shared harness

`reindeer-takeoff.browser.spec.mjs` is rewritten onto `storybook-harness.mjs` (static Storybook build, `tmp/` output) and gains a compiled-vs-external comparison. The model is `external-gift-wrapping.browser.spec.mjs` and `snow-circus.browser.spec.mjs`. A target `test-reindeer-takeoff-browser` is added to `libs/celebrations/package.json` (`dependsOn: build-storybook`, `cache: false`).

Lessons from closing batch 1:

- Frames are captured with `Page.captureScreenshot`, never `page.screenshot()`, and every frame asserts the stage is present.
- Scenes are identified from the DOM:
  - `.dial-celebrations-scene-layer`: a scene is active;
  - `[data-celebration-anchor]`: an anchored pack scene;
  - `[data-new-year-scene="reindeer-takeoff"]` with `data-reindeer-catch`: the compiled scene;
  - requests to `/api/v1/celebrations/assets/…`: an external asset.
- Mobile runs keep their metrics; nothing resizes mid-scene.

The spec covers mobile and desktop, LTR and RTL, draft and placeholder, the ice catch, reduced motion, missing targets, replay, interruption in each section, contact frames, profiles (SVG nodes, frame cost) and retention (repeated play and cancel).

### D8. Reaching each section on a real host

The phrase is consumed only on the start page, so sections are reached there:

- **`rim-word`:** the default start page (greeting, starters below the composer) with the placeholder, and with a draft left in the composer if the composer keeps it after the phrase. The stand records what the textarea holds after sending.
- **`rim`:** the same page with the textarea given a non-flat background through an `addStyleTag` rule. React does not own that style, and the role is then unresolved (`celebration-copy-track` "No word available").
- **`stage-anchor` / poster:** a story host without a composer, and a crowded host. These are not reachable on the stand.

A section that the default start page cannot reach (D4 row 2) is named with its reason and listed for S8.4.

### D9. Publication in Themes

Prepared as a diff and shown to the user before anything is pushed. Owner decision, 2026-12-07: no 30-day window until release 1.5; the 30-day rule takes effect with the S8 release.

- **Pack.** `new-year-default/1.6.0/`:
  - the six 1.5.1 scenes, unchanged by reference;
  - `reindeer-takeoff` with desktop and mobile variants and a poster;
  - `composer-anchor-v1` with `scale.min = scale.max` per variant from D3/G6, `fallback: stage-anchor`, `direction: none`;
  - `requiredCapabilities` `lottie-light-svg-v1`, `composer-anchor-v1`, `interaction-copy-track-v1`, `static-poster-v1`;
  - `playbackDurationMs` 23,000 and `maxLifetimeMs` 25,500.

  The version is the next minor after 1.5.1, since a scene is added. The exact number is confirmed in the diff.
- **Index.** Add the 1.6.0 entry, remove the 1.2.0 and 1.3.0 entries and directories, point `defaults.new-year` at 1.6.0, and bump the revision.
- **Checker.** Remove the `retainedNewYearRelease` exception from `scripts/check-celebration-packs.mjs` and its test (or the `tests/` paths if Themes #198 has merged by then). Keep `MAX_VERSIONS_PER_PACK = 3`. No copy-track rule changes unless D4 row 1 adds one, in which case the checker changes in the same batch.
- **README "Retention".** Drop the four-version exception. State the three-version cap, and that the 30-day rule applies from the S8 release.
- **Immutability.** A published version is never edited: the BFF rejects a changed manifest, and clients cache manifests and assets for a year. A fix is a new version. Locally, after replacing a pack, restart `chat-api` and clear the browser cache.

### D10. Enabling and rollback

- **Enabling.** After publication, the config owner adds `new-year/reindeer-takeoff` to managed `ui.celebrationDelivery.externalScenes`, with `ui.celebrationDelivery.mode = prefer-external`. The schema (`apps/chat-api/managed-config-schema/ai-dial-chat-1.3.0.json`) already accepts it, on `release-1.4` too. **Rollback:** remove the key.
- **This batch's rollback evidence.** On a local stand through environment variables, which win over managed values. Use `UI_EVENT_EXTERNAL_SCENES` and `UI_EVENT_DELIVERY_REVISION`, and restart `chat-api`. The open tab refreshes on a `window` `focus` event (one of `useClientConfigRefresh`'s triggers; requests closer than 15 s are coalesced), never by hiding the tab, which is itself an interrupt. Config Studio rollback is left to S8.2/S8.4 (user, 2026-12-07).

### D11. Accounting with a merged counting map

- **Map.** Merge the S7.1 map (#9226 comment 7200891051, sha256 `6835af5b…`) with the S7.0 diff (#9226 comment 7193956645: two new roots and four adapter parts, including `adapter:copy-track`):
  - keep `borrow-generic` from S7.1;
  - reconcile `text-run-copy` where the two disagree; it stays in `borrow-generic`, as S7.1 counted it;
  - give every adapter (`button-props`, `composer-carry`, `history-ladder`, `copy-track`) and every root (ElfFireworks, CatBauble) its own entry, so the catch-all `core` bucket does not grow silently;
  - make the script fail on an unassigned file instead.
- **Run.** Run at this change's merge revision. Record the merged script's sha256 and show that its output at `f585b223a` and `2c6a8a83f` is unchanged.
- **Figures.** ReindeerTakeoff's scene-specific lines (2,559 / 2,524 at `2c6a8a83f`, after the batch 1 move into `text-run-copy.ts`), any adapter or generic lines added, and the asset raw / gzip / Brotli bytes per variant. No net removal is claimed before S7.5.
- **Publication.** Posted on #9226 only after the user approves the draft.

### D12. Release path

- **Pack only (D4 row 1 passes without a change).** The Chat change contains only fixtures, tests, stories, the harness spec, docs and specs. It lands on `development` and ships in `release-1.5`. The pack reaches `release-1.4` clients as soon as it is published and allowlisted.
- **With a Chat change.** The generic part is cherry-picked to `release-1.4`, and publication waits for that release.

### Expected visual deltas (to confirm in review)

| ID | Delta | Why it would be accepted |
| --- | --- | --- |
| V1 | No rim clip: the cast fades in at the clamped entry edge instead of walking out from behind the rim's edge | No host clip channel (G1). The story is unchanged |
| V2 | The cast stands next to the word, not near the rim's far end; the ribbon has its authored length | `rim-word` stance rule (G2) |
| V3 | Walk cadence from a rounded cycle count with the stride scale | As batch 1 V3/V8 |
| V4 | Flight altitude fixed per variant | G4 |
| V5 | Grip and lift authored at a reference word; very short or long words are bounded by D4 row 6 | G5 |
| V6 | Placement scale fixed per variant, possibly smaller than the compiled `1.05` / `0.7`, so the band clears the greeting | G6 |
| V7 | Without anchors, `rim` with the ice catch on the stage anchor; the poster sits at the bottom centre | As batch 1 V5 |

## Risks / Trade-offs

- **[G6: the `rim` band crosses the greeting on the default start page.]** → Row 2 is measured first. A smaller authored scale is the only lever without a Chat change. If nothing fits, the result is no-go, not a rule change.
- **[A Chat change misses `1.4.0` on 2026-12-11.]** → The release owner allows `1.4.x` patches through the season, and the pack waits for that patch. The compiled scene plays meanwhile.
- **[The keyframe cap.]** → The compiled scene's budget is 7,000 keyframes, the pack cap 4,000. Row 9 projects from the spike with exact Bézier slicing and keys-only-where-different. A cap delta needs its own `celebration-pack-contracts` change and is not assumed.
- **[A static-looking walk from the stride scale.]** → Row 4 holds the scene's own 2 / 2.5 px contact contract, which is stricter than batch 1's 4 px.
- **[Retiring 1.2.0 and 1.3.0 breaks a cached client.]** → Neither is a default, and clients resolve the default from the current index. The owner accepted the early deletions on 2026-12-07.
- **[A full browser evidence run delays publication.]** → Data-level rows decide go. The browser run starts as soon as the fixture exists, before publication. The deployed environment and Config Studio rows stay with S8.

## Migration Plan

1. Take the `npm run verify:full` baseline on the base revision.
2. Run the spike and record the gate result below. On no-go, clean up (D4) and stop.
3. On go, build the full asset, fixtures, gate spec, stories and the harness browser spec with its Nx target. Run the browser evidence.
4. Prepare the Themes diff (D9) and show it. Push only after an explicit go-ahead.
5. Stand the local run (Themes 1.6.0 through the BFF, env policy). Record the sections reached, the recordings and the rollback.
6. The config owner allowlists `new-year/reindeer-takeoff`. Rollback removes the key, or points `defaults.new-year` back to 1.5.1.

## Open Questions

- Where binary evidence (recordings, frames) is stored durably is still S0's open question 2. Until it is answered, attach it to a #9226 comment and commit the summaries under this change's `evidence/`, as batch 1 did.

## Gate result

**Decision: no-go for this season (user, 2026-12-07).** The row returns to `retain`, `adapter-pending` with the measured reason, and the compiled ReindeerTakeoff stays the only implementation.

The spike stopped at its first measurement, D4 row 2, taken before any fixture was written (`evidence/spike.md`, Chat `ab9290279`, Chromium on `ConversationInputHostPage`).

| D4 row | Result |
| --- | --- |
| 2. Start-page reachability | ❌ |
| 1, 3–10 | — not run. Nothing was authored, so there was nothing to measure |

What row 2 found:

- The greeting sits 36 px above the composer in every cell, so the `rim` band (`150·s` high) always crosses it vertically. The band then has to end before the greeting horizontally.
- The room from the word to the greeting is 241 px on desktop in LTR, 159 px in RTL with the placeholder, 99 px in RTL with a Latin-script draft, and 28–54 px on phones.
- On phones neither `rim-word` nor `rim` qualifies at any scale from 0.40 to 1.05, so the external scene would show its poster where the compiled scene plays today.
- On desktop the cast would have to shrink to about two thirds of the compiled scale (V6). RTL with a draft would lose the word.

The compiled scene draws over the greeting, but the released adapter's band check forbids that. Changing the check is a rule change that needs a new capability ID and a Chat release, outside `release-1.4`. So "no Chat change needed" (row 1) cannot be met for the scene as triggered.

**Clean-up.**

- No spike fixture or gate spec was committed, so nothing is deleted from `libs/`.
- The `new-year-reindeer-takeoff` delta is withdrawn.
- No pack version is published. The owner's retirement decision of 2026-12-07 (retire `new-year-default` 1.2.0 and 1.3.0, and drop the four-version exception from the checker and the README "Retention" section) goes ahead as a separate Themes pull request, at the user's request on 2026-12-07. It is not part of this change.
- The probe and its raw output stay in the git-ignored `tmp/reindeer-spike/`.

**Reopen condition** (portfolio delta): a released copy-track rule set lets a `composer-word` section play on the start page with the greeting, or the start page leaves the cast room above the composer. The change that releases either reassesses the row with its own evidence.
