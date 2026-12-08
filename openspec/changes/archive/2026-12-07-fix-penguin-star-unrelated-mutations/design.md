# Design

## Context

For motivation, the reproduction and the dropped Mummy item, see `proposal.md` (Why, Problem, Non-goals).

`animatePenguinStar` (`libs/celebrations/src/new-year/utils/penguin-star-animation.ts`) watches up to five sources:

- `targets.source` (the composer);
- `heading`;
- `starters`;
- `starterButton`;
- `borrowed`.

`borrowed` is the same element as `starterButton` or `modelSelector`. Each source is `{ element, rect }`, and `rect` was measured by `getPenguinStarTargets` (`penguin-star-targets.ts`) before playback.

Two observers drive cancellation:

- **`MutationObserver`** on `document.documentElement`, with `subtree`, `childList`, `characterData` and an attribute filter. Records produced by the scene's own host are ignored. The scene stops when a source is disconnected, when a record lands inside a source, or when a filtered attribute changes on an ancestor of a source. Any other relevant record calls `moved()`.
- **`ResizeObserver`** on each source and up to 24 of its ancestors. It calls `moved()`.

`moved()` compares each source's `getBoundingClientRect()` with its `rect` at a 0.5 px tolerance.

At frame 5.1 × 60, `onFrame` calls `borrowPenguinStarElement` (`penguin-star-selector.ts`), which runs a 1600 ms WAAPI `transform`/`opacity` effect with `fill: 'forwards'` on the live control. `getBoundingClientRect()` returns the transformed border box. From then on `moved()` sees a 300–400 px displacement on the borrowed source, and the next unrelated record or ancestor resize stops the scene.

Constraints:

- The fix ships to `release-1.4`, so it is one file plus tests and docs, with no new dependency.
- The `celebration-lottie-playback-session` requirement "PenguinStar compatibility" pins the lifecycle: readiness rule, 20000 ms playback, frame-driven borrowing, exactly-once restoration. None of these may change.
- `new-year-penguin-star` forbids per-frame host measurement.
- Decision D6 (copy the control, as CatBauble does) is open. The live-control contract (`celebration-migration-portfolio`, `penguin-star`: `retain`, `live-control`) stays.

## Goals / Non-Goals

**Goals:**

- The borrowed control's real layout moves are still caught.
- Its own transform can no longer be mistaken for a move.
- Every other cancel path stays exactly as it is.

**Non-Goals:**

- No change to which records reach `moved()`.
- No change to the attribute filter or to the ancestor-attribute rule.
- No change to the borrow keyframes, the target choice or the restore path.
- No move to the shared Lottie scene session.

## Decisions

### D1. Compare the borrowed control by a transform-free layout box

When `onFrame` borrows the control, and only if `target.element.isConnected`, it records a layout baseline for that element just before calling `borrowPenguinStarElement`:

```ts
interface LayoutBox {
  parent: Element | null; // element.offsetParent
  left: number; // offsetParent rect left (0 when parent is null) + element.offsetLeft
  top: number; // offsetParent rect top (0 when parent is null) + element.offsetTop
  width: number; // element.offsetWidth
  height: number; // element.offsetHeight
}
```

After that, `moved()` handles the borrowed source differently from the rest. It reports a move when either of these is true:

- `element.offsetParent !== baseline.parent`;
- any of `left`, `top`, `width`, `height` differs from the baseline by more than 0.5 px.

Every other source, and the borrowed source before the borrow, keeps the existing `getBoundingClientRect()` comparison against `rect`.

Why this works:

- CSSOM View defines `offsetLeft`, `offsetTop`, `offsetWidth` and `offsetHeight` from the layout box, without the element's own transforms. `getBoundingClientRect()` applies them.
- The `offsetParent`'s own client rect does include transforms and scroll movement of that parent and of everything above it. Those are real moves of the control and must still stop the scene.
- The scene never transforms any of the control's ancestors.

The baseline is taken at borrow time, not from `targets.rect`, for two reasons:

- `targets` is measured in a different unit (a border box), and the two must never be mixed.
- The borrow happens 5.1 s after the measurement. Taking a fresh baseline does not hide a move from before the borrow: until the borrow, the existing rect comparison already stopped the scene on any move.

Alternatives considered:

- **Skip the borrowed source after the borrow.** It misses reflows while the live control is displaced, which is exactly when a host change would leave it in the wrong place.
- **Compare only `parentElement`'s rect.** It misses the control's own reflow inside an unchanged parent, such as starter prompts reordering.
- **Subtract the running transform** (`getComputedStyle(element).transform`, or keyframes sampled at `animation.currentTime`). This is the "read the control's own transform" approach the issue rules out. It couples the watcher to the keyframe list and needs matrix inversion for `rotate`/`scale`.
- **Pause the effect, measure, resume.** Reading layout in between forces a style flush with the effect removed, which risks a visible flicker on every mutation, and the animation's timing state still has to be managed.
- **Copy the control (D6).** It solves this by construction, but it is a product decision that is still open (see Open Questions).

