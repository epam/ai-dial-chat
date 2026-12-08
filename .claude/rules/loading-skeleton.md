---
paths:
  - '**/*.tsx'
globs: '**/*.tsx'
applyTo: '**/*.tsx'
alwaysApply: false
---

# Loading skeletons

The kit ships `Skeleton`, `SkeletonShimmer`, `useSkeletonTiming` and the
`SKELETON_*` constants. These rules cover what the kit cannot enforce on its
own. Look the components up through the `@epam/ai-dial-ui-kit` MCP tools, and
read delay, minimum duration, tones and bar widths from the kit constants —
never copy those numbers here or into a call site.

## What the skeleton replaces

- Only data loaded from the server is replaced. The page or dialog title,
  navigation, tabs, labels, inputs, buttons and the footer stay rendered and
  usable while it loads. Cancel and close keep working, so the user can abort;
  disable a button only when its action needs the loaded data.
- Use one `SkeletonShimmer` per container, not one per row. Only that container
  animates: the header, inputs and footer around it stay static and
  interactive, so the surface never looks frozen.
- Build icon-and-text rows with the kit's `SkeletonListRows` (one shimmer over
  repeated rows) or `SkeletonListRow` (one row inside a shimmer you own, such as
  a card). Do not hand-compose the circle-and-bar row.
- Keep one primary loading indicator. Do not run a spinner and a shimmer at
  full strength for the same load: one is the main indicator and the other
  stays quiet or static, such as a small spinner in the input beside a
  "Scanning…" caption while the list below shimmers. Never put a full-size
  spinner over or instead of a skeleton.
- Never render an empty or no-results state while the skeleton is shown. Those
  states mean "loaded, and there is nothing", which is not yet known.

## Shape and rhythm

- Follow the anatomy in `openspec/specs/loading-skeletons/spec.md`: a circle
  per image or icon, a bar per line of text, a paragraph as two bars with the
  second one shorter.
- Take bar widths from `SKELETON_BAR_WIDTHS`, cycled by row index, and
  alternate dark and light rows. `SkeletonListRows` does both; when you compose
  `SkeletonListRow` yourself, alternate its `textTone`.
- Known gap: the design's width rhythm is about 40% / 70% / 100%, and the kit's
  `SKELETON_BAR_WIDTHS` does not follow it yet. Keep using the constant; do not
  hardcode the design widths at a call site. The fix belongs in the kit.

## Layout stability

- The skeleton mirrors the structure of the content it stands in for (same
  rows, same avatar/text arrangement).
- The container height stays fixed: it must not change when the content
  arrives. Get that height from the skeleton rows in normal flow, or from a slot
  that already has a size — never from a pixel `height` added for the skeleton.
- Hold the space with the `placeholderClassName` that `useSkeletonTiming`
  returns while its delay is running.

## Accessibility

- `SkeletonShimmer` marks the loading container `aria-busy` and hides its
  blocks (`aria-hidden`, `inert`). Do not add those attributes by hand or strip
  them.
- Skeleton blocks are not focusable and carry no label of their own.
- Announce loading through a `LiveRegion` that is always mounted (see
  [`a11y.md`](a11y.md)), and only once the skeleton is actually drawn — not
  during the timing delay, when nothing visible has appeared yet.
- Under `prefers-reduced-motion: reduce` the kit turns the shimmer and the
  content fade off and leaves a static skeleton. Add no motion of your own.

## Timing

- Use `useSkeletonTiming`. Never hand-roll `setTimeout` timers for the delay or
  the minimum display time.
- When the content is ready the shimmer stops and `contentClassName` fades the
  content in. The design asks for a crossfade, but the kit removes the skeleton
  at once and fades in only the content. Do not hand-roll a fade-out of the
  skeleton; the fix belongs in the kit.
- Edge case: a `Suspense` fallback unmounts the moment the chunk loads, so the
  minimum display time does not apply to it. Do not rely on it there.
- Edge case: `contentClassName` on items that remount replays the reveal
  animation on every remount. Apply it only to content that mounts once per
  load.

## Tests

- Import `SKELETON_DELAY_MS` and `SKELETON_MIN_DURATION_MS` from the kit rather
  than hardcoding the values.
- Assert on roles and accessible names, not on the kit's DOM structure or its
  utility classes.

## Recorded exception: the reveal duration

The kit exports no constant for the 180 ms content fade-in. `useModelSelector`
(`libs/conversation-input`) mirrors it as `SKELETON_REVEAL_DURATION_MS` in
`libs/conversation-input/src/constants/skeleton.ts`, to drop the reveal class
from dropdown items that remount on every open. This is the only hand-rolled
skeleton timer allowed; replace it with a kit export once one exists, and do
not copy the value anywhere else.
