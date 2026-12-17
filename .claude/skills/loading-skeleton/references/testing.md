# Testing a skeleton

Use the shared helpers in `tools/testing/skeleton.mjs` (types in
`skeleton.d.mts`). They advance the fake clock by the kit's own
`SKELETON_DELAY_MS` / `SKELETON_MIN_DURATION_MS` (read with
`vi.importActual`, so a spec that mocks the kit still works) and assert the
contract in one call. Import them from specs only — lint rejects an import
from shipped source.

```tsx
import {
  expectDrawnSkeletonLifecycle,
  expectFastLoadWithoutSkeleton,
} from '<relative path to repo root>/tools/testing/skeleton.mjs';

afterEach(() => {
  vi.useRealTimers();
});

it('holds the empty state behind the skeleton until it has met its minimum time', () => {
  vi.useFakeTimers();

  expectDrawnSkeletonLifecycle({
    renderLoading: () => render(<RunList items={[]} isLoading />),
    settle: ({ rerender }) => rerender(<RunList items={[]} />),
    loadingLabel: 'Loading run history',
    querySettled: () => screen.queryByText('No runs yet'),
  });
});
```

## Required scenarios

| Scenario                                                                                                         | Helper                                                                                                          |
| ---------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| silent delay → announced by a pre-mounted region → settled state held for the minimum time → `aria-busy` cleared | `expectDrawnSkeletonLifecycle` (once per settled state that matters: rows, empty, error)                        |
| a load that ends inside the delay announces nothing                                                              | `expectFastLoadWithoutSkeleton` — only proves absence, so always pair it with a drawn test using the same label |
| the reveal fade lands on the settled wrapper, once                                                               | `getSkeletonRevealClassName()`, then find the settled element's ancestor carrying that class                    |
| the default English label is announced when the host passes none                                                 | `expectDrawnSkeletonLifecycle`, rendering without the label and passing the English default as `loadingLabel`   |

A component that crossfades keeps the leaving skeleton busy over the settled
state for the kit's `SKELETON_REVEAL_DURATION_MS`: pass `crossfade: true` to
`expectDrawnSkeletonLifecycle`, which then checks that `aria-busy` stays
through the reveal and is cleared after it.

`ConversationList.spec.tsx` (`libs/conversation-panel`) uses all of them.

Plus the surface's own cases: chrome stays usable while loading, controls
disabled while loading, a refresh over loaded rows shows no skeleton, and —
for an overlay — the `Suspense` fallback and the data wait render the same
skeleton.

## Rules for these specs

On top of `.claude/rules/spec.md` (a kit mock spreads the real `LiveRegion`)
and `.claude/rules/loading-skeleton.md` (kit constants, roles and names):

- Real kit `Skeleton`, `SkeletonShimmer`, `SkeletonTone`, `SkeletonVariant`,
  `SKELETON_*` sizes, `useSkeletonTiming` and `LiveRegion` in any kit mock —
  spread them from `vi.importActual`, as `ConversationList.spec.tsx` does.
- Never a literal timer value; never assert kit DOM structure or utility
  classes. Query roles and accessible names.
- Set `isMountedDuringDelay: false` only for a skeleton rendered on
  `showSkeleton` because something else holds the space.
