# Proposal

## Why

PenguinStar cancels itself whenever any unrelated part of the page changes after it has borrowed its control (#9960 item 11). From 5.1 s the borrowed starter prompt or model selector carries the scene's WAAPI transform. The watcher's `moved()` (`libs/celebrations/src/new-year/utils/penguin-star-animation.ts`) compares that control's `getBoundingClientRect()` with the baseline measured before the borrow. `getBoundingClientRect()` includes the element's own transform, so the comparison always reports "moved". The first unrelated mutation or ancestor resize after 5.1 s then ends the scene, for example a toast, a streaming message elsewhere or a sidebar update. PenguinStar is the one #9960 item with seasonal value, and the season runs on `release-1.4`, so the fix has to be small enough to cherry-pick there before `1.4.0` (due 2026-12-11) or in a `1.4.x` patch.

## Problem

- **Reproduced in a unit test.** It ran at `105cbc315` against `animatePenguinStar` and was deleted after the run.
  - jsdom has no layout, so the stub returns what a browser returns for an element under a transform: the baseline rect before `element.animate` and a translated rect after it.
  - Appending an unrelated `<div>` to `<body>` before 5.1 s does not cancel the scene (pass).
  - The same mutation after the borrow at 5.2 s calls `onStop` (**fail**, reproduced).
  - Removing the borrowed control after the borrow cancels the scene (pass).
- **Why it happens.** The `MutationObserver` routes every relevant record that is outside the watched elements to `moved()`, and the `ResizeObserver` on up to 24 ancestors does the same. `moved()` checks every source with `getBoundingClientRect()`, including `plan.targets.borrowed` while the borrow animation is running.
- **What already works and must stay.** The scene cancels when:
  - a watched element is disconnected;
  - a record lands inside a watched element;
  - an attribute in the filter changes on an ancestor of a watched element;
  - a watched element really moves or resizes by more than 0.5 px.

  The browser has not been checked. The bug follows from the CSSOM View definition of `getBoundingClientRect()` together with the code path the test exercises.

## What Changes

- **Measure the borrowed control by its layout box, not its transformed box.** Immediately before `borrowPenguinStarElement` starts the WAAPI effect, capture a layout baseline for the borrowed element:
  - its `offsetParent`;
  - that parent's client-rect origin;
  - `offsetLeft`, `offsetTop`, `offsetWidth` and `offsetHeight`.

  None of these reads the control's own transform.
- **Compare while borrowed.** From then on, `moved()` compares the borrowed element against that baseline. The scene stops when the `offsetParent` changes, or when the origin plus offset or the size differs by more than 0.5 px. Every other source keeps the current `getBoundingClientRect()` comparison, because the scene never transforms those elements.
- **No change before the borrow, and none to the mutation rules that already cancel.** Removal, a mutation inside a watched element, an ancestor attribute change and a real move still stop the scene.
- **Tests.** Component tests in `NewYearPenguinStar.spec.tsx`:
  - an unrelated mutation or an ancestor resize after 5.1 s does not cancel;
  - a real layout move of the borrowed control or of its offset parent cancels;
  - a removed control cancels;
  - layout is still never read per frame.
- **Docs.** A spec delta to `new-year-penguin-star` and one sentence in the `libs/celebrations` README PenguinStar paragraph saying which page changes stop the scene.

No **BREAKING** change. No public API, prop, label, i18n string, manifest, pack, adapter or host change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `new-year-penguin-star`: a new requirement, "Only changes to watched elements stop playback", says which page changes stop playback. Removal, a change inside or on an ancestor of a watched element, and a real layout move stop it. A change to an unrelated node does not. The borrowed control is compared by its layout box, never by its own transform. "Borrowing is bounded and reversible" and its "target changes" interruption stay as they are; the new requirement states what "target changes" means.

## Non-goals

- **The Mummy body/push drift (#9960 item 4) is dropped.** It was measured and is one frame or less, so the precondition for fixing it failed. Measured at `105cbc315` in headless Chromium 1254 (Playwright 1.64.1) on a production build of the real `HalloweenMummy`, 20 runs per scenario. Drift is the `startTime` of the CSS `mummy-strain` animation minus that of the WAAPI push:
  - desktop 1280×800: max 16.67 ms (mean 5.00);
  - desktop with 6× CPU throttling: max 16.67 ms (mean 1.67);
  - mobile-emulated 390×844: max 0 ms;
  - mobile-emulated with 6× CPU throttling: max 16.67 ms (mean 15.00).

  The report was also wrong in two places:
  - the torso strain does not run from mount, because `.scene[data-static='true']` turns the actor's CSS animations off until `setLayout` commits;
  - the mobile wait (up to 600 ms, 125–166 ms measured) delays both clocks together.

  What remains is one React commit between the push call and `data-static='false'` (2.6–13.6 ms without throttling, 17.6–29.7 ms with it), which lands within the same frame or the next one. The React development build reached 33.3 ms (2 frames) under 6× throttling, but that build never ships. Existing tests already cover the delayed mobile push (`HalloweenMummy.spec.tsx`, "measures only once after the mobile viewport settles", "bounds mobile preparation…"). No Mummy code, test or `halloween-easter-egg` delta is part of this change.
- **Copying the control (decision D6) is not part of this change.** The question is whether PenguinStar should animate an inert copy, as CatBauble does. It was asked on #9226 (issuecomment-7193956645, question 4) and is still unanswered on 2026-12-07. This change keeps the current `retain`, `live-control` row in `celebration-migration-portfolio`. If D6 is later answered "copy", the copied control is never transformed in place, and this fix and its tests are removed together with the live borrow.
- **The rule for ancestor attribute changes is not narrowed.** For example, a `class` toggle on `<body>` still stops the scene. Such a change can hide, disable, re-direct or restyle the watched element, and widening what is ignored is a separate decision.
- **Not a new lifecycle.** Nothing moves to the shared Lottie scene session, and no new observer, timer or per-frame read is added.

## Acceptance criteria

- With the borrow running, an unrelated DOM mutation and an ancestor `ResizeObserver` callback both leave playback and the borrowed animation running.
- With the borrow running, the scene stops and the borrowed animation is cancelled once when any of these happens:
  - the borrowed control is removed;
  - it changes `offsetParent`;
  - its offset position or size, or its offset parent's origin, changes by more than 0.5 px.
- Before 5.1 s, and for every other watched source, behaviour is unchanged. All existing `NewYearPenguinStar.spec.tsx` and `penguin-star.spec.ts` cases pass unchanged.
- The `celebration-lottie-playback-session` "PenguinStar compatibility" lifecycle stays unchanged: readiness, 20000 ms playback, frame-driven borrowing and exactly-once restoration.
- The README and the spec state which page changes stop the scene. These pass: `nx test`, `lint` and `typecheck` for `@epam/ai-dial-celebrations`, `npm run validate:docs` and `npm run validate:specs`.

## Alternatives considered

- **Skip the borrowed element in `moved()` after the borrow.** Rejected: a real reflow of the starter list or composer would go unnoticed while the live control flies.
- **Compare only the parent's rect.** Rejected: it misses the control moving inside an unchanged parent, for example starter prompts reordering.
- **Read the running transform back, or derive it from the animation's `currentTime`, and subtract it.** Rejected: it reads the control's own transform, couples the watcher to the keyframes and adds per-mutation matrix math.
- **Copy the control (D6).** It would remove the bug, but it is a product decision that is still open.
- **Picked: a layout box from `offsetParent` plus the `offset*` metrics.** CSSOM View layout values exclude the element's own transforms. It touches one file, adds no observer and keeps every existing cancel rule.

## Release and rollback

- **The fix is a small, PenguinStar-only change.** It touches `penguin-star-animation.ts`, its component test, the README paragraph and this spec delta, and has no development-only dependency.
- **The code is identical on both branches.** On 2026-12-07, `origin/release-1.4` `1fc3e717e` and `development` `105cbc315` had no difference under `libs/celebrations/src/new-year/` or in `openspec/specs/new-year-penguin-star/`, so the implementation commit cherry-picks cleanly. The release owner allows that pick before `1.4.0` or in a `1.4.x` patch until the end of the season.
- **Rollback** is a revert of that commit. Nothing persists, and no host, pack or API depends on it.

## Impact

- Code: `libs/celebrations/src/new-year/utils/penguin-star-animation.ts` only. `penguin-star-selector.ts` and `penguin-star-targets.ts` are unchanged.
- Tests: `libs/celebrations/src/new-year/components/NewYearPenguinStar/tests/NewYearPenguinStar.spec.tsx`.
- Docs: `libs/celebrations/README.md` (PenguinStar paragraph) and the `new-year-penguin-star` delta.
- Library isolation: unaffected. The lib still reads only host-supplied anchors and the DOM it already watches, and gains no host knowledge, prop or callback.
- i18n: no new user-visible strings.
