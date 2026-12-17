---
paths:
  - '**/*.tsx'
applyTo: '**/*.tsx'
---

# Loading skeletons

A skeleton replaces data loaded from the server. The kit owns how it looks and
behaves: `Skeleton`, `SkeletonShimmer`, `SkeletonListRows` / `SkeletonListRow`,
`useSkeletonTiming` and the `SKELETON_*` constants. Its guide is the contract.
Read it with `getEntityDetails("skeleton")` through the `@epam/ai-dial-ui-kit`
MCP tools before you build or change a skeleton, and follow it: scope, anatomy,
widths and tones, height, one shimmer per region, one primary indicator,
accessibility and timing all live there. The surface requirements are in
`openspec/specs/loading-skeletons/spec.md`. This rule adds only what the kit
guide cannot know.

To add, fix or audit a skeleton, follow the `loading-skeleton` skill: it finds
candidate surfaces, decides whether a surface needs an OpenSpec change, and
covers the lib/app wiring and the tests.

## New features ship their skeleton

A feature that adds or changes UI rendering server-loaded data (a panel,
sidebar, page, list, card grid, popup, dropdown) includes its loading skeleton
in the same change — never as a follow-up. In an OpenSpec change that means a
dedicated `Loading skeleton: <surface>` task inside the surface's own slice
(`openspec/config.yaml` rules); while implementing, invoke the
`loading-skeleton` skill for that task.

## Kit version

The kit guide (`getEntityDetails("skeleton")`) marks some recipes and exports
with the kit release that introduced them. Check `@epam/ai-dial-ui-kit` in the
root `package.json` before using one, and confirm the name with
`getEntityDetails` — the guide also describes releases newer than the
installed one.

## Chat-specific rules

- **Numbers come from the kit.** Read delay, minimum duration, reveal length,
  tones and bar widths from the `SKELETON_*` constants; never copy them into a
  call site or a test. Cycle `SKELETON_BAR_WIDTHS` with `index % length`, or
  read only an index it has.
- **Timing comes from `useSkeletonTiming`.** No `setTimeout` of your own for the
  delay or the minimum display time.
- **Strings.** A lib takes the loading announcement through its `*Labels` prop
  with an English default, and `apps/chat` fills it with `t()`. Pass it to
  `SkeletonShimmer` `label` only while `showSkeleton` is `true`.
- **No empty state behind a skeleton.** Render the empty, no-results and error
  states only on `showContent`; while loading, the list is unknown, not empty.
- **`Suspense` fallbacks.** A fallback unmounts as soon as the chunk loads, so
  the minimum display time does not apply to it. Inside an already-open popup,
  dropdown or overlay pass `{ delay: 0 }`, and render the same skeleton as the
  panel's own loading state.
- **Remounting items.** `contentClassName` on items that remount (a menu that
  reopens, a filtered list) replays the reveal each time. Put it on a wrapper
  that stays mounted, or drop it after the kit's `SKELETON_REVEAL_DURATION_MS`,
  as `useModelSelector` (`libs/conversation-input`) does.
- **Crossfade.** `useSkeletonTiming(…, { crossfade: true })` lays the leaving
  skeleton over the content, so the element that holds both must be `relative`.
- **Tests** drive skeleton timing through the shared helpers in
  `tools/testing/skeleton.mjs` (`expectDrawnSkeletonLifecycle`,
  `expectFastLoadWithoutSkeleton`, `getSkeletonRevealClassName`, …), which read
  the kit's constants and assert the announcement, `aria-busy` and the
  minimum-duration contract in one call. Without a helper, use fake timers with
  the kit's `SKELETON_DELAY_MS` and `SKELETON_MIN_DURATION_MS`. Assert roles and
  accessible names, not the kit's DOM or utility classes.
- **Tracking.** A skeleton added to a surface on the spec's pending list
  updates that surface's spec and removes the surface from the pending list in
  `openspec/specs/loading-skeletons/spec.md` in the same change.