### D2. Same tolerance, same triggers

The layout comparison reuses the 0.5 px tolerance and runs only where `moved()` runs today: on a relevant mutation record or a `ResizeObserver` callback. No new observer, timer or `enterFrame` read is added. This keeps the "no per-frame host measurement" rule and the `celebration-lottie-playback-session` scenario "Renderer-generated SVG mutations are ignored" true.

Offset values are integers in Chromium and WebKit, and fractional parts of the parent rect are compared against the same formula's baseline. A stable layout therefore compares equal, and a real move of 1 px or more trips the tolerance.

### D3. Keep the scene's existing cancel rules for "related" changes

A record inside a watched element, or a filtered attribute change on an ancestor, still stops the scene before any measurement. This is how the scene reacts to the host hiding, disabling, expanding or re-directing the target, which layout alone cannot see. An ancestor `class`/`style` change that does none of that still stops it. That keeps today's behaviour, and is recorded as a known trade-off below rather than widened here.

### D4. Tests

The tests live in the existing component suite `NewYearPenguinStar.spec.tsx`, which already mocks the player and `ResizeObserver` and has a `withModelSelector` fixture. The reproduction ran against `animatePenguinStar` directly. The component suite covers the same path, and the restore and observer-release assertions that are already there. jsdom has no layout, so the tests stub:

- `getBoundingClientRect` to return a translated rect once `animate` has been called, as a browser does under a transform;
- `offsetLeft`, `offsetTop`, `offsetWidth`, `offsetHeight` and `offsetParent` as configurable properties;
- the offset parent's `getBoundingClientRect`.

Cases:

1. After `enterFrame` at 5.2 s, appending and removing an unrelated node, and calling the `ResizeObserver` callback, leave the scene running: the player is not destroyed, `cancel` is not called and `onStop` is not called. Completion then restores the control once.
2. After the borrow, a 2 px `offsetTop` change plus an unrelated mutation stops the scene and cancels the borrow once.
3. After the borrow, a 2 px move of the offset parent's rect plus a `ResizeObserver` callback stops the scene.
4. After the borrow, a new `offsetParent` plus an unrelated mutation stops the scene.
5. After the borrow, removing the control stops the scene.
6. `enterFrame` calls after the borrow read no layout: the `getBoundingClientRect` and offset-getter call counts do not grow.

The existing "ignores generated SVG mutations without reading layout during playback" test stays unchanged. It covers the pre-borrow composer move.

## Risks / Trade-offs

- [A host scrolls the control's offset parent while it is borrowed. `offsetTop` ignores the parent's own scroll offset, so the layout box would not change.] → A scroll on any element reaches the scene's window-level capture `scroll` listener in `NewYearPenguinStar.tsx`, which stops the scene first. The scenario "User interrupts the pickup" already covers this.
- [The control is `position: fixed` or inside a `display: none` subtree, so `offsetParent` is `null`.] → With a `null` parent the origin is `(0, 0)`. For `fixed`, offsets are then viewport-relative, which is still a valid layout box. A subtree becoming `display: none` fires a filtered attribute or child-list record on an ancestor and stops the scene through D3.
- [An unrelated `class`/`style` toggle on `<body>` or `<html>`, for example a theme switch or a scroll lock, still stops the scene.] → This is unchanged behaviour (D3), and it is a separate decision. Report it as an observation if it shows up in the season.
- [The reproduction stubs what `getBoundingClientRect()` returns under a transform; no browser was run.] → The stub follows the CSSOM View definition. A browser check (an unrelated toast during the borrow on a dev stand) is optional, and its result is reported without pass/fail claims if done.
- [D6 is answered "copy" after this lands.] → The copied control is never transformed in place. That change removes the borrow and this layout branch together, and the tests that name the live control move with it.

## Migration Plan

- Implement and verify on a branch from `development`. One implementation commit holds the code, tests and README sentence.
- The release owner allows a cherry-pick into `release-1.4` before `1.4.0` (2026-12-11), or into a `1.4.x` patch until the end of the season. On 2026-12-07 `libs/celebrations/src/new-year/` and `openspec/specs/new-year-penguin-star/` were identical on `origin/release-1.4` `1fc3e717e` and `development` `105cbc315`. Re-check that with `git diff` just before picking.
- The OpenSpec change folder is archived on `development` only. The release line needs the code commit, not the planning files.
- Rollback: revert the commit. Nothing is persisted or exposed.

## Open Questions

- **D6** (asked as question 4 of #9226 issuecomment-7193956645, unanswered on 2026-12-07): should PenguinStar animate a copy of its control, as CatBauble does? This change assumes "not yet" and keeps the live-control contract. A later "copy" answer supersedes the fix without changing this change's spec delta, because the rule for unrelated changes still holds for a copy.
